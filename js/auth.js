/* ============================================================
   js/auth.js — Steam MP 7000
   Menangani session login, logout manual, dan idle timeout per role.
   Kompatibel dengan core.js (APP_CONFIG, showToast, showConfirm,
   getUserSession). Tidak ada logika bisnis di file ini.
   ============================================================ */

(function () {
  'use strict';

  // ---------- State memori modul ----------
  var idleTimer = null;            // interval cek berkala (30 detik)
  var lastActivity = Date.now();   // timestamp aktivitas terakhir
  var modalTerbuka = false;        // flag proteksi form
  var toastIdleEl = null;          // elemen toast peringatan idle
  var batasIdleMs = 0;             // batas idle user aktif (ms)
  var idleAktif = false;           // apakah idle timer sedang berjalan

  var CEK_INTERVAL_MS = 30 * 1000; // cek tiap 30 detik
  var PERINGATAN_SISA_MS = 60 * 1000; // peringatan saat sisa <= 60 detik

  // ---------- Helper internal ----------
  function _now() {
    return Date.now();
  }

  function _getAppConfig() {
    if (typeof APP_CONFIG !== 'undefined' && APP_CONFIG) return APP_CONFIG;
    if (window.APP_CONFIG) return window.APP_CONFIG;
    return null;
  }

  function _toast(msg, tipe) {
    if (typeof showToast === 'function') {
      showToast(msg, tipe || 'info');
    } else if (window.Core && typeof window.Core.showToast === 'function') {
      window.Core.showToast(msg, tipe || 'info');
    } else {
      // fallback minimal jika core belum siap
      console.log('[auth]', msg);
    }
  }

  function _confirm(msg) {
    if (typeof showConfirm === 'function') {
      return showConfirm(msg);
    }
    if (window.Core && typeof window.Core.showConfirm === 'function') {
      return window.Core.showConfirm(msg);
    }
    return Promise.resolve(window.confirm(msg));
  }

  // ============================================================
  // 1. SESSION
  // ============================================================

  /**
   * getUser(): baca localStorage 'user' → objek user atau null.
   */
  function getUser() {
    try {
      var raw = localStorage.getItem('user');
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  /**
   * setUser(user): simpan objek user ke localStorage 'user'.
   */
  function setUser(user) {
    if (!user || typeof user !== 'object') return false;
    try {
      localStorage.setItem('user', JSON.stringify(user));
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * clearSession(): hapus localStorage 'user' dan 'iklanSelesai'.
   */
  function clearSession() {
    try {
      localStorage.removeItem('user');
      localStorage.removeItem('iklanSelesai');
    } catch (e) {
      // abaikan error storage
    }
  }

  /**
   * requireLogin(): jika tidak ada user → redirect index.html?reason=login.
   * Return objek user kalau ada.
   */
  function requireLogin() {
    var user = getUser();
    if (!user) {
      window.location.replace('index.html?reason=login');
      return null;
    }
    return user;
  }

  // ============================================================
  // 2. LOGOUT
  // ============================================================

  /**
   * logoutManual(): konfirmasi → clearSession() → redirect index.html.
   * Dipanggil tombol Keluar di header dashboard.
   */
  function logoutManual() {
    _confirm('Yakin ingin keluar dari aplikasi?').then(function (ok) {
      if (!ok) return;
      stopIdleTimer();
      clearSession();
      window.location.replace('index.html');
    });
  }

  /**
   * logoutIdle(): clearSession() → redirect index.html?reason=idle.
   */
  function logoutIdle() {
    stopIdleTimer();
    clearSession();
    window.location.replace('index.html?reason=idle');
  }

  // ============================================================
  // 3. IDLE TIMEOUT PER ROLE
  // ============================================================

  /**
   * Ambil batas idle (menit) berdasarkan role user dari APP_CONFIG.
   * Fallback default jika config tidak tersedia.
   */
  function _getBatasIdleMenit(role) {
    var cfg = _getAppConfig();
    var map = (cfg && cfg.IDLE_TIMEOUT_MENIT) ? cfg.IDLE_TIMEOUT_MENIT : null;
    if (map && typeof map[role] === 'number') return map[role];
    // fallback sesuai spesifikasi
    var fallback = {
      KEPALA_TOKO: 30,
      KARYAWAN: 15,
      ADMIN: 30,
      OWNER: 15
    };
    return fallback[role] || 15;
  }

  /**
   * Reset timer idle: set lastActivity = sekarang, sembunyikan toast peringatan.
   */
  function _resetActivity() {
    lastActivity = _now();
    _sembunyikanToastIdle();
  }

  /**
   * Tampilkan toast peringatan idle (sekali saja).
   */
  function _tampilkanToastIdle() {
    if (toastIdleEl) return;
    var el = document.createElement('div');
    el.id = 'auth-idle-toast';
    el.setAttribute('role', 'alert');
    el.textContent = 'Sesi berakhir dalam 60 detik. Klik untuk tetap aktif.';
    el.style.cssText = [
      'position:fixed',
      'bottom:24px',
      'left:50%',
      'transform:translateX(-50%)',
      'background:#b71c1c',
      'color:#fff',
      'padding:12px 20px',
      'border-radius:8px',
      'font-size:14px',
      'font-family:inherit',
      'z-index:99999',
      'cursor:pointer',
      'box-shadow:0 4px 16px rgba(0,0,0,.3)',
      'max-width:90vw',
      'text-align:center'
    ].join(';');
    el.addEventListener('click', function () {
      _resetActivity();
      _sembunyikanToastIdle();
    });
    document.body.appendChild(el);
    toastIdleEl = el;
  }

  /**
   * Sembunyikan toast peringatan idle jika ada.
   */
  function _sembunyikanToastIdle() {
    if (toastIdleEl && toastIdleEl.parentNode) {
      toastIdleEl.parentNode.removeChild(toastIdleEl);
    }
    toastIdleEl = null;
  }

  /**
   * Cek berkala: apakah (now - lastActivity) > batas idle.
   * Jika lewat → logoutIdle(). Jika sisa <= 60 detik → tampilkan toast.
   */
  function _cekIdle() {
    if (!idleAktif) return;
    if (modalTerbuka) {
      // proteksi form: reset timer selama modal terbuka
      _resetActivity();
      return;
    }
    var sisa = batasIdleMs - (_now() - lastActivity);
    if (sisa <= 0) {
      logoutIdle();
      return;
    }
    if (sisa <= PERINGATAN_SISA_MS) {
      _tampilkanToastIdle();
    } else {
      _sembunyikanToastIdle();
    }
  }

  /**
   * Handler event aktivitas: reset timer idle.
   */
  function _onActivity() {
    if (!idleAktif) return;
    if (modalTerbuka) {
      // selama modal terbuka, timer tetap di-reset
      _resetActivity();
      return;
    }
    _resetActivity();
  }

  /**
   * Handler visibilitychange: saat tab kembali aktif → reset timer.
   */
  function _onVisibilityChange() {
    if (!idleAktif) return;
    if (document.visibilityState === 'visible') {
      _onActivity();
    }
  }

  /**
   * startIdleTimer(): mulai timer idle berdasarkan role user.
   * Dipanggil setelah requireLogin() di dashboard.html.
   */
  function startIdleTimer() {
    var user = getUser();
    if (!user) return;
    batasIdleMs = _getBatasIdleMenit(user.role) * 60 * 1000;
    lastActivity = _now();
    idleAktif = true;

    // pasang listener aktivitas
    document.addEventListener('click', _onActivity, true);
    document.addEventListener('keydown', _onActivity, true);
    document.addEventListener('touchstart', _onActivity, true);
    document.addEventListener('scroll', _onActivity, true);
    document.addEventListener('mousemove', _onActivity, true);
    document.addEventListener('visibilitychange', _onVisibilityChange);

    // cek berkala tiap 30 detik
    if (idleTimer) clearInterval(idleTimer);
    idleTimer = setInterval(_cekIdle, CEK_INTERVAL_MS);
  }

  /**
   * stopIdleTimer(): hentikan timer idle dan lepas semua listener.
   * Dipanggil saat logout manual.
   */
  function stopIdleTimer() {
    idleAktif = false;
    if (idleTimer) {
      clearInterval(idleTimer);
      idleTimer = null;
    }
    document.removeEventListener('click', _onActivity, true);
    document.removeEventListener('keydown', _onActivity, true);
    document.removeEventListener('touchstart', _onActivity, true);
    document.removeEventListener('scroll', _onActivity, true);
    document.removeEventListener('mousemove', _onActivity, true);
    document.removeEventListener('visibilitychange', _onVisibilityChange);
    _sembunyikanToastIdle();
  }

  // ============================================================
  // 4. HOOK MODAL (proteksi form)
  // ============================================================

  /**
   * setModalTerbuka(bool): dipanggil modul input/mutasi/pengeluaran
   * saat modal mereka dibuka/ditutup.
   * Saat terbuka → timer idle pause/reset.
   * Saat ditutup → timer idle lanjut dari 0 lagi.
   */
  function setModalTerbuka(bool) {
    modalTerbuka = !!bool;
    if (modalTerbuka) {
      _resetActivity();
      _sembunyikanToastIdle();
    } else {
      _resetActivity();
    }
  }

  /**
   * isModalTerbuka(): cek status modal (opsional, untuk modul lain).
   */
  function isModalTerbuka() {
    return modalTerbuka;
  }

  // ============================================================
  // 5. INIT AUTH
  // ============================================================

  /**
   * initAuth(): dipanggil saat DOMContentLoaded di dashboard.html.
   * requireLogin() lalu startIdleTimer().
   */
  function initAuth() {
    var user = requireLogin();
    if (!user) return;
    startIdleTimer();
  }

  // Auto-init hanya jika halaman dashboard (bukan index).
  document.addEventListener('DOMContentLoaded', function () {
    // deteksi sederhana: jika ada elemen dashboard atau path mengandung dashboard.html
    var isDashboard = /dashboard\.html/i.test(window.location.pathname) ||
      document.body.getAttribute('data-page') === 'dashboard' ||
      document.getElementById('dashboard-root') !== null;
    if (isDashboard) {
      initAuth();
    }
  });

  // ============================================================
  // EXPORT ke window.Auth dan global top-level
  // ============================================================
  window.Auth = {
    getUser: getUser,
    setUser: setUser,
    clearSession: clearSession,
    requireLogin: requireLogin,
    logoutManual: logoutManual,
    logoutIdle: logoutIdle,
    startIdleTimer: startIdleTimer,
    stopIdleTimer: stopIdleTimer,
    setModalTerbuka: setModalTerbuka,
    isModalTerbuka: isModalTerbuka,
    initAuth: initAuth
  };

  // top-level global juga (kompatibilitas pemanggilan langsung)
  window.getUser = getUser;
  window.setUser = setUser;
  window.clearSession = clearSession;
  window.requireLogin = requireLogin;
  window.logoutManual = logoutManual;
  window.logoutIdle = logoutIdle;
  window.startIdleTimer = startIdleTimer;
  window.stopIdleTimer = stopIdleTimer;
  window.setModalTerbuka = setModalTerbuka;
  window.initAuth = initAuth;

})();
