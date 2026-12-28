/* ============================================================
   js/core.js — Steam MP 7000
   Fungsi inti: utilitas & komunikasi API.
   Tidak ada logika bisnis khusus (bonus, kasbon, target, dll).
   Tidak ada fetch otomatis saat load.
   ============================================================ */

(function (global) {
  'use strict';

  /* ------------------------------------------------------------
     1. KOMUNIKASI API
     ------------------------------------------------------------ */

  /**
   * Panggil Google Apps Script Web App.
   * @param {string} action - nama action (read/insert/update/delete/...)
   * @param {object} data   - payload data
   * @returns {Promise<object>} response JSON
   * @throws {Error} jika response.error ada atau HTTP gagal
   */
  async function api(action, data) {
    const url = (global.APP_CONFIG && global.APP_CONFIG.GAS_URL) || '';
    if (!url) {
      throw new Error('APP_CONFIG.GAS_URL belum diset');
    }

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ action: action, data: data || {} })
      });
    } catch (err) {
      throw new Error('Gagal terhubung ke server: ' + (err && err.message ? err.message : err));
    }

    if (!res.ok) {
      throw new Error('HTTP ' + res.status + ' — ' + res.statusText);
    }

    let json;
    try {
      json = await res.json();
    } catch (err) {
      throw new Error('Response bukan JSON valid');
    }

    if (json && json.error) {
      throw new Error(String(json.error));
    }
    return json;
  }

  /** Baca data dari sheet (dengan filter opsional). */
  function apiRead(sheet, filter) {
    return api('read', { sheet: sheet, filter: filter || null });
  }

  /** Insert baris baru ke sheet. */
  function apiInsert(sheet, row) {
    return api('insert', { sheet: sheet, row: row });
  }

  /** Update baris berdasarkan id. */
  function apiUpdate(sheet, id, row) {
    return api('update', { sheet: sheet, id: id, row: row });
  }

  /** Hapus baris berdasarkan id. */
  function apiDelete(sheet, id) {
    return api('delete', { sheet: sheet, id: id });
  }

  /* ------------------------------------------------------------
     2. CACHE
     ------------------------------------------------------------ */

  /** Objek cache global. */
  const AppCache = {
    cabang: null,
    users: null,
    lastFetch: { cabang: 0, users: 0 }
  };
  global.AppCache = AppCache;

  /**
   * Ambil daftar cabang (cache).
   * @param {boolean} force - paksa fetch ulang
   * @returns {Promise<Array>}
   */
  async function getCabang(force) {
    if (!force && AppCache.cabang) {
      return AppCache.cabang;
    }
    const res = await apiRead('cabang');
    // Response bisa berupa { data: [...] } atau array langsung.
    const arr = Array.isArray(res) ? res : (res && res.data ? res.data : []);
    AppCache.cabang = arr;
    AppCache.lastFetch.cabang = Date.now();
    return arr;
  }

  /**
   * Ambil daftar users (cache).
   * @param {boolean} force - paksa fetch ulang
   * @returns {Promise<Array>}
   */
  async function getUsers(force) {
    if (!force && AppCache.users) {
      return AppCache.users;
    }
    const res = await apiRead('users');
    const arr = Array.isArray(res) ? res : (res && res.data ? res.data : []);
    AppCache.users = arr;
    AppCache.lastFetch.users = Date.now();
    return arr;
  }

  /** Reset semua cache (dipanggil setelah tambah/edit/hapus cabang/user). */
  function clearCache() {
    AppCache.cabang = null;
    AppCache.users = null;
    AppCache.lastFetch.cabang = 0;
    AppCache.lastFetch.users = 0;
  }

  /* ------------------------------------------------------------
     3. HELPER TANGGAL
     ------------------------------------------------------------ */

  /** Format Date → 'YYYY-MM-DD' pakai waktu LOKAL perangkat (bukan UTC). */
  function tanggalLokalISO(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());
    if (isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  /**
   * Normalisasi berbagai format tanggal → 'YYYY-MM-DD' lokal.
   * Menerima: Date, 'YYYY-MM-DD', 'YYYY-MM-DDTHH:mm:ssZ', 'DD/MM/YYYY'.
   * Tidak valid → ''.
   */
  function normalisasiTanggal(val) {
    if (val === null || val === undefined || val === '') return '';

    // Date object
    if (val instanceof Date) {
      return tanggalLokalISO(val);
    }

    const s = String(val).trim();
    if (!s) return '';

    // 'DD/MM/YYYY' (atau DD-MM-YYYY)
    let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) {
      const day = Number(m[1]);
      const mon = Number(m[2]);
      const yr = Number(m[3]);
      if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
        return yr + '-' + String(mon).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      }
      return '';
    }

    // 'YYYY-MM-DD' (boleh diikuti T...)
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (m) {
      const yr = Number(m[1]);
      const mon = Number(m[2]);
      const day = Number(m[3]);
      if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
        // Jika ada komponen jam & Z, tetap ambil tanggal lokal dari Date.
        if (/[T\s]/.test(s)) {
          const d = new Date(s);
          if (!isNaN(d.getTime())) {
            return tanggalLokalISO(d);
          }
        }
        return m[1] + '-' + m[2] + '-' + m[3];
      }
      return '';
    }

    // Fallback: coba parse Date
    const d2 = new Date(s);
    if (!isNaN(d2.getTime())) {
      return tanggalLokalISO(d2);
    }
    return '';
  }

  /**
   * Bulan berjalan.
   * @returns {{tahun:number, bulan:number, kode:string}}
   */
  function bulanBerjalan() {
    const now = new Date();
    const tahun = now.getFullYear();
    const bulan = now.getMonth() + 1;
    const kode = tahun + '-' + String(bulan).padStart(2, '0');
    return { tahun: tahun, bulan: bulan, kode: kode };
  }

  /** Tanggal kemarin → 'YYYY-MM-DD'. */
  function tanggalKemarin() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return tanggalLokalISO(d);
  }

  /** 'YYYY-MM-DD' → '21 Des 2026' (format Indonesia). */
  function formatTanggalIndo(yyyymmdd) {
    const iso = normalisasiTanggal(yyyymmdd);
    if (!iso) return '';
    const parts = iso.split('-');
    const y = Number(parts[0]);
    const mo = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const bulan = [
      'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
      'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
    ];
    if (mo < 0 || mo > 11) return '';
    return day + ' ' + bulan[mo] + ' ' + y;
  }

  /** Ambil tanggal laporan dari row → 'DD Bulan YYYY' (nama bulan lengkap). */
  function formatTanggalLaporan(row) {
    if (!row) return '';
    const raw = row.tanggal || row.tgl || row.date || row.tanggal_laporan || '';
    const iso = normalisasiTanggal(raw);
    if (!iso) return '';
    const parts = iso.split('-');
    const y = Number(parts[0]);
    const mo = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const bulan = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    if (mo < 0 || mo > 11) return '';
    return day + ' ' + bulan[mo] + ' ' + y;
  }

  /* ------------------------------------------------------------
     4. FORMAT RUPIAH & ANGKA
     ------------------------------------------------------------ */

  /** 'Rp 1.000' (Intl.NumberFormat id-ID). */
  function formatRupiah(n) {
    const num = Number(n);
    if (!isFinite(num)) return 'Rp 0';
    try {
      return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(num).replace(/\u00A0/g, ' ');
    } catch (e) {
      return 'Rp ' + Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }
  }

  /**
   * Bersihkan string → Number.
   * '20.000' → 20000, 'Rp20.000' → 20000, '20 000' → 20000, '-5.000' → -5000.
   * Kosong / tidak valid → 0.
   */
  function parseAngkaRibuan(str) {
    if (str === null || str === undefined) return 0;
    if (typeof str === 'number') return isFinite(str) ? str : 0;

    let s = String(str).trim();
    if (!s) return 0;

    // Pertahankan minus di depan.
    let negatif = false;
    if (/^-/.test(s) || /^\(.*\)$/.test(s)) {
      negatif = true;
      s = s.replace(/^\(|\)$/g, '');
    }

    // Hapus semua karakter kecuali digit dan minus.
    const digit = s.replace(/[^\d-]/g, '').replace(/-/g, '');
    if (!digit) return 0;
    const num = Number(digit);
    if (!isFinite(num)) return 0;
    return negatif ? -num : num;
  }

  /**
   * Pasang event input pada elemen agar menampilkan pemisah ribuan
   * saat user mengetik. Nilai asli dibaca lewat parseAngkaRibuan(el.value).
   * @param {HTMLInputElement} el
   */
  function formatAngkaInput(el) {
    if (!el || el._formatAngkaBound) return;
    el._formatAngkaBound = true;

    const apply = function () {
      const raw = el.value;
      if (raw === '' || raw === '-') return;
      const negatif = /^\s*-/.test(raw);
      const angka = parseAngkaRibuan(raw);
      if (angka === 0 && !/\d/.test(raw)) {
        el.value = negatif ? '-' : '';
        return;
      }
      const abs = Math.abs(angka);
      let formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      el.value = (negatif ? '-' : '') + formatted;
    };

    el.addEventListener('input', apply);
    el.addEventListener('blur', apply);
  }

  /* ------------------------------------------------------------
     5. TOAST / DIALOG / MODAL
     ------------------------------------------------------------ */

  let toastContainer = null;
  function ensureToastContainer() {
    if (toastContainer && document.body.contains(toastContainer)) return toastContainer;
    toastContainer = document.getElementById('core-toast-container');
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'core-toast-container';
      toastContainer.style.cssText =
        'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);' +
        'z-index:99999;display:flex;flex-direction:column;gap:8px;' +
        'align-items:center;pointer-events:none;';
      document.body.appendChild(toastContainer);
    }
    return toastContainer;
  }

  /**
   * Tampilkan toast.
   * @param {string} msg
   * @param {'info'|'sukses'|'error'|'warning'} tipe
   * @param {number} duration ms
   */
  function showToast(msg, tipe, duration) {
    tipe = tipe || 'info';
    duration = (typeof duration === 'number') ? duration : 2500;

    const colors = {
      info:    { bg: '#333',    fg: '#fff' },
      sukses:  { bg: '#16a34a', fg: '#fff' },
      error:   { bg: '#dc2626', fg: '#fff' },
      warning: { bg: '#f59e0b', fg: '#111' }
    };
    const c = colors[tipe] || colors.info;

    const box = document.createElement('div');
    box.className = 'core-toast core-toast-' + tipe;
    box.textContent = String(msg);
    box.style.cssText =
      'background:' + c.bg + ';color:' + c.fg + ';' +
      'padding:10px 16px;border-radius:8px;font-size:14px;' +
      'box-shadow:0 4px 12px rgba(0,0,0,.25);' +
      'opacity:0;transition:opacity .2s ease;max-width:80vw;' +
      'pointer-events:auto;';

    ensureToastContainer().appendChild(box);

    // fade in
    requestAnimationFrame(function () { box.style.opacity = '1'; });

    setTimeout(function () {
      box.style.opacity = '0';
      setTimeout(function () {
        if (box.parentNode) box.parentNode.removeChild(box);
      }, 220);
    }, duration);
  }

  /**
   * Dialog konfirmasi → Promise<boolean>.
   * @param {string} pesan
   * @param {string} judul
   * @returns {Promise<boolean>}
   */
  function showConfirm(pesan, judul) {
    judul = judul || 'Konfirmasi';
    return new Promise(function (resolve) {
      const overlay = document.createElement('div');
      overlay.className = 'core-confirm-overlay';
      overlay.style.cssText =
        'position:fixed;inset:0;background:rgba(0,0,0,.45);' +
        'z-index:100000;display:flex;align-items:center;justify-content:center;';

      const box = document.createElement('div');
      box.className = 'core-confirm-box';
      box.style.cssText =
        'background:#fff;color:#111;border-radius:12px;padding:20px;' +
        'min-width:260px;max-width:90vw;box-shadow:0 10px 30px rgba(0,0,0,.35);' +
        'font-size:14px;';

      const title = document.createElement('div');
      title.textContent = judul;
      title.style.cssText = 'font-weight:600;font-size:15px;margin-bottom:10px;';

      const body = document.createElement('div');
      body.textContent = String(pesan);
      body.style.cssText = 'margin-bottom:16px;white-space:pre-line;line-height:1.4;';

      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';

      const btnCancel = document.createElement('button');
      btnCancel.type = 'button';
      btnCancel.textContent = 'Batal';
      btnCancel.style.cssText =
        'padding:8px 14px;border-radius:8px;border:1px solid #ccc;' +
        'background:#f5f5f5;cursor:pointer;font-size:14px;';

      const btnOk = document.createElement('button');
      btnOk.type = 'button';
      btnOk.textContent = 'OK';
      btnOk.style.cssText =
        'padding:8px 14px;border-radius:8px;border:none;' +
        'background:#2563eb;color:#fff;cursor:pointer;font-size:14px;';

      function done(val) {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.removeEventListener('keydown', onKey);
        resolve(val);
      }

      function onKey(e) {
        if (e.key === 'Escape') done(false);
        else if (e.key === 'Enter') done(true);
      }

      btnCancel.addEventListener('click', function () { done(false); });
      btnOk.addEventListener('click', function () { done(true); });
      document.addEventListener('keydown', onKey);

      actions.appendChild(btnCancel);
      actions.appendChild(btnOk);
      box.appendChild(title);
      box.appendChild(body);
      box.appendChild(actions);
      overlay.appendChild(box);
      document.body.appendChild(overlay);

      setTimeout(function () { btnOk.focus(); }, 0);
    });
  }

  let activeModal = null;

  /**
   * Buka modal overlay.
   * @param {string} html - isi HTML modal
   * @param {object} opsi - { title, onClose, closable }
   */
  function showModal(html, opsi) {
    opsi = opsi || {};
    const closable = (opsi.closable === undefined) ? true : !!opsi.closable;

    // Tutup modal sebelumnya bila ada.
    if (activeModal) closeModal();

    const overlay = document.createElement('div');
    overlay.className = 'core-modal-overlay';
    overlay.style.cssText =
      'position:fixed;inset:0;background:rgba(0,0,0,.55);' +
      'z-index:100001;display:flex;align-items:center;justify-content:center;' +
      'padding:16px;';

    const box = document.createElement('div');
    box.className = 'core-modal-box';
    box.style.cssText =
      'background:#fff;color:#111;border-radius:12px;' +
      'max-width:92vw;max-height:92vh;overflow:auto;' +
      'box-shadow:0 10px 40px rgba(0,0,0,.4);min-width:280px;' +
      'display:flex;flex-direction:column;';

    if (opsi.title) {
      const header = document.createElement('div');
      header.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;' +
        'padding:14px 18px;border-bottom:1px solid #e5e5e5;';

      const t = document.createElement('div');
      t.textContent = opsi.title;
      t.style.cssText = 'font-weight:600;font-size:15px;';
      header.appendChild(t);

      if (closable) {
        const x = document.createElement('button');
        x.type = 'button';
        x.textContent = '✕';
        x.setAttribute('aria-label', 'Tutup');
        x.style.cssText =
          'border:none;background:transparent;font-size:18px;' +
          'cursor:pointer;line-height:1;padding:4px 8px;color:#666;';
        x.addEventListener('click', function () { closeModal(); });
        header.appendChild(x);
      }
      box.appendChild(header);
    }

    const content = document.createElement('div');
    content.className = 'core-modal-content';
    content.style.cssText = 'padding:18px;';
    content.innerHTML = html;
    box.appendChild(content);

    overlay.appendChild(box);
    document.body.appendChild(overlay);

    activeModal = {
      overlay: overlay,
      box: box,
      onClose: typeof opsi.onClose === 'function' ? opsi.onClose : null,
      closable: closable
    };

    // Jika closable, klik di luar box menutup.
    if (closable) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeModal();
      });
    }
  }

  /** Tutup modal aktif. */
  function closeModal() {
    if (!activeModal) return;
    const m = activeModal;
    activeModal = null;
    if (m.overlay && m.overlay.parentNode) {
      m.overlay.parentNode.removeChild(m.overlay);
    }
    if (typeof m.onClose === 'function') {
      try { m.onClose(); } catch (e) { /* ignore */ }
    }
  }

  /* ------------------------------------------------------------
     6. HELPER UMUM
     ------------------------------------------------------------ */

  /** Escape teks untuk mencegah XSS saat render HTML. */
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Ambil objek user dari localStorage 'user' atau null. */
  function getUserSession() {
    try {
      const raw = localStorage.getItem('user');
      if (!raw) return null;
      const obj = JSON.parse(raw);
      return (obj && typeof obj === 'object') ? obj : null;
    } catch (e) {
      return null;
    }
  }

  /**
   * Cek apakah user saat ini punya salah satu role.
   * @param {string[]|string} roleList
   * @returns {boolean}
   */
  function isRole(roleList) {
    const user = getUserSession();
    if (!user) return false;
    const list = Array.isArray(roleList) ? roleList : [roleList];
    const userRole = user.role || user.roles || '';
    if (Array.isArray(userRole)) {
      return userRole.some(function (r) { return list.indexOf(r) !== -1; });
    }
    return list.indexOf(userRole) !== -1;
  }

  /** Cari nama cabang dari cache berdasarkan cabangId. */
  function getCabangName(cabangId) {
    if (!AppCache.cabang) return '';
    if (cabangId === null || cabangId === undefined) return '';
    const id = String(cabangId);
    for (let i = 0; i < AppCache.cabang.length; i++) {
      const c = AppCache.cabang[i];
      if (!c) continue;
      const cid = c.id !== undefined ? String(c.id) : (c.cabang_id !== undefined ? String(c.cabang_id) : '');
      if (cid === id) {
        return c.nama || c.nama_cabang || c.cabang || '';
      }
    }
    return '';
  }

  /** Cari nama user dari cache berdasarkan userId. */
  function getNamaUser(userId) {
    if (!AppCache.users) return '';
    if (userId === null || userId === undefined) return '';
    const id = String(userId);
    for (let i = 0; i < AppCache.users.length; i++) {
      const u = AppCache.users[i];
      if (!u) continue;
      const uid = u.id !== undefined ? String(u.id) : (u.user_id !== undefined ? String(u.user_id) : '');
      if (uid === id) {
        return u.nama || u.username || u.name || '';
      }
    }
    return '';
  }

  /** Debounce fungsi. */
  function debounce(fn, delay) {
    let timer = null;
    delay = (typeof delay === 'number') ? delay : 300;
    return function () {
      const ctx = this;
      const args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(ctx, args);
      }, delay);
    };
  }

  /* ------------------------------------------------------------
     7. INIT UMUM
     ------------------------------------------------------------ */

  // Tidak ada fetch otomatis saat DOMContentLoaded.
  // Modul tab yang akan memanggil getCabang()/getUsers() saat dibuka.
  document.addEventListener('DOMContentLoaded', function () {
    // Sengaja kosong — tidak melakukan fetch apa pun.
  });

  /* ------------------------------------------------------------
     EKSPOR GLOBAL
     ------------------------------------------------------------ */

  const Core = {
    // API
    api: api,
    apiRead: apiRead,
    apiInsert: apiInsert,
    apiUpdate: apiUpdate,
    apiDelete: apiDelete,
    // Cache
    AppCache: AppCache,
    getCabang: getCabang,
    getUsers: getUsers,
    clearCache: clearCache,
    // Tanggal
    tanggalLokalISO: tanggalLokalISO,
    normalisasiTanggal: normalisasiTanggal,
    bulanBerjalan: bulanBerjalan,
    tanggalKemarin: tanggalKemarin,
    formatTanggalIndo: formatTanggalIndo,
    formatTanggalLaporan: formatTanggalLaporan,
    // Rupiah & angka
    formatRupiah: formatRupiah,
    parseAngkaRibuan: parseAngkaRibuan,
    formatAngkaInput: formatAngkaInput,
    // Toast / dialog / modal
    showToast: showToast,
    showConfirm: showConfirm,
    showModal: showModal,
    closeModal: closeModal,
    // Umum
    escapeHtml: escapeHtml,
    isRole: isRole,
    getUserSession: getUserSession,
    getCabangName: getCabangName,
    getNamaUser: getNamaUser,
    debounce: debounce
  };

  global.Core = Core;

  // Juga tempel di top-level agar modul lain bisa memanggil langsung.
  global.api = api;
  global.apiRead = apiRead;
  global.apiInsert = apiInsert;
  global.apiUpdate = apiUpdate;
  global.apiDelete = apiDelete;
  global.getCabang = getCabang;
  global.getUsers = getUsers;
  global.clearCache = clearCache;
  global.tanggalLokalISO = tanggalLokalISO;
  global.normalisasiTanggal = normalisasiTanggal;
  global.bulanBerjalan = bulanBerjalan;
  global.tanggalKemarin = tanggalKemarin;
  global.formatTanggalIndo = formatTanggalIndo;
  global.formatTanggalLaporan = formatTanggalLaporan;
  global.formatRupiah = formatRupiah;
  global.parseAngkaRibuan = parseAngkaRibuan;
  global.formatAngkaInput = formatAngkaInput;
  global.showToast = showToast;
  global.showConfirm = showConfirm;
  global.showModal = showModal;
  global.closeModal = closeModal;
  global.escapeHtml = escapeHtml;
  global.isRole = isRole;
  global.getUserSession = getUserSession;
  global.getCabangName = getCabangName;
  global.getNamaUser = getNamaUser;
  global.debounce = debounce;

})(window);
