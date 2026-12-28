/* ============================================================
   js/freelance.js — Master Data Freelance Lintas Cabang
   ------------------------------------------------------------
   - Freelance bekerja di cabang mana saja (cabang_id kosong).
   - Disimpan di sheet 'users' dengan role "FREELANCE".
   - user_id = "FREELANCE:<nama>" (konsisten dgn laporan_harian).
   - Hanya Owner & Admin yang boleh kelola master.
   - KT hanya bisa memilih dari dropdown di input harian.
   ============================================================ */
(function () {
  'use strict';

  // ---------- Konstanta ----------
  var ROLE_FREELANCE   = 'FREELANCE';
  var PREFIX_USER_ID   = 'FREELANCE:';
  var SHEET_USERS      = 'users';
  var CACHE_KEY        = 'master_freelance';
  var CACHE_TTL_MS     = 5 * 60 * 1000; // 5 menit
  var OPSI_BARU        = '__DAFTAR_BARU__';
  var LABEL_BARU       = '-- Daftarkan Nama Baru --';

  // ---------- Cache internal ----------
  var _cache = { data: null, ts: 0 };

  // ---------- Helper ----------
  function _now() { return Date.now(); }

  function _norm(nama) {
    return String(nama || '').trim().replace(/\s+/g, ' ');
  }

  function _keyNama(nama) {
    return _norm(nama).toLowerCase();
  }

  function _userIdFromNama(nama) {
    return PREFIX_USER_ID + _norm(nama);
  }

  function _namaFromUserId(userId) {
    var s = String(userId || '');
    if (s.indexOf(PREFIX_USER_ID) === 0) {
      return s.substring(PREFIX_USER_ID.length);
    }
    return s;
  }

  function _isOwnerOrAdmin() {
    try {
      var sesi = (window.Core && Core.getUserSession) ? Core.getUserSession() : null;
      if (!sesi) return false;
      var role = String(sesi.role || '').toUpperCase();
      return role === 'OWNER' || role === 'ADMIN';
    } catch (e) {
      return false;
    }
  }

  function _toast(msg, tipe) {
    if (window.Core && Core.showToast) Core.showToast(msg, tipe || 'info');
    else console.log('[Freelance]', msg);
  }

  function _konfirmasi(msg) {
    if (window.Core && Core.showConfirm) {
      return Promise.resolve(Core.showConfirm(msg));
    }
    return Promise.resolve(window.confirm(msg));
  }

  function _log(aksi, detail, warna) {
    try {
      if (window.Core && typeof Core.logActivity === 'function') {
        Core.logActivity(aksi, detail, warna || 'HIJAU');
      }
    } catch (e) { /* log tidak boleh mengganggu alur */ }
  }

  function _clearCache() {
    _cache.data = null;
    _cache.ts = 0;
    try {
      if (window.Core && typeof Core.clearCache === 'function') {
        Core.clearCache(CACHE_KEY);
      }
    } catch (e) { /* abaikan */ }
  }

  // ---------- Baca users (mentah) via Core ----------
  function _bacaUsersMentah() {
    // Core.getUsers() sudah mengembalikan array users (mungkin ter-cache).
    // Jika belum ada, fallback ke apiRead.
    try {
      if (window.Core && typeof Core.getUsers === 'function') {
        var u = Core.getUsers();
        if (Array.isArray(u)) return u;
      }
    } catch (e) { /* lanjut fallback */ }

    if (window.Core && typeof Core.apiRead === 'function') {
      var res = Core.apiRead(SHEET_USERS);
      if (Array.isArray(res)) return res;
      if (res && Array.isArray(res.data)) return res.data;
    }
    return [];
  }

  // ============================================================
  // A. FUNGSI UTAMA
  // ============================================================

  /**
   * getMasterFreelance — baca master freelance aktif (role FREELANCE, aktif=true).
   * @param {boolean} force  true = abaikan cache
   * @returns {Array<{id, user_id, nama}>}
   */
  function getMasterFreelance(force) {
    if (!force && _cache.data && (_now() - _cache.ts) < CACHE_TTL_MS) {
      return _cache.data.slice();
    }

    var users = _bacaUsersMentah();
    var hasil = [];
    for (var i = 0; i < users.length; i++) {
      var u = users[i] || {};
      var role = String(u.role || '').toUpperCase();
      if (role !== ROLE_FREELANCE) continue;

      // aktif: true / 'TRUE' / 1 / undefined dianggap aktif; false eksplisit = nonaktif
      var aktif = u.aktif;
      var aktifBool = !(aktif === false || aktif === 'FALSE' || aktif === 0 || aktif === '0');
      if (!aktifBool) continue;

      var userId = u.user_id || u.id || _userIdFromNama(u.nama);
      var nama = _norm(u.nama || _namaFromUserId(userId));
      if (!nama) continue;

      hasil.push({
        id: u.id || userId,
        user_id: userId,
        nama: nama
      });
    }

    // urutkan alfabetis
    hasil.sort(function (a, b) {
      return a.nama.toLowerCase().localeCompare(b.nama.toLowerCase());
    });

    _cache.data = hasil;
    _cache.ts = _now();
    return hasil.slice();
  }

  /**
   * cariFreelanceByNama — cari di master (case-insensitive).
   * @returns {object|null}
   */
  function cariFreelanceByNama(nama) {
    var key = _keyNama(nama);
    if (!key) return null;
    var list = getMasterFreelance(false);
    for (var i = 0; i < list.length; i++) {
      if (_keyNama(list[i].nama) === key) return list[i];
    }
    return null;
  }

  /**
   * tambahFreelance — validasi unik, insert ke users role FREELANCE, catat log.
   * @param {string} nama
   * @returns {object} { ok, data?, message? }
   */
  function tambahFreelance(nama) {
    if (!_isOwnerOrAdmin()) {
      _toast('Hanya Owner/Admin yang dapat menambah freelance.', 'error');
      return { ok: false, message: 'Akses ditolak' };
    }

    var nm = _norm(nama);
    if (!nm) {
      _toast('Nama freelance tidak boleh kosong.', 'error');
      return { ok: false, message: 'Nama kosong' };
    }

    // cek duplikat case-insensitive (termasuk yang nonaktif agar tidak dobel orang)
    var users = _bacaUsersMentah();
    var key = _keyNama(nm);
    for (var i = 0; i < users.length; i++) {
      var u = users[i] || {};
      if (String(u.role || '').toUpperCase() !== ROLE_FREELANCE) continue;
      if (_keyNama(u.nama || _namaFromUserId(u.user_id)) === key) {
        // jika ada tapi nonaktif → aktifkan kembali
        var aktifBool = !(u.aktif === false || u.aktif === 'FALSE' || u.aktif === 0 || u.aktif === '0');
        if (!aktifBool) {
          try {
            Core.apiUpdate(SHEET_USERS, u.id || u.user_id, { aktif: true });
            _log('TAMBAH_FREELANCE', 'Aktifkan kembali: ' + u.nama, 'HIJAU');
            _clearCache();
            _toast('Freelance "' + u.nama + '" diaktifkan kembali.', 'success');
            return { ok: true, data: { id: u.id || u.user_id, user_id: u.user_id, nama: u.nama } };
          } catch (e) {
            _toast('Gagal mengaktifkan freelance: ' + e.message, 'error');
            return { ok: false, message: e.message };
          }
        }
        _toast('Freelance "' + u.nama + '" sudah ada.', 'warning');
        return { ok: false, message: 'Duplikat', data: { id: u.id || u.user_id, user_id: u.user_id, nama: u.nama } };
      }
    }

    // insert baru
    var userId = _userIdFromNama(nm);
    var row = {
      user_id: userId,
      nama: nm,
      role: ROLE_FREELANCE,
      jabatan: ROLE_FREELANCE,
      cabang_id: '',
      aktif: true,
      password: '-'
    };

    try {
      Core.apiInsert(SHEET_USERS, row);
      _log('TAMBAH_FREELANCE', 'Tambah: ' + nm, 'HIJAU');
      _clearCache();
      _toast('Freelance "' + nm + '" ditambahkan.', 'success');
      return { ok: true, data: { id: userId, user_id: userId, nama: nm } };
    } catch (e) {
      _toast('Gagal menambah freelance: ' + e.message, 'error');
      return { ok: false, message: e.message };
    }
  }

  /**
   * hapusFreelance — soft delete (aktif=false). Laporan lama tetap utuh.
   * @param {string} userId  user_id ("FREELANCE:<nama>") atau id baris
   * @returns {object} { ok, message? }
   */
  function hapusFreelance(userId) {
    if (!_isOwnerOrAdmin()) {
      _toast('Hanya Owner/Admin yang dapat menghapus freelance.', 'error');
      return { ok: false, message: 'Akses ditolak' };
    }

    var uid = String(userId || '').trim();
    if (!uid) return { ok: false, message: 'ID kosong' };

    // cari baris users yang cocok (by user_id atau id)
    var users = _bacaUsersMentah();
    var target = null;
    for (var i = 0; i < users.length; i++) {
      var u = users[i] || {};
      if (String(u.role || '').toUpperCase() !== ROLE_FREELANCE) continue;
      if (u.user_id === uid || u.id === uid) { target = u; break; }
    }
    if (!target) {
      _toast('Freelance tidak ditemukan.', 'error');
      return { ok: false, message: 'Tidak ditemukan' };
    }

    var nama = _norm(target.nama || _namaFromUserId(target.user_id));
    var idBaris = target.id || target.user_id;

    return _konfirmasi('Nonaktifkan freelance "' + nama + '"?\nLaporan lama tetap tersimpan.')
      .then(function (ya) {
        if (!ya) return { ok: false, message: 'Dibatalkan' };
        try {
          Core.apiUpdate(SHEET_USERS, idBaris, { aktif: false });
          _log('HAPUS_FREELANCE', 'Nonaktifkan: ' + nama, 'MERAH');
          _clearCache();
          _toast('Freelance "' + nama + '" dinonaktifkan.', 'success');
          return { ok: true };
        } catch (e) {
          _toast('Gagal menghapus freelance: ' + e.message, 'error');
          return { ok: false, message: e.message };
        }
      });
  }

  // ============================================================
  // B. DROPDOWN DI INPUT HARIAN (dipanggil input.js)
  // ============================================================

  /**
   * renderDropdownFreelance — isi <select> dengan opsi "Daftarkan Nama Baru"
   * + daftar freelance aktif.
   * @param {HTMLSelectElement} selectEl
   * @param {string} currentValue  user_id atau nama yang sedang terpilih
   */
  function renderDropdownFreelance(selectEl, currentValue) {
    if (!selectEl) return;
    var list = getMasterFreelance(false);

    selectEl.innerHTML = '';

    var optBaru = document.createElement('option');
    optBaru.value = OPSI_BARU;
    optBaru.textContent = LABEL_BARU;
    selectEl.appendChild(optBaru);

    var cur = String(currentValue || '').trim();
    var curKey = _keyNama(_namaFromUserId(cur));
    var adaTerpilih = false;

    for (var i = 0; i < list.length; i++) {
      var f = list[i];
      var opt = document.createElement('option');
      opt.value = f.user_id;
      opt.textContent = f.nama;
      opt.dataset.nama = f.nama;
      if (cur && (f.user_id === cur || _keyNama(f.nama) === curKey)) {
        opt.selected = true;
        adaTerpilih = true;
      }
      selectEl.appendChild(opt);
    }

    // jika currentValue tidak ada di master tapi terisi → pilih opsi baru
    if (!adaTerpilih && cur && cur !== OPSI_BARU) {
      selectEl.value = OPSI_BARU;
    }
  }

  /**
   * resolveFreelanceUntukSimpan — dipanggil input.js saat simpan laporan.
   * - Jika user_id dari dropdown → pakai itu.
   * - Jika "Daftarkan Nama Baru" + nama manual → cek master; jika belum ada
   *   → tambah otomatis (jika role mengizinkan) atau tolak.
   * @param {string} pilihan  nilai select (user_id atau OPSI_BARU)
   * @param {string} namaManual  nama yang diketik (jika OPSI_BARU)
   * @returns {object} { ok, user_id, nama, message? }
   */
  function resolveFreelanceUntukSimpan(pilihan, namaManual) {
    var p = String(pilihan || '').trim();

    if (p && p !== OPSI_BARU) {
      var namaDariId = _namaFromUserId(p);
      var found = cariFreelanceByNama(namaDariId);
      if (found) return { ok: true, user_id: found.user_id, nama: found.nama };
      // user_id format FREELANCE:<nama> tetap valid walau tak ada di master
      return { ok: true, user_id: p, nama: namaDariId };
    }

    // mode daftar baru
    var nm = _norm(namaManual);
    if (!nm) return { ok: false, message: 'Nama freelance wajib diisi.' };

    var ada = cariFreelanceByNama(nm);
    if (ada) {
      return { ok: true, user_id: ada.user_id, nama: ada.nama, sudahAda: true };
    }

    // belum ada di master → coba tambah otomatis
    if (_isOwnerOrAdmin()) {
      var res = tambahFreelance(nm);
      if (res.ok && res.data) {
        return { ok: true, user_id: res.data.user_id, nama: res.data.nama, baru: true };
      }
      // jika gagal karena duplikat (balapan), coba cari lagi
      var ada2 = cariFreelanceByNama(nm);
      if (ada2) return { ok: true, user_id: ada2.user_id, nama: ada2.nama, sudahAda: true };
      return { ok: false, message: res.message || 'Gagal menambah freelance.' };
    }

    // KT tidak boleh menambah master → tolak
    return {
      ok: false,
      message: 'Nama freelance belum terdaftar. Minta Owner/Admin mendaftarkan dulu.'
    };
  }

  // ============================================================
  // C. KELOLA FREELANCE (OWNER & ADMIN) — di tab Manajemen
  // ============================================================

  /**
   * initMasterFreelance — render UI "Kelola Freelance" ke container.
   * @param {HTMLElement} container
   */
  function initMasterFreelance(container) {
    if (!container) return;

    if (!_isOwnerOrAdmin()) {
      container.innerHTML = '<div class="freelance-empty">Hanya Owner/Admin yang dapat mengelola master freelance.</div>';
      return;
    }

    container.innerHTML = '';
    container.classList.add('freelance-panel');

    // Judul + tombol tambah
    var header = document.createElement('div');
    header.className = 'freelance-header';
    header.innerHTML =
      '<h3 class="freelance-title">Kelola Freelance</h3>' +
      '<button type="button" class="btn btn-primary" id="btnTambahFreelance">+ Tambah Freelance</button>';
    container.appendChild(header);

    // Area input tambah (tersembunyi awalnya)
    var formTambah = document.createElement('div');
    formTambah.className = 'freelance-form';
    formTambah.style.display = 'none';
    formTambah.innerHTML =
      '<input type="text" id="inputNamaFreelance" class="form-control" placeholder="Nama freelance baru" autocomplete="off" />' +
      '<button type="button" class="btn btn-success" id="btnSimpanFreelance">Simpan</button>' +
      '<button type="button" class="btn btn-secondary" id="btnBatalFreelance">Batal</button>';
    container.appendChild(formTambah);

    // Daftar
    var listEl = document.createElement('div');
    listEl.className = 'freelance-list';
    listEl.id = 'freelanceList';
    container.appendChild(listEl);

    // Event tombol tambah
    header.querySelector('#btnTambahFreelance').addEventListener('click', function () {
      formTambah.style.display = 'flex';
      var inp = formTambah.querySelector('#inputNamaFreelance');
      inp.value = '';
      inp.focus();
    });

    formTambah.querySelector('#btnBatalFreelance').addEventListener('click', function () {
      formTambah.style.display = 'none';
    });

    formTambah.querySelector('#btnSimpanFreelance').addEventListener('click', function () {
      var inp = formTambah.querySelector('#inputNamaFreelance');
      var nm = inp.value;
      var res = tambahFreelance(nm);
      if (res && res.ok) {
        formTambah.style.display = 'none';
        inp.value = '';
        _renderList(listEl);
      }
    });

    // Enter untuk simpan
    formTambah.querySelector('#inputNamaFreelance').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        formTambah.querySelector('#btnSimpanFreelance').click();
      }
    });

    _renderList(listEl);
  }

  /**
   * _renderList — render daftar freelance aktif + tombol hapus.
   */
  function _renderList(listEl) {
    if (!listEl) return;
    var list = getMasterFreelance(true);

    listEl.innerHTML = '';

    if (!list.length) {
      listEl.innerHTML = '<div class="freelance-empty">Belum ada freelance terdaftar.</div>';
      return;
    }

    var ul = document.createElement('ul');
    ul.className = 'freelance-items';

    for (var i = 0; i < list.length; i++) {
      (function (f) {
        var li = document.createElement('li');
        li.className = 'freelance-item';

        var nm = document.createElement('span');
        nm.className = 'freelance-nama';
        nm.textContent = f.nama;

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-danger btn-sm';
        btn.textContent = 'Hapus';
        btn.addEventListener('click', function () {
          var p = hapusFreelance(f.user_id);
          if (p && typeof p.then === 'function') {
            p.then(function (r) {
              if (r && r.ok) _renderList(listEl);
            });
          }
        });

        li.appendChild(nm);
        li.appendChild(btn);
        ul.appendChild(li);
      })(list[i]);
    }

    listEl.appendChild(ul);
  }

  // ============================================================
  // EXPORT
  // ============================================================
  var Freelance = {
    // konstanta
    ROLE: ROLE_FREELANCE,
    PREFIX: PREFIX_USER_ID,
    OPSI_BARU: OPSI_BARU,
    LABEL_BARU: LABEL_BARU,
    // fungsi utama
    getMasterFreelance: getMasterFreelance,
    cariFreelanceByNama: cariFreelanceByNama,
    tambahFreelance: tambahFreelance,
    hapusFreelance: hapusFreelance,
    // dropdown & integrasi input
    renderDropdownFreelance: renderDropdownFreelance,
    resolveFreelanceUntukSimpan: resolveFreelanceUntukSimpan,
    // kelola
    initMasterFreelance: initMasterFreelance,
    // util
    clearCache: _clearCache,
    _isOwnerOrAdmin: _isOwnerOrAdmin
  };

  window.Freelance = Freelance;

  // juga ekspor ke global top-level agar mudah dipanggil
  window.getMasterFreelance        = getMasterFreelance;
  window.tambahFreelance           = tambahFreelance;
  window.hapusFreelance            = hapusFreelance;
  window.initMasterFreelance       = initMasterFreelance;
  window.renderDropdownFreelance   = renderDropdownFreelance;
  window.resolveFreelanceUntukSimpan = resolveFreelanceUntukSimpan;

})();
