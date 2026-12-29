/* ============================================================
 * js/auth.js — Session, Idle Timeout per Role, Logout
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Auth = {};
  let _timer = null;
  let _lastActivity = Date.now();
  let _batasMs = 30 * 60 * 1000;
  let _modalTerbuka = false;
  let _sudahPeringatan = false;
  let _sudahLogout = false;

  // ---------- Helper ----------
  function getUser() {
    try { return JSON.parse(localStorage.getItem("user") || "null"); }
    catch { return null; }
  }

  function setUser(user) {
    localStorage.setItem("user", JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem("user");
    localStorage.removeItem("iklanSelesai");
  }

  function timeoutPerRole(role) {
    const key = String(role || "").toUpperCase();
    if (window.APP_CONFIG && APP_CONFIG.IDLE_TIMEOUT_MENIT && APP_CONFIG.IDLE_TIMEOUT_MENIT[key] !== undefined) {
      return Number(APP_CONFIG.IDLE_TIMEOUT_MENIT[key]);
    }
    // fallback
    const map = { KEPALA_TOKO: 30, KARYAWAN: 15, ADMIN: 30, OWNER: 15 };
    return map[key] || 30;
  }

  function redirectIndexIdle() {
    window.location.href = "index.html?reason=idle";
  }

  function logoutManual() {
    clearSession();
    window.location.href = "index.html";
  }

  function logoutIdle() {
    if (_sudahLogout) return;
    _sudahLogout = true;
    clearSession();
    redirectIndexIdle();
  }

  // ---------- Idle Timer ----------
  function resetTimer() {
    _lastActivity = Date.now();
    _sudahPeringatan = false;
    const el = document.getElementById("idle-warning");
    if (el) el.remove();
  }

  function tampilkanPeringatan(sisaDetik) {
    if (document.getElementById("idle-warning")) return;
    const div = document.createElement("div");
    div.id = "idle-warning";
    div.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:99999;
      display:flex; align-items:center; justify-content:center; padding:16px;
    `;
    div.innerHTML = `
      <div style="background:#FFFFFF; border-radius:16px; padding:20px; max-width:340px; width:100%; text-align:center; box-shadow:0 10px 30px rgba(0,0,0,0.25);">
        <div style="font-size:16px; font-weight:700; color:#B71C1C; margin-bottom:8px;">Sesi Hampir Berakhir</div>
        <div style="font-size:14px; color:#616161; margin-bottom:14px;">
          Sesi berakhir dalam <b>${sisaDetik} detik</b>. Klik untuk tetap aktif.
        </div>
        <button type="button" id="idle-lanjut" class="btn btn-primary">Lanjut Aktif</button>
      </div>`;
    document.body.appendChild(div);
    div.querySelector("#idle-lanjut").addEventListener("click", () => {
      resetTimer();
      div.remove();
    });
  }

  function cekIdle() {
    if (_sudahLogout) return;
    if (_modalTerbuka) {
      // reset timer saat modal terbuka, tapi jangan logout
      _lastActivity = Date.now();
      return;
    }
    const now = Date.now();
    const sisa = _batasMs - (now - _lastActivity);
    if (sisa <= 0) {
      logoutIdle();
      return;
    }
    if (sisa <= 60 * 1000) {
      if (!_sudahPeringatan) {
        _sudahPeringatan = true;
        tampilkanPeringatan(Math.ceil(sisa / 1000));
      }
    }
  }

  function pasangListenerAktivitas() {
    const evts = ["click", "keydown", "touchstart", "scroll", "mousemove"];
    evts.forEach((evt) => {
      document.addEventListener(evt, () => {
        if (_modalTerbuka) return;
        resetTimer();
      }, { passive: true });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        cekIdle();
        if (!_modalTerbuka) resetTimer();
      }
    });
  }

  function startIdleTimer(user) {
    const u = user || getUser();
    if (!u) return;
    const menit = timeoutPerRole(u.role);
    _batasMs = menit * 60 * 1000;
    _lastActivity = Date.now();
    _sudahPeringatan = false;
    _sudahLogout = false;

    pasangListenerAktivitas();
    if (_timer) clearInterval(_timer);
    _timer = setInterval(cekIdle, 30 * 1000);
  }

  function stopIdleTimer() {
    if (_timer) {
      clearInterval(_timer);
      _timer = null;
    }
  }

  // ---------- Proteksi Modal ----------
  function setModalTerbuka(flag) {
    _modalTerbuka = !!flag;
    if (_modalTerbuka) {
      _lastActivity = Date.now();
      _sudahPeringatan = false;
      const el = document.getElementById("idle-warning");
      if (el) el.remove();
    } else {
      resetTimer();
    }
  }

  // ---------- Require Login ----------
  function requireLogin() {
    const u = getUser();
    if (!u) {
      window.location.href = "index.html?reason=login";
      return null;
    }
    return u;
  }

  // ---------- Expose ----------
  Auth.getUser = getUser;
  Auth.setUser = setUser;
  Auth.clearSession = clearSession;
  Auth.requireLogin = requireLogin;
  Auth.startIdleTimer = startIdleTimer;
  Auth.stopIdleTimer = stopIdleTimer;
  Auth.logoutManual = logoutManual;
  Auth.logoutIdle = logoutIdle;
  Auth.setModalTerbuka = setModalTerbuka;
  Auth.timeoutPerRole = timeoutPerRole;
  Auth.resetTimer = resetTimer;

  window.Auth = Auth;
})();
