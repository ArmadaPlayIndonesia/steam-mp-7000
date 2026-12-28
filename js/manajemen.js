/* ============================================================
   js/manajemen.js — Tab Manajemen (khusus OWNER & ADMIN)
   Aplikasi Steam MP 7000
   ------------------------------------------------------------
   Tanggung jawab:
   - Kelola Cabang (CRUD)
   - Kelola User (CRUD, reset password, naik/turun jabatan, ubah ID)
   - Kelola Freelance (delegasi ke Freelance.initMasterFreelance)
   ------------------------------------------------------------
   ATURAN:
   - Hanya OWNER & ADMIN yang boleh mengakses.
   - Tidak menduplikasi logika freelance.
   - Semua perubahan memanggil Core.clearCache().
   - Semua aksi tercatat di log dengan warna sesuai aturan.
   ============================================================ */

(function (global) {
  'use strict';

  /* ------------------------------------------------------------
     STATE LOKAL
     ------------------------------------------------------------ */
  var _container = null;      // container #tab-manajemen
  var _user = null;           // user session aktif
  var _cabangList = [];       // cache cabang (dari Core)
  var _usersList = [];        // cache users (dari Core)
  var _modalTerbuka = false;  // flag modal form

  /* ------------------------------------------------------------
     HELPER: pastikan Core & Auth tersedia
     ------------------------------------------------------------ */
  function _core() {
    return global.Core || {};
  }

  function _auth() {
    return global.Auth || {};
  }

  /* ------------------------------------------------------------
     HELPER: cek hak akses (OWNER / ADMIN)
     ------------------------------------------------------------ */
  function _bolehManajemen(user) {
    if (!user) return false;
    var role = String(user.role || '').toUpperCase();
    return role === 'OWNER' || role === 'ADMIN';
  }

  function _isOwner(user) {
    return user && String(user.role || '').toUpperCase() === 'OWNER';
  }

  function _isAdmin(user) {
    return user && String(user.role || '').toUpperCase() === 'ADMIN';
  }

  /* ------------------------------------------------------------
     HELPER: escape HTML sederhana
     ------------------------------------------------------------ */
  function _esc(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ------------------------------------------------------------
     HELPER: format rupiah via Core
     ------------------------------------------------------------ */
  function _rupiah(v) {
    var C = _core();
    if (typeof C.formatRupiah === 'function') return C.formatRupiah(v);
    var n = Number(v || 0);
    return 'Rp ' + n.toLocaleString('id-ID');
  }

  /* ------------------------------------------------------------
     HELPER: toast & confirm via Core
     ------------------------------------------------------------ */
  function _toast(msg, tipe) {
    var C = _core();
    if (typeof C.showToast === 'function') {
      C.showToast(msg, tipe || 'info');
    } else {
      // fallback minimal
      if (tipe === 'error') console.error(msg);
      else console.log(msg);
    }
  }

  function _confirm(msg, cb) {
    var C = _core();
    if (typeof C.showConfirm === 'function') {
      C.showConfirm(msg, cb);
    } else {
      // fallback: native confirm
      if (global.confirm(msg)) cb();
    }
  }

  /* ------------------------------------------------------------
     HELPER: catat log via Core (fallback aman)
     Format: Core.catatLog(pesan, warna) atau Core.logAktivitas
     ------------------------------------------------------------ */
  function _catatLog(pesan, warna) {
    var C = _core();
    var fn = C.catatLog || C.logAktivitas || C.tulisLog;
    if (typeof fn === 'function') {
      try {
        fn.call(C, pesan, warna);
      } catch (e) {
        // jangan sampai log gagal menghentikan aksi utama
        console.warn('[Manajemen] gagal catat log:', e);
      }
    }
  }

  /* ------------------------------------------------------------
     HELPER: buka/tutup modal (set flag Auth)
     ------------------------------------------------------------ */
  function _setModalTerbuka(v) {
    _modalTerbuka = !!v;
    var A = _auth();
    if (typeof A.setModalTerbuka === 'function') {
      A.setModalTerbuka(_modalTerbuka);
    }
  }

  /* ------------------------------------------------------------
     HELPER: modal generik (overlay + card)
     ------------------------------------------------------------ */
  function _buatModal(judul, isiHtml, onSimpan, opsi) {
    opsi = opsi || {};
    // hapus modal lama jika ada
    var lama = document.getElementById('manajemen-modal');
    if (lama) lama.parentNode.removeChild(lama);

    var overlay = document.createElement('div');
    overlay.id = 'manajemen-modal';
    overlay.className = 'modal-overlay';
    overlay.style.cssText =
      'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;' +
      'display:flex;align-items:center;justify-content:center;padding:16px;';

    var card = document.createElement('div');
    card.className = 'modal-card';
    card.style.cssText =
      'background:#fff;border-radius:12px;max-width:520px;width:100%;' +
      'max-height:90vh;overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.35);';

    card.innerHTML =
      '<div class="modal-header" style="display:flex;justify-content:space-between;' +
      'align-items:center;padding:14px 18px;border-bottom:1px solid #eee;">' +
      '<h3 style="margin:0;font-size:16px;">' + _esc(judul) + '</h3>' +
      '<button type="button" class="btn-tutup-modal" aria-label="Tutup" ' +
      'style="background:none;border:none;font-size:22px;cursor:pointer;line-height:1;">&times;</button>' +
      '</div>' +
      '<div class="modal-body" style="padding:16px 18px;">' + isiHtml + '</div>' +
      '<div class="modal-footer" style="display:flex;gap:8px;justify-content:flex-end;' +
      'padding:12px 18px;border-top:1px solid #eee;">' +
      '<button type="button" class="btn-batal-modal" style="padding:8px 14px;' +
      'border:1px solid #ccc;background:#fff;border-radius:6px;cursor:pointer;">Batal</button>' +
      '<button type="button" class="btn-simpan-modal" style="padding:8px 14px;' +
      'border:none;background:#1a73e8;color:#fff;border-radius:6px;cursor:pointer;">' +
      _esc(opsi.labelSimpan || 'Simpan') + '</button>' +
      '</div>';

    overlay.appendChild(card);
    document.body.appendChild(overlay);

    // tutup via tombol X / batal / klik overlay
    function tutup() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      _setModalTerbuka(false);
      if (typeof opsi.onTutup === 'function') opsi.onTutup();
    }

    card.querySelector('.btn-tutup-modal').addEventListener('click', tutup);
    card.querySelector('.btn-batal-modal').addEventListener('click', tutup);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) tutup();
    });

    card.querySelector('.btn-simpan-modal').addEventListener('click', function () {
      if (typeof onSimpan === 'function') {
        var hasil = onSimpan(card);
        // onSimpan boleh mengembalikan false untuk menahan modal
        if (hasil === false) return;
      }
      tutup();
    });

    _setModalTerbuka(true);
    return { overlay: overlay, card: card, tutup: tutup };
  }

  /* ------------------------------------------------------------
     HELPER: tombol "Lihat Sandi" (icon mata)
     ------------------------------------------------------------ */
  function _pasangToggleSandi(inputEl) {
    if (!inputEl) return;
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:relative;';
    inputEl.parentNode.insertBefore(wrap, inputEl);
    wrap.appendChild(inputEl);
    inputEl.style.paddingRight = '40px';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.title = 'Lihat / sembunyikan sandi';
    btn.setAttribute('aria-label', 'Lihat sandi');
    btn.textContent = '👁';
    btn.style.cssText =
      'position:absolute;right:6px;top:50%;transform:translateY(-50%);' +
      'background:none;border:none;cursor:pointer;font-size:16px;' +
      'padding:4px 6px;line-height:1;color:#555;';
    wrap.appendChild(btn);

    btn.addEventListener('click', function () {
      if (inputEl.type === 'password') {
        inputEl.type = 'text';
        btn.textContent = '🙈';
        btn.title = 'Sembunyikan sandi';
      } else {
        inputEl.type = 'password';
        btn.textContent = '👁';
        btn.title = 'Lihat sandi';
      }
    });
  }

  /* ------------------------------------------------------------
     HELPER: validasi user_id
     Hanya huruf, angka, underscore; min 3 karakter.
     ------------------------------------------------------------ */
  function _validasiUserId(id) {
    var s = String(id || '');
    if (s.length < 3) return false;
    return /^[A-Za-z0-9_]+$/.test(s);
  }

  /* ------------------------------------------------------------
     HELPER: cek ID unik di _usersList (kecuali userId tertentu)
     ------------------------------------------------------------ */
  function _idUnik(id, kecualiUserId) {
    var target = String(id || '').toLowerCase();
    for (var i = 0; i < _usersList.length; i++) {
      var u = _usersList[i];
      var uid = String(u.user_id || '').toLowerCase();
      var nama = String(u.nama || '').toLowerCase();
      // cek terhadap user_id, dan juga nama? Aturan: ID unik (tidak boleh
      // sama dengan user lain). Kita cek user_id dan nama agar aman.
      if (kecualiUserId && String(u.user_id || '').toLowerCase() === String(kecualiUserId).toLowerCase()) {
        continue;
      }
      if (uid === target) return false;
      // juga cegah ID sama dengan nama user lain (hindari konflik login)
      if (nama === target) return false;
    }
    return true;
  }

  /* ------------------------------------------------------------
     HELPER: parsing baris sheet ke objek
     Core.getUsers() / Core.getCabang() diharapkan mengembalikan array
     objek. Namun kita siapkan normalisasi agar aman.
     ------------------------------------------------------------ */
  function _normalisasiCabang(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(function (c) {
      return {
        id: c.id || c.id_cabang || c.cabang_id || c.row || c.rowIndex || '',
        nama: c.nama || c.nama_cabang || c.cabang || '',
        target_harian: Number(c.target_harian || c.target || 0),
        bonus_kepala_toko: Number(c.bonus_kepala_toko || c.bonus_kt || 10000),
        bonus_karyawan: Number(c.bonus_karyawan || c.bonus_kary || 5000)
      };
    });
  }

  function _normalisasiUser(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(function (u) {
      return {
        id: u.id || u.user_id || u.username || u.row || '',
        user_id: u.user_id || u.username || u.id || '',
        nama: u.nama || u.nama_lengkap || '',
        password: u.password || u.sandi || '',
        role: String(u.role || '').toUpperCase(),
        cabang: u.cabang || u.nama_cabang || u.cabang_id || '',
        jabatan: u.jabatan || '',
        aktif: (u.aktif === false || String(u.aktif).toLowerCase() === 'false' || u.aktif === 0 || String(u.aktif) === '0') ? false : true
      };
    });
  }

  /* ------------------------------------------------------------
     LOAD DATA: cabang & users (pakai cache Core)
     ------------------------------------------------------------ */
  function _loadData() {
    var C = _core();

    var pCabang = (typeof C.getCabang === 'function')
      ? Promise.resolve(C.getCabang())
      : Promise.resolve([]);

    var pUsers = (typeof C.getUsers === 'function')
      ? Promise.resolve(C.getUsers())
      : Promise.resolve([]);

    return Promise.all([pCabang, pUsers]).then(function (hasil) {
      _cabangList = _normalisasiCabang(hasil[0]);
      _usersList = _normalisasiUser(hasil[1]);
      return { cabang: _cabangList, users: _usersList };
    });
  }

  /* ------------------------------------------------------------
     REFRESH: panggil Core.clearCache() lalu load ulang
     ------------------------------------------------------------ */
  function _refreshData() {
    var C = _core();
    if (typeof C.clearCache === 'function') {
      try { C.clearCache(); } catch (e) { console.warn(e); }
    }
    return _loadData();
  }

  /* ============================================================
     A. FUNGSI UTAMA
     ============================================================ */

  /* ------------------------------------------------------------
     initManajemen(user)
     Siapkan container #tab-manajemen, load data, render UI.
     ------------------------------------------------------------ */
  function initManajemen(user) {
    _user = user || (typeof _core().getUserSession === 'function' ? _core().getUserSession() : null);

    if (!_bolehManajemen(_user)) {
      // sembunyikan tab jika ada
      var tab = document.getElementById('tab-manajemen');
      if (tab) tab.innerHTML = '<div class="pesan-akses-ditolak" style="padding:16px;">' +
        'Akses ditolak. Tab Manajemen hanya untuk OWNER & ADMIN.</div>';
      return;
    }

    _container = document.getElementById('tab-manajemen');
    if (!_container) {
      console.warn('[Manajemen] container #tab-manajemen tidak ditemukan');
      return;
    }

    // loading lokal
    _container.innerHTML =
      '<div class="loading-manajemen" style="padding:24px;text-align:center;color:#666;">' +
      'Memuat data manajemen...</div>';

    _loadData().then(function (data) {
      renderManajemen(data, _user);
    }).catch(function (err) {
      console.error('[Manajemen] gagal load data:', err);
      _container.innerHTML =
        '<div class="pesan-error" style="padding:16px;color:#c62828;">' +
        'Gagal memuat data manajemen. ' + _esc(err && err.message ? err.message : '') +
        '</div>';
    });
  }

  /* ------------------------------------------------------------
     renderManajemen(data, user)
     Tampilkan 3 seksi: Kelola Cabang, Kelola User, Kelola Freelance.
     ------------------------------------------------------------ */
  function renderManajemen(data, user) {
    if (!_container) return;
    user = user || _user;

    var html = '';
    html += '<div class="manajemen-wrap" style="padding:16px;">';

    // Header
    html += '<div class="manajemen-header" style="display:flex;justify-content:space-between;' +
      'align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:8px;">' +
      '<h2 style="margin:0;font-size:20px;">Manajemen</h2>' +
      '<div class="manajemen-user-info" style="font-size:13px;color:#666;">' +
      'Login sebagai: <b>' + _esc(user && user.nama ? user.nama : '-') + '</b> ' +
      '(' + _esc(user && user.role ? user.role : '-') + ')' +
      '</div></div>';

    // Seksi 1: Kelola Cabang
    html += '<section id="manajemen-cabang" class="manajemen-section" ' +
      'style="background:#fff;border:1px solid #e0e0e0;border-radius:10px;' +
      'padding:16px;margin-bottom:16px;">' +
      '<div class="seksi-head" style="display:flex;justify-content:space-between;' +
      'align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">' +
      '<h3 style="margin:0;font-size:16px;">Kelola Cabang</h3>' +
      '<button type="button" id="btn-tambah-cabang" class="btn-primary" ' +
      'style="padding:8px 14px;border:none;background:#1a73e8;color:#fff;' +
      'border-radius:6px;cursor:pointer;">+ Tambah Cabang</button>' +
      '</div>' +
      '<div id="manajemen-cabang-list"></div>' +
      '</section>';

    // Seksi 2: Kelola User
    html += '<section id="manajemen-user" class="manajemen-section" ' +
      'style="background:#fff;border:1px solid #e0e0e0;border-radius:10px;' +
      'padding:16px;margin-bottom:16px;">' +
      '<div class="seksi-head" style="display:flex;justify-content:space-between;' +
      'align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">' +
      '<h3 style="margin:0;font-size:16px;">Kelola User</h3>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
      '<select id="filter-cabang-user" style="padding:8px;border:1px solid #ccc;' +
      'border-radius:6px;"><option value="">Semua Cabang</option></select>' +
      '<button type="button" id="btn-tambah-user" class="btn-primary" ' +
      'style="padding:8px 14px;border:none;background:#1a73e8;color:#fff;' +
      'border-radius:6px;cursor:pointer;">+ Tambah User</button>' +
      '</div></div>' +
      '<div id="manajemen-user-list"></div>' +
      '</section>';

    // Seksi 3: Kelola Freelance
    html += '<section id="manajemen-freelance" class="manajemen-section" ' +
      'style="background:#fff;border:1px solid #e0e0e0;border-radius:10px;' +
      'padding:16px;margin-bottom:16px;">' +
      '<div class="seksi-head" style="margin-bottom:12px;">' +
      '<h3 style="margin:0;font-size:16px;">Kelola Freelance</h3>' +
      '</div>' +
      '<div id="manajemen-freelance-container"></div>' +
      '</section>';

    html += '</div>';

    _container.innerHTML = html;

    // render isi masing-masing
    _renderCabangList();
    _renderUserList();
    _renderFreelance();
    _pasangEventUtama();
  }

  /* ------------------------------------------------------------
     Pasang event tombol utama setelah render
     ------------------------------------------------------------ */
  function _pasangEventUtama() {
    var btnCabang = document.getElementById('btn-tambah-cabang');
    if (btnCabang) btnCabang.addEventListener('click', function () { tambahCabang(); });

    var btnUser = document.getElementById('btn-tambah-user');
    if (btnUser) btnUser.addEventListener('click', function () { tambahUser(); });

    var filter = document.getElementById('filter-cabang-user');
    if (filter) {
      // isi opsi cabang
      var opts = '<option value="">Semua Cabang</option>';
      for (var i = 0; i < _cabangList.length; i++) {
        opts += '<option value="' + _esc(_cabangList[i].nama) + '">' +
          _esc(_cabangList[i].nama) + '</option>';
      }
      filter.innerHTML = opts;
      filter.addEventListener('change', function () { _renderUserList(); });
    }
  }

  /* ============================================================
     C. KELOLA CABANG
     ============================================================ */

  /* ------------------------------------------------------------
     _renderCabangList()
     Render tabel daftar cabang.
     ------------------------------------------------------------ */
  function _renderCabangList() {
    var el = document.getElementById('manajemen-cabang-list');
    if (!el) return;

    if (!_cabangList.length) {
      el.innerHTML = '<div style="padding:12px;color:#777;">Belum ada cabang.</div>';
      return;
    }

    var html = '<div style="overflow-x:auto;">' +
      '<table class="tabel-manajemen" style="width:100%;border-collapse:collapse;font-size:13px;">' +
      '<thead><tr>' +
      '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Nama Cabang</th>' +
      '<th style="text-align:right;padding:8px;border-bottom:1px solid #ddd;">Target Harian</th>' +
      '<th style="text-align:right;padding:8px;border-bottom:1px solid #ddd;">Bonus Kepala Toko</th>' +
      '<th style="text-align:right;padding:8px;border-bottom:1px solid #ddd;">Bonus Karyawan</th>' +
      '<th style="text-align:center;padding:8px;border-bottom:1px solid #ddd;">Aksi</th>' +
      '</tr></thead><tbody>';

    for (var i = 0; i < _cabangList.length; i++) {
      var c = _cabangList[i];
      html += '<tr>' +
        '<td style="padding:8px;border-bottom:1px solid #f0f0f0;">' + _esc(c.nama) + '</td>' +
        '<td style="padding:8px;border-bottom:1px solid #f0f0f0;text-align:right;">' + _rupiah(c.target_harian) + '</td>' +
        '<td style="padding:8px;border-bottom:1px solid #f0f0f0;text-align:right;">' + _rupiah(c.bonus_kepala_toko) + '</td>' +
        '<td style="padding:8px;border-bottom:1px solid #f0f0f0;text-align:right;">' + _rupiah(c.bonus_karyawan) + '</td>' +
        '<td style="padding:8px;border-bottom:1px solid #f0f0f0;text-align:center;white-space:nowrap;">' +
        '<button type="button" class="btn-edit-cabang" data-id="' + _esc(c.id) + '" ' +
        'style="padding:4px 10px;margin-right:4px;border:1px solid #1a73e8;background:#fff;' +
        'color:#1a73e8;border-radius:4px;cursor:pointer;">Edit</button>' +
        '<button type="button" class="btn-hapus-cabang" data-id="' + _esc(c.id) + '" ' +
        'style="padding:4px 10px;border:1px solid #c62828;background:#fff;color:#c62828;' +
        'border-radius:4px;cursor:pointer;">Hapus</button>' +
        '</td></tr>';
    }

    html += '</tbody></table></div>';
    el.innerHTML = html;

    // pasang event
    var btnsEdit = el.querySelectorAll('.btn-edit-cabang');
    for (var a = 0; a < btnsEdit.length; a++) {
      btnsEdit[a].addEventListener('click', function () {
        var id = this.getAttribute('data-id');
        var row = _cariCabang(id);
        editCabang(id, row);
      });
    }
    var btnsHapus = el.querySelectorAll('.btn-hapus-cabang');
    for (var b = 0; b < btnsHapus.length; b++) {
      btnsHapus[b].addEventListener('click', function () {
        var id = this.getAttribute('data-id');
        hapusCabang(id);
      });
    }
  }

  function _cariCabang(id) {
    for (var i = 0; i < _cabangList.length; i++) {
      if (String(_cabangList[i].id) === String(id)) return _cabangList[i];
    }
    return null;
  }

  function _cariUser(userId) {
    for (var i = 0; i < _usersList.length; i++) {
      if (String(_usersList[i].user_id).toLowerCase() === String(userId).toLowerCase()) {
        return _usersList[i];
      }
    }
    return null;
  }

  /* ------------------------------------------------------------
     Form cabang (dipakai untuk tambah & edit)
     ------------------------------------------------------------ */
  function _formCabangHtml(data) {
    data = data || {};
    return '' +
      '<div class="form-group" style="margin-bottom:12px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Nama Cabang *</label>' +
      '<input type="text" id="inp-cabang-nama" value="' + _esc(data.nama || '') + '" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;" ' +
      'placeholder="Contoh: Cabang Bandung">' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:12px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Target Harian</label>' +
      '<input type="number" id="inp-cabang-target" value="' + _esc(data.target_harian || 0) + '" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;" ' +
      'min="0">' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:12px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Bonus Kepala Toko</label>' +
      '<input type="number" id="inp-cabang-bonus-kt" value="' + _esc(data.bonus_kepala_toko != null ? data.bonus_kepala_toko : 10000) + '" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;" ' +
      'min="0">' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:12px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Bonus Karyawan</label>' +
      '<input type="number" id="inp-cabang-bonus-kary" value="' + _esc(data.bonus_karyawan != null ? data.bonus_karyawan : 5000) + '" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;" ' +
      'min="0">' +
      '</div>';
  }

  /* ------------------------------------------------------------
     tambahCabang()
     Form tambah cabang baru.
     ------------------------------------------------------------ */
  function tambahCabang() {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }

    _buatModal('Tambah Cabang', _formCabangHtml({}), function (card) {
      var nama = card.querySelector('#inp-cabang-nama').value.trim();
      var target = Number(card.querySelector('#inp-cabang-target').value || 0);
      var bonusKT = Number(card.querySelector('#inp-cabang-bonus-kt').value || 10000);
      var bonusKary = Number(card.querySelector('#inp-cabang-bonus-kary').value || 5000);

      if (!nama) { _toast('Nama cabang wajib diisi.', 'error'); return false; }

      // cek unik
      for (var i = 0; i < _cabangList.length; i++) {
        if (String(_cabangList[i].nama).toLowerCase() === nama.toLowerCase()) {
          _toast('Nama cabang sudah ada.', 'error');
          return false;
        }
      }

      var C = _core();
      var payload = {
        nama: nama,
        target_harian: target,
        bonus_kepala_toko: bonusKT,
        bonus_karyawan: bonusKary
      };

      if (typeof C.apiInsert === 'function') {
        Promise.resolve(C.apiInsert('cabang', payload)).then(function () {
          _catatLog('TAMBAH_CABANG: ' + nama + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'HIJAU');
          _toast('Cabang berhasil ditambahkan.', 'success');
          _refreshData().then(function () {
            _renderCabangList();
            _pasangEventUtama();
          });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal menambah cabang: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiInsert tidak tersedia.', 'error');
        return false;
      }
    });
  }

  /* ------------------------------------------------------------
     editCabang(id, row)
     Form edit cabang.
     ------------------------------------------------------------ */
  function editCabang(id, row) {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }
    row = row || _cariCabang(id);
    if (!row) { _toast('Data cabang tidak ditemukan.', 'error'); return; }

    _buatModal('Edit Cabang', _formCabangHtml(row), function (card) {
      var nama = card.querySelector('#inp-cabang-nama').value.trim();
      var target = Number(card.querySelector('#inp-cabang-target').value || 0);
      var bonusKT = Number(card.querySelector('#inp-cabang-bonus-kt').value || 10000);
      var bonusKary = Number(card.querySelector('#inp-cabang-bonus-kary').value || 5000);

      if (!nama) { _toast('Nama cabang wajib diisi.', 'error'); return false; }

      // cek unik kecuali diri sendiri
      for (var i = 0; i < _cabangList.length; i++) {
        if (String(_cabangList[i].id) === String(id)) continue;
        if (String(_cabangList[i].nama).toLowerCase() === nama.toLowerCase()) {
          _toast('Nama cabang sudah dipakai cabang lain.', 'error');
          return false;
        }
      }

      var C = _core();
      var payload = {
        id: id,
        nama: nama,
        target_harian: target,
        bonus_kepala_toko: bonusKT,
        bonus_karyawan: bonusKary
      };

      if (typeof C.apiUpdate === 'function') {
        Promise.resolve(C.apiUpdate('cabang', payload)).then(function () {
          _catatLog('EDIT_CABANG: ' + nama + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'KUNING');
          _toast('Cabang berhasil diupdate.', 'success');
          _refreshData().then(function () {
            _renderCabangList();
            _renderUserList();
            _pasangEventUtama();
          });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal update cabang: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiUpdate tidak tersedia.', 'error');
        return false;
      }
    });
  }

  /* ------------------------------------------------------------
     hapusCabang(id)
     Konfirmasi, cegah jika masih ada user terkait.
     ------------------------------------------------------------ */
  function hapusCabang(id) {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }
    var row = _cariCabang(id);
    if (!row) { _toast('Data cabang tidak ditemukan.', 'error'); return; }

    // cek user terkait
    var userTerkait = [];
    for (var i = 0; i < _usersList.length; i++) {
      var u = _usersList[i];
      if (String(u.cabang || '').toLowerCase() === String(row.nama || '').toLowerCase()) {
        userTerkait.push(u.nama || u.user_id);
      }
    }
    if (userTerkait.length > 0) {
      _toast('Tidak bisa hapus cabang. Masih ada ' + userTerkait.length +
        ' user terkait (' + userTerkait.slice(0, 3).join(', ') + (userTerkait.length > 3 ? ', ...' : '') +
        '). Pindahkan user ke cabang lain dulu.', 'error');
      return;
    }

    _confirm('Hapus cabang "' + row.nama + '"?', function () {
      var C = _core();
      if (typeof C.apiDelete === 'function') {
        Promise.resolve(C.apiDelete('cabang', id)).then(function () {
          _catatLog('HAPUS_CABANG: ' + row.nama + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'MERAH');
          _toast('Cabang berhasil dihapus.', 'success');
          _refreshData().then(function () {
            _renderCabangList();
            _renderUserList();
            _pasangEventUtama();
          });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal hapus cabang: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiDelete tidak tersedia.', 'error');
      }
    });
  }

  /* ============================================================
     D. KELOLA USER
     ============================================================ */

  /* ------------------------------------------------------------
     _renderUserList()
     Kelompokkan user per cabang; Owner/Admin di atas.
     ------------------------------------------------------------ */
  function _renderUserList() {
    var el = document.getElementById('manajemen-user-list');
    if (!el) return;

    var filterCabang = '';
    var filterEl = document.getElementById('filter-cabang-user');
    if (filterEl) filterCabang = filterEl.value;

    // Kelompokkan
    var ownerAdmin = [];
    var perCabang = {};

    for (var i = 0; i < _usersList.length; i++) {
      var u = _usersList[i];
      var role = String(u.role || '').toUpperCase();
      if (role === 'OWNER' || role === 'ADMIN') {
        ownerAdmin.push(u);
      } else {
        var cab = u.cabang || '(Tanpa Cabang)';
        if (!perCabang[cab]) perCabang[cab] = [];
        perCabang[cab].push(u);
      }
    }

    var html = '';

    function barisUser(u) {
      var aksi = '';
      aksi += '<button type="button" class="btn-edit-user" data-uid="' + _esc(u.user_id) + '" ' +
        'style="padding:4px 8px;margin:2px;border:1px solid #1a73e8;background:#fff;color:#1a73e8;' +
        'border-radius:4px;cursor:pointer;font-size:12px;">Edit</button>';
      aksi += '<button type="button" class="btn-reset-pass" data-uid="' + _esc(u.user_id) + '" ' +
        'style="padding:4px 8px;margin:2px;border:1px solid #f9a825;background:#fff;color:#f9a825;' +
        'border-radius:4px;cursor:pointer;font-size:12px;">Reset Password</button>';
      aksi += '<button type="button" class="btn-hapus-user" data-uid="' + _esc(u.user_id) + '" ' +
        'style="padding:4px 8px;margin:2px;border:1px solid #c62828;background:#fff;color:#c62828;' +
        'border-radius:4px;cursor:pointer;font-size:12px;">Hapus</button>';

      // Naik/turun jabatan hanya untuk KT/Karyawan
      var roleUp = String(u.role || '').toUpperCase();
      if (roleUp === 'KEPALA_TOKO') {
        aksi += '<button type="button" class="btn-turun-jabatan" data-uid="' + _esc(u.user_id) + '" ' +
          'style="padding:4px 8px;margin:2px;border:1px solid #6a1b9a;background:#fff;color:#6a1b9a;' +
          'border-radius:4px;cursor:pointer;font-size:12px;">Turun ke Karyawan</button>';
      } else if (roleUp === 'KARYAWAN') {
        aksi += '<button type="button" class="btn-naik-jabatan" data-uid="' + _esc(u.user_id) + '" ' +
          'style="padding:4px 8px;margin:2px;border:1px solid #2e7d32;background:#fff;color:#2e7d32;' +
          'border-radius:4px;cursor:pointer;font-size:12px;">Naik ke Kepala Toko</button>';
      }

      return '<tr>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;">' + _esc(u.nama) + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;">' + _esc(u.user_id) + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;">' + _esc(u.role) + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;">' + _esc(u.cabang || '-') + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;">' + _esc(u.jabatan || '-') + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;">' + (u.aktif ? 'Ya' : 'Tidak') + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #f0f0f0;white-space:nowrap;">' + aksi + '</td>' +
        '</tr>';
    }

    function tabelUsers(arr) {
      if (!arr.length) return '<div style="padding:10px;color:#777;font-size:13px;">Tidak ada user.</div>';
      var t = '<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:13px;">' +
        '<thead><tr>' +
        '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Nama</th>' +
        '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">User ID</th>' +
        '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Role</th>' +
        '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Cabang</th>' +
        '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Jabatan</th>' +
        '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Aktif</th>' +
        '<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd;">Aksi</th>' +
        '</tr></thead><tbody>';
      for (var j = 0; j < arr.length; j++) t += barisUser(arr[j]);
      t += '</tbody></table></div>';
      return t;
    }

    // Owner/Admin di atas
    if (!filterCabang) {
      html += '<div style="margin-bottom:14px;">' +
        '<h4 style="margin:0 0 6px;font-size:14px;color:#444;">Owner & Admin</h4>' +
        tabelUsers(ownerAdmin) + '</div>';
    }

    // Per cabang
    var cabangKeys = Object.keys(perCabang).sort();
    if (filterCabang) {
      if (perCabang[filterCabang]) {
        html += '<div style="margin-bottom:14px;">' +
          '<h4 style="margin:0 0 6px;font-size:14px;color:#444;">Cabang: ' + _esc(filterCabang) + '</h4>' +
          tabelUsers(perCabang[filterCabang]) + '</div>';
      } else {
        html += '<div style="padding:10px;color:#777;">Tidak ada user di cabang ini.</div>';
      }
    } else {
      for (var k = 0; k < cabangKeys.length; k++) {
        html += '<div style="margin-bottom:14px;">' +
          '<h4 style="margin:0 0 6px;font-size:14px;color:#444;">Cabang: ' + _esc(cabangKeys[k]) + '</h4>' +
          tabelUsers(perCabang[cabangKeys[k]]) + '</div>';
      }
    }

    el.innerHTML = html;

    // pasang event
    _pasangEventUser(el);
  }

  function _pasangEventUser(el) {
    var btns;

    btns = el.querySelectorAll('.btn-edit-user');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        var uid = this.getAttribute('data-uid');
        var u = _cariUser(uid);
        editUser(uid, u);
      });
    }

    btns = el.querySelectorAll('.btn-reset-pass');
    for (var j = 0; j < btns.length; j++) {
      btns[j].addEventListener('click', function () {
        resetPasswordUser(this.getAttribute('data-uid'));
      });
    }

    btns = el.querySelectorAll('.btn-hapus-user');
    for (var k = 0; k < btns.length; k++) {
      btns[k].addEventListener('click', function () {
        hapusUser(this.getAttribute('data-uid'));
      });
    }

    btns = el.querySelectorAll('.btn-turun-jabatan');
    for (var a = 0; a < btns.length; a++) {
      btns[a].addEventListener('click', function () {
        ubahJabatan(this.getAttribute('data-uid'), 'KARYAWAN');
      });
    }

    btns = el.querySelectorAll('.btn-naik-jabatan');
    for (var b = 0; b < btns.length; b++) {
      btns[b].addEventListener('click', function () {
        ubahJabatan(this.getAttribute('data-uid'), 'KEPALA_TOKO');
      });
    }
  }

  /* ------------------------------------------------------------
     Form user (tambah / edit)
     ------------------------------------------------------------ */
  function _formUserHtml(data, mode) {
    data = data || {};
    var isEdit = mode === 'edit';
    var role = String(data.role || 'KARYAWAN').toUpperCase();

    // opsi cabang
    var opsiCabang = '<option value="">-- Pilih Cabang --</option>';
    for (var i = 0; i < _cabangList.length; i++) {
      var c = _cabangList[i];
      var sel = (String(data.cabang || '').toLowerCase() === String(c.nama).toLowerCase()) ? ' selected' : '';
      opsiCabang += '<option value="' + _esc(c.nama) + '"' + sel + '>' + _esc(c.nama) + '</option>';
    }

    // opsi role
    var roleOpts = ['OWNER', 'ADMIN', 'KEPALA_TOKO', 'KARYAWAN'];
    var opsiRole = '';
    for (var r = 0; r < roleOpts.length; r++) {
      var rv = roleOpts[r];
      var s = (rv === role) ? ' selected' : '';
      opsiRole += '<option value="' + rv + '"' + s + '>' + rv + '</option>';
    }

    // opsi jabatan
    var jabOpts = ['KEPALA_TOKO', 'KARYAWAN'];
    var opsiJab = '<option value="">-- Pilih Jabatan --</option>';
    for (var j = 0; j < jabOpts.length; j++) {
      var jv = jabOpts[j];
      var sj = (String(data.jabatan || '').toUpperCase() === jv) ? ' selected' : '';
      opsiJab += '<option value="' + jv + '"' + sj + '>' + jv + '</option>';
    }

    var html = '' +
      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Nama *</label>' +
      '<input type="text" id="inp-user-nama" value="' + _esc(data.nama || '') + '" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">User ID * (huruf/angka/underscore, min 3)</label>' +
      '<input type="text" id="inp-user-id" value="' + _esc(data.user_id || '') + '" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Password ' + (isEdit ? '(kosongkan jika tidak diubah)' : '*') + '</label>' +
      '<input type="password" id="inp-user-pass" value="" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Role *</label>' +
      '<select id="inp-user-role" style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">' +
      opsiRole + '</select>' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Cabang (wajib untuk KT/Karyawan)</label>' +
      '<select id="inp-user-cabang" style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">' +
      opsiCabang + '</select>' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Jabatan (KT/Karyawan)</label>' +
      '<select id="inp-user-jabatan" style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">' +
      opsiJab + '</select>' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:13px;">' +
      '<input type="checkbox" id="inp-user-aktif" ' + (data.aktif !== false ? 'checked' : '') + '> Aktif</label>' +
      '</div>';

    return html;
  }

  /* ------------------------------------------------------------
     Pasang toggle sandi setelah modal user dirender
     ------------------------------------------------------------ */
  function _pasangToggleSandiModal(card) {
    var inp = card.querySelector('#inp-user-pass');
    if (inp) _pasangToggleSandi(inp);
  }

  /* ------------------------------------------------------------
     tambahUser()
     ------------------------------------------------------------ */
  function tambahUser() {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }

    _buatModal('Tambah User', _formUserHtml({}, 'tambah'), function (card) {
      var nama = card.querySelector('#inp-user-nama').value.trim();
      var userId = card.querySelector('#inp-user-id').value.trim();
      var pass = card.querySelector('#inp-user-pass').value;
      var role = card.querySelector('#inp-user-role').value;
      var cabang = card.querySelector('#inp-user-cabang').value;
      var jabatan = card.querySelector('#inp-user-jabatan').value;
      var aktif = card.querySelector('#inp-user-aktif').checked;

      if (!nama) { _toast('Nama wajib diisi.', 'error'); return false; }
      if (!userId) { _toast('User ID wajib diisi.', 'error'); return false; }
      if (!_validasiUserId(userId)) { _toast('User ID hanya huruf, angka, underscore; min 3 karakter.', 'error'); return false; }
      if (!_idUnik(userId)) { _toast('User ID sudah digunakan.', 'error'); return false; }
      if (!pass) { _toast('Password wajib diisi.', 'error'); return false; }

      // role selain owner/admin wajib cabang
      var roleUp = String(role).toUpperCase();
      if ((roleUp === 'KEPALA_TOKO' || roleUp === 'KARYAWAN') && !cabang) {
        _toast('Cabang wajib diisi untuk Kepala Toko / Karyawan.', 'error');
        return false;
      }
      // non-owner tidak boleh buat owner
      if (roleUp === 'OWNER' && !_isOwner(_user)) {
        _toast('Hanya OWNER yang bisa membuat user OWNER.', 'error');
        return false;
      }
      // admin tidak boleh buat owner/admin? aturan: admin bisa kelola karyawan & KT, tidak bisa owner/sesama admin
      if (roleUp === 'ADMIN' && !_isOwner(_user)) {
        _toast('Hanya OWNER yang bisa membuat user ADMIN.', 'error');
        return false;
      }

      var payload = {
        nama: nama,
        user_id: userId,
        password: pass,
        role: roleUp,
        cabang: (roleUp === 'OWNER' || roleUp === 'ADMIN') ? '' : cabang,
        jabatan: (roleUp === 'KEPALA_TOKO' || roleUp === 'KARYAWAN') ? (jabatan || roleUp) : '',
        aktif: !!aktif
      };

      var C = _core();
      if (typeof C.apiInsert === 'function') {
        Promise.resolve(C.apiInsert('users', payload)).then(function () {
          _catatLog('TAMBAH_USER: ' + userId + ' (' + roleUp + ') oleh ' + (_user && _user.nama ? _user.nama : '-'), 'HIJAU');
          _toast('User berhasil ditambahkan.', 'success');
          _refreshData().then(function () {
            _renderUserList();
            _pasangEventUtama();
          });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal menambah user: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiInsert tidak tersedia.', 'error');
        return false;
      }

      // pasang toggle sandi setelah modal muncul (card tersedia)
      // Catatan: karena onSimpan dipanggil setelah modal siap, kita pasang di luar
      return true;
    }, {
      onTutup: function () {}
    });

    // setelah _buatModal, pasang toggle sandi
    var modal = document.getElementById('manajemen-modal');
    if (modal) _pasangToggleSandiModal(modal);
  }

  /* ------------------------------------------------------------
     editUser(id, row)
     Aturan edit ID:
     - OWNER bisa edit semua.
     - ADMIN tidak bisa edit ID Owner/sesama Admin.
     - ID baru harus unik & valid.
     - Jika ID berubah, catat log UBAH_ID dan hapus session user tsb.
     ------------------------------------------------------------ */
  function editUser(id, row) {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }
    row = row || _cariUser(id);
    if (!row) { _toast('Data user tidak ditemukan.', 'error'); return; }

    // cek hak edit user target
    var targetRole = String(row.role || '').toUpperCase();
    if (!_isOwner(_user)) {
      if (targetRole === 'OWNER') { _toast('ADMIN tidak bisa mengedit user OWNER.', 'error'); return; }
      if (targetRole === 'ADMIN') { _toast('ADMIN tidak bisa mengedit sesama ADMIN.', 'error'); return; }
    }

    _buatModal('Edit User: ' + row.nama, _formUserHtml(row, 'edit'), function (card) {
      var namaBaru = card.querySelector('#inp-user-nama').value.trim();
      var idBaru = card.querySelector('#inp-user-id').value.trim();
      var passBaru = card.querySelector('#inp-user-pass').value;
      var roleBaru = card.querySelector('#inp-user-role').value;
      var cabangBaru = card.querySelector('#inp-user-cabang').value;
      var jabatanBaru = card.querySelector('#inp-user-jabatan').value;
      var aktifBaru = card.querySelector('#inp-user-aktif').checked;

      if (!namaBaru) { _toast('Nama wajib diisi.', 'error'); return false; }
      if (!idBaru) { _toast('User ID wajib diisi.', 'error'); return false; }
      if (!_validasiUserId(idBaru)) { _toast('User ID hanya huruf, angka, underscore; min 3 karakter.', 'error'); return false; }

      // cek ID unik kecuali diri sendiri (berdasarkan user_id lama)
      if (!_idUnik(idBaru, row.user_id)) { _toast('User ID sudah digunakan user lain.', 'error'); return false; }

      // cek hak ubah ID
      var idBerubah = String(idBaru).toLowerCase() !== String(row.user_id || '').toLowerCase();
      if (idBerubah) {
        if (!_isOwner(_user)) {
          if (targetRole === 'OWNER' || targetRole === 'ADMIN') {
            _toast('ADMIN tidak bisa mengubah ID Owner/sesama Admin.', 'error');
            return false;
          }
        }
      }

      // role & cabang
      var roleUp = String(roleBaru).toUpperCase();
      if ((roleUp === 'KEPALA_TOKO' || roleUp === 'KARYAWAN') && !cabangBaru) {
        _toast('Cabang wajib diisi untuk Kepala Toko / Karyawan.', 'error');
        return false;
      }
      if (roleUp === 'OWNER' && !_isOwner(_user)) {
        _toast('Hanya OWNER yang bisa mengatur role OWNER.', 'error');
        return false;
      }
      if (roleUp === 'ADMIN' && !_isOwner(_user) && targetRole !== 'ADMIN') {
        _toast('Hanya OWNER yang bisa menaikkan ke ADMIN.', 'error');
        return false;
      }

      // password: jika diisi update, jika kosong tetap
      var payload = {
        id: row.id,
        user_id_lama: row.user_id,
        nama: namaBaru,
        user_id: idBaru,
        role: roleUp,
        cabang: (roleUp === 'OWNER' || roleUp === 'ADMIN') ? '' : cabangBaru,
        jabatan: (roleUp === 'KEPALA_TOKO' || roleUp === 'KARYAWAN') ? (jabatanBaru || roleUp) : '',
        aktif: !!aktifBaru
      };
      if (passBaru) payload.password = passBaru;

      var C = _core();
      if (typeof C.apiUpdate === 'function') {
        Promise.resolve(C.apiUpdate('users', payload)).then(function () {
          // log edit umum
          if (idBerubah) {
            _catatLog('UBAH_ID: ' + row.user_id + ' -> ' + idBaru + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'KUNING');
            // hapus session user tsb jika sedang login
            try {
              var session = null;
              if (typeof C.getUserSession === 'function') session = C.getUserSession();
              if (session && String(session.user_id || session.username || '').toLowerCase() === String(row.user_id).toLowerCase()) {
                if (typeof C.hapusSession === 'function') C.hapusSession();
                else if (typeof C.logout === 'function') C.logout();
                else {
                  localStorage.removeItem('steam_mp_session');
                  localStorage.removeItem('user_session');
                  localStorage.removeItem('session');
                }
                _toast('ID Anda berubah. Silakan login ulang.', 'info');
                setTimeout(function () { location.reload(); }, 1500);
              }
            } catch (e) { console.warn(e); }
          }
          _catatLog('EDIT_USER: ' + idBaru + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'KUNING');
          _toast('User berhasil diupdate.', 'success');
          _refreshData().then(function () {
            _renderUserList();
            _pasangEventUtama();
          });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal update user: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiUpdate tidak tersedia.', 'error');
        return false;
      }
    });

    var modal = document.getElementById('manajemen-modal');
    if (modal) _pasangToggleSandiModal(modal);
  }

  /* ------------------------------------------------------------
     resetPasswordUser(id)
     Admin/Owner set password baru. Tidak boleh reset password Owner oleh Admin.
     ------------------------------------------------------------ */
  function resetPasswordUser(id) {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }
    var row = _cariUser(id);
    if (!row) { _toast('Data user tidak ditemukan.', 'error'); return; }

    var targetRole = String(row.role || '').toUpperCase();
    if (targetRole === 'OWNER' && !_isOwner(_user)) {
      _toast('ADMIN tidak bisa reset password OWNER.', 'error');
      return;
    }
    if (targetRole === 'ADMIN' && !_isOwner(_user)) {
      _toast('ADMIN tidak bisa reset password sesama ADMIN.', 'error');
      return;
    }

    var isi = '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="display:block;font-size:13px;margin-bottom:4px;">Password Baru untuk ' +
      _esc(row.nama) + ' (' + _esc(row.user_id) + ') *</label>' +
      '<input type="password" id="inp-reset-pass" value="" ' +
      'style="width:100%;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">' +
      '</div>';

    _buatModal('Reset Password', isi, function (card) {
      var pass = card.querySelector('#inp-reset-pass').value;
      if (!pass) { _toast('Password baru wajib diisi.', 'error'); return false; }

      var C = _core();
      var payload = { id: row.id, user_id: row.user_id, password: pass };
      if (typeof C.apiUpdate === 'function') {
        Promise.resolve(C.apiUpdate('users', payload)).then(function () {
          _catatLog('RESET_PASSWORD: ' + row.user_id + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'KUNING');
          _toast('Password berhasil direset.', 'success');
          _refreshData().then(function () { _renderUserList(); });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal reset password: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiUpdate tidak tersedia.', 'error');
        return false;
      }
    });

    var modal = document.getElementById('manajemen-modal');
    if (modal) _pasangToggleSandiModal(modal);
  }

  /* ------------------------------------------------------------
     ubahJabatan(id, jabatan)
     Naik/turun jabatan antara KEPALA_TOKO dan KARYAWAN.
     (Naik jadi ADMIN hanya oleh Owner, bisa lewat editUser.)
     ------------------------------------------------------------ */
  function ubahJabatan(id, jabatan) {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }
    var row = _cariUser(id);
    if (!row) { _toast('Data user tidak ditemukan.', 'error'); return; }

    var jabBaru = String(jabatan || '').toUpperCase();
    if (jabBaru !== 'KEPALA_TOKO' && jabBaru !== 'KARYAWAN') {
      _toast('Jabatan tidak valid.', 'error');
      return;
    }

    var targetRole = String(row.role || '').toUpperCase();
    if (targetRole === 'OWNER' || targetRole === 'ADMIN') {
      _toast('Tidak bisa mengubah jabatan Owner/Admin lewat tombol ini.', 'error');
      return;
    }

    _confirm('Ubah jabatan ' + row.nama + ' menjadi ' + jabBaru + '?', function () {
      var C = _core();
      var payload = {
        id: row.id,
        user_id: row.user_id,
        role: jabBaru,
        jabatan: jabBaru
      };
      if (typeof C.apiUpdate === 'function') {
        Promise.resolve(C.apiUpdate('users', payload)).then(function () {
          _catatLog('UBAH_JABATAN: ' + row.user_id + ' -> ' + jabBaru + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'KUNING');
          _toast('Jabatan berhasil diubah.', 'success');
          _refreshData().then(function () {
            _renderUserList();
            _pasangEventUtama();
          });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal ubah jabatan: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiUpdate tidak tersedia.', 'error');
      }
    });
  }

  /* ------------------------------------------------------------
     hapusUser(id)
     Soft delete (set aktif=false) default.
     ------------------------------------------------------------ */
  function hapusUser(id) {
    if (!_bolehManajemen(_user)) { _toast('Akses ditolak.', 'error'); return; }
    var row = _cariUser(id);
    if (!row) { _toast('Data user tidak ditemukan.', 'error'); return; }

    var targetRole = String(row.role || '').toUpperCase();
    if (targetRole === 'OWNER') { _toast('User OWNER tidak bisa dihapus.', 'error'); return; }
    if (targetRole === 'ADMIN' && !_isOwner(_user)) {
      _toast('ADMIN tidak bisa menghapus sesama ADMIN.', 'error');
      return;
    }

    // cegah hapus diri sendiri
    var sesi = (typeof _core().getUserSession === 'function') ? _core().getUserSession() : _user;
    if (sesi && String(sesi.user_id || '').toLowerCase() === String(row.user_id).toLowerCase()) {
      _toast('Tidak bisa menghapus akun sendiri.', 'error');
      return;
    }

    _confirm('Hapus user "' + row.nama + '" (' + row.user_id + ')? ' +
      'User akan dinonaktifkan (soft delete).', function () {
      var C = _core();
      if (typeof C.apiUpdate === 'function') {
        Promise.resolve(C.apiUpdate('users', { id: row.id, user_id: row.user_id, aktif: false })).then(function () {
          _catatLog('HAPUS_USER: ' + row.user_id + ' oleh ' + (_user && _user.nama ? _user.nama : '-'), 'MERAH');
          _toast('User berhasil dihapus (dinonaktifkan).', 'success');
          _refreshData().then(function () {
            _renderUserList();
            _pasangEventUtama();
          });
        }).catch(function (err) {
          console.error(err);
          _toast('Gagal hapus user: ' + (err && err.message ? err.message : ''), 'error');
        });
      } else {
        _toast('Core.apiUpdate tidak tersedia.', 'error');
      }
    });
  }

  /* ============================================================
     E. KELOLA FREELANCE
     ============================================================ */

  /* ------------------------------------------------------------
     _renderFreelance()
     Delegasi ke Freelance.initMasterFreelance jika tersedia.
     ------------------------------------------------------------ */
  function _renderFreelance() {
    var el = document.getElementById('manajemen-freelance-container');
    if (!el) return;

    var F = global.Freelance || {};
    if (typeof F.initMasterFreelance === 'function') {
      try {
        F.initMasterFreelance(el);
      } catch (e) {
        console.error('[Manajemen] gagal init freelance:', e);
        el.innerHTML = '<div style="padding:10px;color:#c62828;">Gagal memuat fitur freelance.</div>';
      }
    } else {
      el.innerHTML = '<div style="padding:10px;color:#777;font-size:13px;">' +
        'Fitur freelance belum tersedia.</div>';
    }
  }

  /* ============================================================
     EXPORT GLOBAL
     ============================================================ */
  var Manajemen = {
    initManajemen: initManajemen,
    renderManajemen: renderManajemen,
    tambahCabang: tambahCabang,
    editCabang: editCabang,
    hapusCabang: hapusCabang,
    tambahUser: tambahUser,
    editUser: editUser,
    hapusUser: hapusUser,
    resetPasswordUser: resetPasswordUser,
    ubahJabatan: ubahJabatan
  };

  global.Manajemen = Manajemen;

})(window);
