/* =========================================================================
 * js/input.js — Modul Input Harian "Steam MP 7000"
 * Khusus Kepala Toko (Admin/Owner bisa akses saat override jika diizinkan).
 * Bergantung pada: js/config.js, js/core.js, js/auth.js
 * ========================================================================= */

(function () {
  'use strict';

  /* ---------- State modul ---------- */
  var _user = null;              // user yang sedang login
  var _cabangList = [];          // cache master cabang
  var _usersList = [];           // cache master users
  var _freelanceList = [];       // cache master freelance (dari users / sheet)
  var _laporanHariIni = [];      // cache laporan_harian tanggal hari ini
  var _mutasiAktif = [];         // cache mutasi aktif hari ini
  var _sedangProses = false;     // flag anti double submit
  var _modalEl = null;           // referensi elemen modal
  var _formState = null;         // state form yang sedang diisi

  /* ---------- Konstanta bisnis ---------- */
  var WIFI_PER_ORANG = 1000;
  var BONUS_KT = 10000;
  var BONUS_KARYAWAN = 5000;
  var MOBIL_OWNER = 12000;
  var MOBIL_PEKERJA = 8000;
  var KASBON_MAKS = 20000;
  var MOTOR_TARIF = 3000;

  /* =======================================================================
   * UTILITAS INTERNAL
   * ===================================================================== */

  /** Ambil tanggal hari ini format ISO (YYYY-MM-DD) via Core. */
  function _hariIniISO() {
    if (window.Core && typeof Core.tanggalLokalISO === 'function') {
      return Core.tanggalLokalISO();
    }
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  /** Format rupiah aman (fallback jika Core belum siap). */
  function _rp(n) {
    if (window.Core && typeof Core.formatRupiah === 'function') {
      return Core.formatRupiah(n);
    }
    return 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  }

  /** Parse angka ribuan aman (20.000 -> 20000). */
  function _angka(v) {
    if (window.Core && typeof Core.parseAngkaRibuan === 'function') {
      return Core.parseAngkaRibuan(v);
    }
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[^\d-]/g, '');
    return s ? parseInt(s, 10) : 0;
  }

  /** Toast aman. */
  function _toast(msg, tipe) {
    if (window.Core && typeof Core.showToast === 'function') {
      Core.showToast(msg, tipe || 'info');
    } else {
      // fallback sederhana
      console.log('[TOAST]', tipe || 'info', msg);
    }
  }

  /** Konfirmasi aman (mengembalikan Promise boolean). */
  function _confirm(msg) {
    if (window.Core && typeof Core.showConfirm === 'function') {
      var r = Core.showConfirm(msg);
      if (r && typeof r.then === 'function') return r;
      return Promise.resolve(!!r);
    }
    return Promise.resolve(window.confirm(msg));
  }

  /** Escape HTML untuk mencegah injeksi pada render string. */
  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Cari cabang by id dari cache. */
  function _cabangById(id) {
    for (var i = 0; i < _cabangList.length; i++) {
      if (String(_cabangList[i].id) === String(id)) return _cabangList[i];
    }
    return null;
  }

  /** Cari user by id dari cache. */
  function _userById(id) {
    for (var i = 0; i < _usersList.length; i++) {
      if (String(_usersList[i].id) === String(id)) return _usersList[i];
    }
    return null;
  }

  /** Ambil cabang_id milik user login. */
  function _cabangLoginId() {
    return _user ? _user.cabang_id : null;
  }

  /** Apakah user adalah Kepala Toko? */
  function _isKT() {
    if (!_user) return false;
    var role = String(_user.role || '').toLowerCase();
    return role === 'kepala_toko' || role === 'kt' || role === 'kepalatoko';
  }

  /** Apakah user boleh mengakses input (KT atau override admin/owner). */
  function _bolehInput() {
    if (!_user) return false;
    if (_isKT()) return true;
    var role = String(_user.role || '').toLowerCase();
    // Admin/Owner hanya boleh jika diizinkan override (flag di user)
    if (role === 'admin' || role === 'owner') {
      return !!(_user.allow_override_input || _user.override_input);
    }
    return false;
  }

  /** Ambil target harian cabang (dari master cabang). */
  function _targetHarianCabang(cabangId) {
    var c = _cabangById(cabangId);
    if (!c) return 0;
    return _angka(c.target_harian || c.target || 0);
  }

  /** Apakah ada mutasi aktif untuk cabang ini pada tanggal tertentu? */
  function _mutasiAktifUntuk(cabangId, tanggal) {
    var hasil = [];
    for (var i = 0; i < _mutasiAktif.length; i++) {
      var m = _mutasiAktif[i];
      var tgl = (m.tanggal || '').slice(0, 10);
      if (tgl !== tanggal) continue;
      var asal = String(m.cabang_asal || m.asal || '');
      var tujuan = String(m.cabang_tujuan || m.tujuan || '');
      if (asal === String(cabangId) || tujuan === String(cabangId)) {
        hasil.push(m);
      }
    }
    return hasil;
  }

  /* =======================================================================
   * A. FUNGSI UTAMA
   * ===================================================================== */

  /**
   * initInput(user) — siapkan container #tab-input, load data cabang + users
   * + laporan_harian tanggal hari ini + mutasi aktif + master freelance.
   */
  function initInput(user) {
    _user = user || (window.Auth && Auth.getUser ? Auth.getUser() : null);
    var container = document.getElementById('tab-input');
    if (!container) {
      console.warn('[input.js] #tab-input tidak ditemukan');
      return;
    }

    if (!_bolehInput()) {
      container.innerHTML =
        '<div class="input-denied">' +
        '<h3>Akses Ditolak</h3>' +
        '<p>Fitur Input Harian hanya untuk Kepala Toko. ' +
        'Admin/Owner hanya bisa mengakses jika override diizinkan.</p>' +
        '</div>';
      return;
    }

    // Render skeleton + loading
    container.innerHTML =
      '<div class="input-wrapper">' +
      '  <div class="input-header">' +
      '    <h2>Input Harian</h2>' +
      '    <div class="input-tanggal">Tanggal: <strong id="input-tgl-hari-ini">' +
      _esc(_hariIniISO()) + '</strong></div>' +
      '  </div>' +
      '  <div id="input-body">' +
      '    <div class="input-loading">Memuat data...</div>' +
      '  </div>' +
      '</div>';

    // Muat semua data paralel
    _muatSemuaData().then(function () {
      renderInput();
    }).catch(function (err) {
      console.error('[input.js] gagal memuat data', err);
      var body = document.getElementById('input-body');
      if (body) {
        body.innerHTML =
          '<div class="input-error">Gagal memuat data: ' +
          _esc(err && err.message ? err.message : String(err)) + '</div>';
      }
    });
  }

  /**
   * _muatSemuaData — load cabang, users, freelance, laporan hari ini,
   * mutasi aktif secara paralel.
   */
  function _muatSemuaData() {
    var hariIni = _hariIniISO();
    var cabangId = _cabangLoginId();

    var pCabang = (_cabangList.length ? Promise.resolve(_cabangList)
      : Core.getCabang()).then(function (data) {
        _cabangList = Array.isArray(data) ? data : (data && data.data) || [];
        return _cabangList;
      });

    var pUsers = (_usersList.length ? Promise.resolve(_usersList)
      : Core.getUsers()).then(function (data) {
        _usersList = Array.isArray(data) ? data : (data && data.data) || [];
        return _usersList;
      });

    var pFreelance = Core.apiRead('freelance', {}).then(function (data) {
      _freelanceList = Array.isArray(data) ? data : (data && data.data) || [];
      return _freelanceList;
    }).catch(function () {
      _freelanceList = [];
      return _freelanceList;
    });

    var pLaporan = Core.apiRead('laporan_harian', {
      tanggal: hariIni,
      cabang_id: cabangId
    }).then(function (data) {
      _laporanHariIni = Array.isArray(data) ? data : (data && data.data) || [];
      return _laporanHariIni;
    }).catch(function () {
      _laporanHariIni = [];
      return _laporanHariIni;
    });

    var pMutasi = Core.apiRead('mutasi', {
      tanggal: hariIni,
      status: 'AKTIF'
    }).then(function (data) {
      _mutasiAktif = Array.isArray(data) ? data : (data && data.data) || [];
      return _mutasiAktif;
    }).catch(function () {
      _mutasiAktif = [];
      return _mutasiAktif;
    });

    return Promise.all([pCabang, pUsers, pFreelance, pLaporan, pMutasi]);
  }

  /**
   * renderInput() — tampilkan tombol "Input Hari Ini" / status sudah input.
   */
  function renderInput() {
    var body = document.getElementById('input-body');
    if (!body) return;

    var hariIni = _hariIniISO();
    var cabangId = _cabangLoginId();
    var cabang = _cabangById(cabangId);

    // Hitung apakah KT sudah input hari ini
    var sudahInputKT = false;
    for (var i = 0; i < _laporanHariIni.length; i++) {
      var r = _laporanHariIni[i];
      if (String(r.user_id) === String(_user.id) &&
          String(r.tanggal).slice(0, 10) === hariIni) {
        sudahInputKT = true;
        break;
      }
    }

    var html = '';
    html += '<div class="input-info">';
    html += '<p><strong>Cabang:</strong> ' +
            _esc(cabang ? cabang.nama : cabangId) + '</p>';
    html += '<p><strong>Target harian:</strong> ' +
            _esc(_rp(_targetHarianCabang(cabangId))) + '</p>';
    html += '<p class="input-aturan">Wifi Rp1.000 wajib, tidak bisa dihilangkan. ' +
            'Bonus tembus target KT Rp10.000 / karyawan Rp5.000. ' +
            'Tips diinput manual.</p>';
    html += '</div>';

    if (sudahInputKT) {
      html += '<div class="input-sudah">';
      html += '<p>Anda sudah mengirim laporan hari ini.</p>';
      html += '<button type="button" class="btn btn-secondary" ' +
              'id="btn-input-tambah-lagi">Tambah Karyawan / Freelance</button>';
      html += '</div>';
    } else {
      html += '<div class="input-aksi">';
      html += '<button type="button" class="btn btn-primary" ' +
              'id="btn-input-hari-ini">Input Hari Ini</button>';
      html += '</div>';
    }

    body.innerHTML = html;

    var btnOpen = document.getElementById('btn-input-hari-ini');
    if (btnOpen) btnOpen.addEventListener('click', openInputModal);

    var btnTambah = document.getElementById('btn-input-tambah-lagi');
    if (btnTambah) btnTambah.addEventListener('click', openInputModal);
  }

  /**
   * openInputModal() — buka modal berisi form per karyawan
   * (grup normal, freelance, mutasi asal, mutasi tujuan).
   */
  function openInputModal() {
    if (_sedangProses) {
      _toast('Masih ada proses berjalan', 'warning');
      return;
    }
    if (!_bolehInput()) {
      _toast('Akses ditolak', 'error');
      return;
    }

    _formState = _bangunFormState();
    _renderModal();
    _tampilkanModal();
  }

  /** Bangun state awal form dari data cache. */
  function _bangunFormState() {
    var hariIni = _hariIniISO();
    var cabangId = _cabangLoginId();
    var mutasi = _mutasiAktifUntuk(cabangId, hariIni);

    // Karyawan tetap di cabang (dari users, role karyawan, cabang sama)
    var karyawan = [];
    for (var i = 0; i < _usersList.length; i++) {
      var u = _usersList[i];
      if (String(u.cabang_id) === String(cabangId) &&
          String(u.role || '').toLowerCase() !== 'owner' &&
          String(u.role || '').toLowerCase() !== 'admin') {
        karyawan.push(u);
      }
    }

    // Pastikan KT sendiri masuk grup normal
    var ktAda = false;
    for (var k = 0; k < karyawan.length; k++) {
      if (String(karyawan[k].id) === String(_user.id)) { ktAda = true; break; }
    }
    if (!ktAda && _user) {
      karyawan.unshift({
        id: _user.id,
        nama: _user.nama,
        role: 'kepala_toko',
        cabang_id: cabangId
      });
    }

    // Freelance: dari master
    var freelance = _freelanceList.map(function (f) {
      return {
        id: f.id || ('FREELANCE:' + f.nama),
        nama: f.nama,
        user_id: 'FREELANCE:' + f.nama
      };
    });

    // Mutasi asal (cabang ini = asal) → porsi asal
    var mutasiAsal = [];
    var mutasiTujuan = [];
    for (var m = 0; m < mutasi.length; m++) {
      var mu = mutasi[m];
      var asal = String(mu.cabang_asal || mu.asal || '');
      var tujuan = String(mu.cabang_tujuan || mu.tujuan || '');
      var uid = mu.user_id || mu.karyawan_id;
      var u = _userById(uid);
      var nama = u ? u.nama : (mu.nama || uid);
      if (asal === String(cabangId)) {
        mutasiAsal.push({
          user_id: uid,
          nama: nama,
          arah: 'MUTASI_ASAL',
          cabang_lain: tujuan
        });
      }
      if (tujuan === String(cabangId)) {
        mutasiTujuan.push({
          user_id: uid,
          nama: nama,
          arah: 'MUTASI_TUJUAN',
          cabang_lain: asal
        });
      }
    }

    return {
      tanggal: hariIni,
      cabang_id: cabangId,
      karyawan: karyawan.map(function (u) {
        return {
          user_id: String(u.id),
          nama: u.nama,
          role: u.role,
          motor: 0,
          unit_mobil: 0,
          tips: 0,
          bonus: 0,
          kasbon: 0,
          hadir: true,
          wifi: WIFI_PER_ORANG
        };
      }),
      freelance: [],   // ditambahkan user via UI
      freelanceMaster: freelance,
      mutasiAsal: mutasiAsal.map(function (m) {
        return {
          user_id: String(m.user_id),
          nama: m.nama,
          arah: 'MUTASI_ASAL',
          cabang_lain: m.cabang_lain,
          motor: 0,
          tips: 0,
          bonus: 0,
          kasbon: 0,
          hadir: true,
          wifi: 0
        };
      }),
      mutasiTujuan: mutasiTujuan.map(function (m) {
        return {
          user_id: String(m.user_id),
          nama: m.nama,
          arah: 'MUTASI_TUJUAN',
          cabang_lain: m.cabang_lain,
          motor: 0,
          unit_mobil: 0,
          tips: 0,
          bonus: 0,
          kasbon: 0,
          hadir: true,
          wifi: WIFI_PER_ORANG
        };
      }),
      mobilMode: 'BAGI_RATA',
      mobilPilihKaryawan: []
    };
  }

  /** Render modal (buat elemen DOM jika belum ada). */
  function _renderModal() {
    _modalEl = document.getElementById('input-modal');
    if (!_modalEl) {
      _modalEl = document.createElement('div');
      _modalEl.id = 'input-modal';
      _modalEl.className = 'modal-overlay';
      document.body.appendChild(_modalEl);
    }

    var s = _formState;
    var html = '';
    html += '<div class="modal-box input-modal-box">';
    html += '<div class="modal-header">';
    html += '<h3>Input Harian — ' + _esc(s.tanggal) + '</h3>';
    html += '<button type="button" class="modal-close" id="input-modal-close">&times;</button>';
    html += '</div>';
    html += '<div class="modal-body" id="input-modal-body">';

    // Info aturan
    html += '<div class="input-aturan-box">Wifi Rp1.000 wajib, tidak bisa dihilangkan. ' +
            'Bonus tembus target KT Rp10.000 / karyawan Rp5.000. ' +
            'Tips diinput manual.</div>';

    // Grup Normal
    html += _renderGrupNormal(s);
    // Grup Freelance
    html += _renderGrupFreelance(s);
    // Grup Mutasi Asal
    html += _renderGrupMutasi(s.mutasiAsal, 'Mutasi Asal (porsi cabang ini, wifi Rp0)', 'asal');
    // Grup Mutasi Tujuan
    html += _renderGrupMutasi(s.mutasiTujuan, 'Mutasi Tujuan (porsi cabang ini, wifi Rp1.000)', 'tujuan');

    // Unit mobil
    html += _renderUnitMobil(s);

    html += '</div>'; // end modal-body
    html += '<div class="modal-footer">';
    html += '<button type="button" class="btn btn-secondary" id="input-btn-batal">Batal</button>';
    html += '<button type="button" class="btn btn-primary" id="input-btn-simpan">Simpan</button>';
    html += '</div>';
    html += '</div>'; // end modal-box

    _modalEl.innerHTML = html;

    // Pasang event
    _pasangEventModal();
  }

  /** Render grup karyawan normal (KT + karyawan). */
  function _renderGrupNormal(s) {
    var html = '<fieldset class="input-grup"><legend>Grup Normal</legend>';
    html += '<table class="input-tabel"><thead><tr>' +
            '<th>Nama</th><th>Motor</th><th>Unit Mobil</th><th>Tips</th>' +
            '<th>Bonus</th><th>Kasbon</th><th>Wifi</th><th>Hadir</th>' +
            '</tr></thead><tbody>';
    for (var i = 0; i < s.karyawan.length; i++) {
      var k = s.karyawan[i];
      var idx = 'normal-' + i;
      html += '<tr data-grup="normal" data-idx="' + i + '">';
      html += '<td>' + _esc(k.nama) +
              (String(k.role || '').toLowerCase().indexOf('kepala') >= 0
                ? ' <span class="badge-kt">KT</span>' : '') + '</td>';
      html += '<td><input type="text" class="inp-motor" data-idx="' + i +
              '" value="' + _esc(k.motor) + '" /></td>';
      html += '<td><input type="text" class="inp-mobil" data-idx="' + i +
              '" value="' + _esc(k.unit_mobil) + '" /></td>';
      html += '<td><input type="text" class="inp-tips" data-idx="' + i +
              '" value="' + _esc(k.tips) + '" /></td>';
      html += '<td class="cell-bonus" data-idx="' + i + '">' + _rp(k.bonus) + '</td>';
      html += '<td><input type="text" class="inp-kasbon" data-idx="' + i +
              '" value="' + _esc(k.kasbon) + '" /></td>';
      html += '<td class="cell-wifi">' + _rp(WIFI_PER_ORANG) + '</td>';
      html += '<td><input type="checkbox" class="inp-hadir" data-idx="' + i + '"' +
              (k.hadir ? ' checked' : '') + ' /></td>';
      html += '</tr>';
    }
    html += '</tbody></table></fieldset>';
    return html;
  }

  /** Render grup freelance (dinamis, bisa tambah >1). */
  function _renderGrupFreelance(s) {
    var html = '<fieldset class="input-grup"><legend>Grup Freelance (opsional)</legend>';
    html += '<div id="freelance-list">';
    for (var i = 0; i < s.freelance.length; i++) {
      html += _renderBarisFreelance(s.freelance[i], i);
    }
    html += '</div>';
    html += '<button type="button" class="btn btn-small" id="btn-tambah-freelance">' +
            '+ Tambah Freelance</button>';
    html += '</fieldset>';
    return html;
  }

  /** Render satu baris freelance. */
  function _renderBarisFreelance(f, i) {
    var html = '<div class="freelance-baris" data-idx="' + i + '">';
    html += '<select class="inp-freelance-nama" data-idx="' + i + '">';
    html += '<option value="">-- Pilih Freelance --</option>';
    for (var j = 0; j < _formState.freelanceMaster.length; j++) {
      var m = _formState.freelanceMaster[j];
      html += '<option value="' + _esc(m.nama) + '"' +
              (f.nama === m.nama ? ' selected' : '') + '>' +
              _esc(m.nama) + '</option>';
    }
    html += '<option value="__BARU__">Daftarkan Nama Baru</option>';
    html += '</select>';
    html += '<input type="text" class="inp-freelance-baru" data-idx="' + i +
            '" placeholder="Nama baru" value="' + _esc(f.namaBaru || '') + '" />';
    html += '<input type="text" class="inp-motor" data-idx="' + i +
            '" value="' + _esc(f.motor) + '" placeholder="Motor" />';
    html += '<input type="text" class="inp-tips" data-idx="' + i +
            '" value="' + _esc(f.tips) + '" placeholder="Tips" />';
    html += '<input type="text" class="inp-kasbon" data-idx="' + i +
            '" value="' + _esc(f.kasbon) + '" placeholder="Kasbon" />';
    html += '<label><input type="checkbox" class="inp-hadir" data-idx="' + i + '"' +
            (f.hadir ? ' checked' : '') + ' /> Hadir</label>';
    html += '<span class="freelance-wifi">Wifi ' + _rp(WIFI_PER_ORANG) + '</span>';
    html += '<button type="button" class="btn btn-small btn-danger btn-hapus-freelance" ' +
            'data-idx="' + i + '">Hapus</button>';
    html += '</div>';
    return html;
  }

  /** Render grup mutasi (asal/tujuan). */
  function _renderGrupMutasi(list, judul, tipe) {
    if (!list || !list.length) return '';
    var html = '<fieldset class="input-grup"><legend>' + _esc(judul) + '</legend>';
    html += '<table class="input-tabel"><thead><tr>' +
            '<th>Nama</th><th>Motor</th><th>Tips</th><th>Bonus</th>' +
            '<th>Kasbon</th><th>Wifi</th><th>Hadir</th>' +
            '</tr></thead><tbody>';
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      html += '<tr data-grup="mutasi-' + tipe + '" data-idx="' + i + '">';
      html += '<td>' + _esc(m.nama) + ' <small>(' + _esc(m.cabang_lain) + ')</small></td>';
      html += '<td><input type="text" class="inp-motor" data-idx="' + i +
              '" value="' + _esc(m.motor) + '" /></td>';
      html += '<td><input type="text" class="inp-tips" data-idx="' + i +
              '" value="' + _esc(m.tips) + '" /></td>';
      html += '<td class="cell-bonus" data-idx="' + i + '">' + _rp(m.bonus) + '</td>';
      html += '<td><input type="text" class="inp-kasbon" data-idx="' + i +
              '" value="' + _esc(m.kasbon) + '" /></td>';
      html += '<td class="cell-wifi">' +
              (tipe === 'asal'
                ? 'Wifi Rp 0 — sudah dipotong di cabang tujuan'
                : _rp(WIFI_PER_ORANG)) + '</td>';
      html += '<td><input type="checkbox" class="inp-hadir" data-idx="' + i + '"' +
              (m.hadir ? ' checked' : '') + ' /></td>';
      html += '</tr>';
    }
    html += '</tbody></table></fieldset>';
    return html;
  }

  /** Render bagian unit mobil (pembagian). */
  function _renderUnitMobil(s) {
    var html = '<fieldset class="input-grup"><legend>Unit Mobil</legend>';
    html += '<div class="mobil-info">Harga Rp20.000 — Owner Rp12.000, Pekerja Rp8.000. ' +
            'Sisa pembagian ganjil ke Kepala Toko.</div>';
    html += '<div class="mobil-mode">';
    html += '<label><input type="radio" name="mobil-mode" value="BAGI_RATA"' +
            (s.mobilMode === 'BAGI_RATA' ? ' checked' : '') + ' /> Bagi Rata</label>';
    html += '<label><input type="radio" name="mobil-mode" value="PILIH_KARYAWAN"' +
            (s.mobilMode === 'PILIH_KARYAWAN' ? ' checked' : '') + ' /> Pilih Karyawan</label>';
    html += '</div>';
    html += '<div id="mobil-pilih-karyawan" class="mobil-pilih"' +
            (s.mobilMode === 'PILIH_KARYAWAN' ? '' : ' style="display:none"') + '>';
    for (var i = 0; i < s.karyawan.length; i++) {
      var k = s.karyawan[i];
      html += '<label><input type="checkbox" class="mobil-karyawan-cb" value="' +
              _esc(k.user_id) + '"' +
              (s.mobilPilihKaryawan.indexOf(k.user_id) >= 0 ? ' checked' : '') +
              ' /> ' + _esc(k.nama) + '</label>';
    }
    html += '</div>';
    html += '</fieldset>';
    return html;
  }

  /** Pasang event listener pada modal. */
  function _pasangEventModal() {
    var closeBtn = document.getElementById('input-modal-close');
    if (closeBtn) closeBtn.addEventListener('click', _tutupModal);

    var batalBtn = document.getElementById('input-btn-batal');
    if (batalBtn) batalBtn.addEventListener('click', _tutupModal);

    var simpanBtn = document.getElementById('input-btn-simpan');
    if (simpanBtn) simpanBtn.addEventListener('click', simpanInput);

    var tambahFb = document.getElementById('btn-tambah-freelance');
    if (tambahFb) {
      tambahFb.addEventListener('click', function () {
        _formState.freelance.push({
          nama: '',
          namaBaru: '',
          user_id: '',
          motor: 0,
          tips: 0,
          kasbon: 0,
          hadir: true
        });
        _renderModal();
      });
    }

    // Delegasi untuk hapus freelance & perubahan dropdown
    var body = document.getElementById('input-modal-body');
    if (body) {
      body.addEventListener('change', _handleBodyChange);
      body.addEventListener('click', _handleBodyClick);
    }
  }

  /** Handler change pada body modal (sinkronkan state). */
  function _handleBodyChange(e) {
    var t = e.target;
    if (!t) return;

    // Radio mode mobil
    if (t.name === 'mobil-mode') {
      _formState.mobilMode = t.value;
      var box = document.getElementById('mobil-pilih-karyawan');
      if (box) box.style.display = (t.value === 'PILIH_KARYAWAN') ? '' : 'none';
      return;
    }

    // Checkbox pilih karyawan untuk mobil
    if (t.classList && t.classList.contains('mobil-karyawan-cb')) {
      var val = t.value;
      var arr = _formState.mobilPilihKaryawan;
      var idx = arr.indexOf(val);
      if (t.checked && idx < 0) arr.push(val);
      if (!t.checked && idx >= 0) arr.splice(idx, 1);
      return;
    }

    // Dropdown freelance nama
    if (t.classList && t.classList.contains('inp-freelance-nama')) {
      var i = parseInt(t.getAttribute('data-idx'), 10);
      var f = _formState.freelance[i];
      if (!f) return;
      f.nama = t.value === '__BARU__' ? '' : t.value;
      f.user_id = t.value && t.value !== '__BARU__'
        ? 'FREELANCE:' + t.value : '';
      return;
    }

    // Input freelance baru
    if (t.classList && t.classList.contains('inp-freelance-baru')) {
      var i2 = parseInt(t.getAttribute('data-idx'), 10);
      var f2 = _formState.freelance[i2];
      if (f2) f2.namaBaru = t.value;
      return;
    }

    // Input numerik pada baris grup
    var tr = t.closest ? t.closest('tr[data-grup]') : null;
    if (tr) {
      var grup = tr.getAttribute('data-grup');
      var idx = parseInt(tr.getAttribute('data-idx'), 10);
      var item = _ambilItemGrup(grup, idx);
      if (!item) return;
      _sinkronField(item, t);
      _hitungUlangBonus();
      return;
    }

    // Input numerik pada baris freelance
    var fb = t.closest ? t.closest('.freelance-baris') : null;
    if (fb) {
      var i3 = parseInt(fb.getAttribute('data-idx'), 10);
      var f3 = _formState.freelance[i3];
      if (!f3) return;
      _sinkronField(f3, t);
    }
  }

  /** Handler click pada body modal (hapus freelance). */
  function _handleBodyClick(e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('btn-hapus-freelance')) {
      var i = parseInt(t.getAttribute('data-idx'), 10);
      if (!isNaN(i)) {
        _formState.freelance.splice(i, 1);
        _renderModal();
      }
    }
  }

  /** Ambil item state berdasarkan grup & index. */
  function _ambilItemGrup(grup, idx) {
    if (grup === 'normal') return _formState.karyawan[idx];
    if (grup === 'mutasi-asal') return _formState.mutasiAsal[idx];
    if (grup === 'mutasi-tujuan') return _formState.mutasiTujuan[idx];
    return null;
  }

  /** Sinkronkan field input ke item state. */
  function _sinkronField(item, el) {
    if (!el || !el.classList) return;
    if (el.classList.contains('inp-motor')) {
      item.motor = _angka(el.value);
    } else if (el.classList.contains('inp-mobil')) {
      item.unit_mobil = _angka(el.value);
    } else if (el.classList.contains('inp-tips')) {
      item.tips = _angka(el.value);
    } else if (el.classList.contains('inp-kasbon')) {
      item.kasbon = _angka(el.value);
    } else if (el.classList.contains('inp-hadir')) {
      item.hadir = !!el.checked;
    }
  }

  /** Hitung ulang bonus tembus target untuk semua grup. */
  function _hitungUlangBonus() {
    var s = _formState;
    var totalMotor = 0;
    var i;

    // Normal + KT
    for (i = 0; i < s.karyawan.length; i++) {
      totalMotor += Number(s.karyawan[i].motor || 0);
    }
    // Freelance
    for (i = 0; i < s.freelance.length; i++) {
      totalMotor += Number(s.freelance[i].motor || 0);
    }
    // Mutasi asal (porsi cabang ini) → ikut hitungan cabang ini?
    // Aturan: bonus tembus target dihitung dari total motor cabang hari itu
    // (normal + freelance + mutasi porsi cabang ini).
    for (i = 0; i < s.mutasiAsal.length; i++) {
      totalMotor += Number(s.mutasiAsal[i].motor || 0);
    }
    for (i = 0; i < s.mutasiTujuan.length; i++) {
      totalMotor += Number(s.mutasiTujuan[i].motor || 0);
    }

    var target = _targetHarianCabang(s.cabang_id);
    var tembus = target > 0 && totalMotor >= target;

    // Terapkan bonus
    for (i = 0; i < s.karyawan.length; i++) {
      var k = s.karyawan[i];
      var isKT = String(k.role || '').toLowerCase().indexOf('kepala') >= 0;
      k.bonus = tembus ? (isKT ? BONUS_KT : BONUS_KARYAWAN) : 0;
    }
    for (i = 0; i < s.freelance.length; i++) {
      s.freelance[i].bonus = 0; // freelance Rp0
    }
    for (i = 0; i < s.mutasiAsal.length; i++) {
      s.mutasiAsal[i].bonus = 0; // asal: bonus ikut tujuan (jika ada)
    }
    for (i = 0; i < s.mutasiTujuan.length; i++) {
      // Mutasi tujuan ikut cabang tujuan → bonus karyawan (bukan KT)
      s.mutasiTujuan[i].bonus = tembus ? BONUS_KARYAWAN : 0;
    }

    // Update tampilan cell bonus
    _updateTampilanBonus();
  }

  /** Update teks cell bonus di DOM. */
  function _updateTampilanBonus() {
    var s = _formState;
    var trs = document.querySelectorAll('#input-modal-body tr[data-grup]');
    for (var i = 0; i < trs.length; i++) {
      var tr = trs[i];
      var grup = tr.getAttribute('data-grup');
      var idx = parseInt(tr.getAttribute('data-idx'), 10);
      var item = _ambilItemGrup(grup, idx);
      if (!item) continue;
      var cell = tr.querySelector('.cell-bonus');
      if (cell) cell.textContent = _rp(item.bonus);
    }
  }

  /** Tampilkan modal (dengan proteksi idle). */
  function _tampilkanModal() {
    if (!_modalEl) return;
    _modalEl.classList.add('active');
    if (window.Auth && typeof Auth.setModalTerbuka === 'function') {
      Auth.setModalTerbuka(true);
    }
    _hitungUlangBonus();
  }

  /** Tutup modal. */
  function _tutupModal() {
    if (_modalEl) _modalEl.classList.remove('active');
    if (window.Auth && typeof Auth.setModalTerbuka === 'function') {
      Auth.setModalTerbuka(false);
    }
  }

  /**
   * simpanInput() — validasi & kirim insert ke sheet laporan_harian,
   * lalu catat log aktivitas.
   */
  function simpanInput() {
    if (_sedangProses) return;

    var s = _formState;
    if (!s) return;

    // Sinkronkan ulang semua input dari DOM ke state (jaga-jaga)
    _sinkronSemuaDariDOM();
    _hitungUlangBonus();

    // Validasi
    var validasi = _validasiForm(s);
    if (!validasi.ok) {
      _toast(validasi.pesan, 'error');
      return;
    }

    _sedangProses = true;
    var btn = document.getElementById('input-btn-simpan');
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }

    var hariIni = _hariIniISO();

    // Anti kirim dobel: cek kombinasi cabang_id + user_id + tanggal
    _cekDuplikat(s, hariIni).then(function (duplikat) {
      if (duplikat && duplikat.length) {
        var d = duplikat[0];
        throw new Error('Laporan ' + d.nama + ' tanggal ' + hariIni +
          ' sudah dikirim. Silakan gunakan Edit di tab Riwayat.');
      }

      // Susun payload insert
      var rows = _susunRows(s, hariIni);

      // Insert semua baris berurutan (hindari race)
      return _insertSemua(rows).then(function (hasil) {
        // Catat log
        var totalMotor = 0;
        var jumlahHadir = 0;
        for (var i = 0; i < rows.length; i++) {
          totalMotor += Number(rows[i].motor_dicuci || 0);
          if (rows[i].hadir) jumlahHadir++;
        }
        return _catatLog(s, hariIni, totalMotor, jumlahHadir).then(function () {
          _toast('Laporan berhasil dikirim', 'success');
          _tutupModal();
          // Refresh cache laporan hari ini + render ulang
          _laporanHariIni = _laporanHariIni.concat(hasil || []);
          renderInput();
        });
      });
    }).catch(function (err) {
      console.error('[input.js] simpanInput error', err);
      _toast(err && err.message ? err.message : 'Gagal menyimpan', 'error');
    }).then(function () {
      _sedangProses = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Simpan'; }
    });
  }

  /** Sinkronkan semua input DOM ke state (sebelum simpan). */
  function _sinkronSemuaDariDOM() {
    var trs = document.querySelectorAll('#input-modal-body tr[data-grup]');
    for (var i = 0; i < trs.length; i++) {
      var tr = trs[i];
      var grup = tr.getAttribute('data-grup');
      var idx = parseInt(tr.getAttribute('data-idx'), 10);
      var item = _ambilItemGrup(grup, idx);
      if (!item) continue;
      var inputs = tr.querySelectorAll('input');
      for (var j = 0; j < inputs.length; j++) {
        _sinkronField(item, inputs[j]);
      }
    }
    // Freelance
    var fbs = document.querySelectorAll('#input-modal-body .freelance-baris');
    for (var k = 0; k < fbs.length; k++) {
      var fb = fbs[k];
      var idx2 = parseInt(fb.getAttribute('data-idx'), 10);
      var f = _formState.freelance[idx2];
      if (!f) continue;
      var inputs2 = fb.querySelectorAll('input, select');
      for (var l = 0; l < inputs2.length; l++) {
        var el = inputs2[l];
        if (el.classList.contains('inp-freelance-nama')) {
          f.nama = el.value === '__BARU__' ? '' : el.value;
          f.user_id = el.value && el.value !== '__BARU__'
            ? 'FREELANCE:' + el.value : '';
        } else if (el.classList.contains('inp-freelance-baru')) {
          f.namaBaru = el.value;
        } else {
          _sinkronField(f, el);
        }
      }
    }
  }

  /** Validasi form. */
  function _validasiForm(s) {
    var adaData = false;
    var i;

    // Karyawan normal
    for (i = 0; i < s.karyawan.length; i++) {
      var k = s.karyawan[i];
      if (k.motor < 0 || k.unit_mobil < 0) {
        return { ok: false, pesan: 'Nilai motor/unit mobil tidak boleh negatif (' + k.nama + ')' };
      }
      if (k.kasbon > KASBON_MAKS) {
        return { ok: false, pesan: 'Kasbon ' + k.nama + ' melebihi Rp20.000' };
      }
      if (k.motor > 0 || k.tips > 0 || k.unit_mobil > 0 || k.kasbon > 0 || k.hadir) {
        adaData = true;
      }
    }

    // Freelance
    for (i = 0; i < s.freelance.length; i++) {
      var f = s.freelance[i];
      var nama = f.nama || f.namaBaru;
      if (!nama) {
        return { ok: false, pesan: 'Nama freelance belum dipilih/diisi' };
      }
      if (f.motor < 0) return { ok: false, pesan: 'Motor freelance negatif' };
      if (f.kasbon > KASBON_MAKS) {
        return { ok: false, pesan: 'Kasbon freelance melebihi Rp20.000' };
      }
      if (f.motor > 0 || f.tips > 0 || f.kasbon > 0 || f.hadir) {
        adaData = true;
      }
    }

    // Mutasi asal
    for (i = 0; i < s.mutasiAsal.length; i++) {
      var ma = s.mutasiAsal[i];
      if (ma.motor < 0) return { ok: false, pesan: 'Motor mutasi asal negatif' };
      if (ma.kasbon > KASBON_MAKS) {
        return { ok: false, pesan: 'Kasbon mutasi asal melebihi Rp20.000' };
      }
      if (ma.motor > 0 || ma.tips > 0 || ma.kasbon > 0 || ma.hadir) adaData = true;
    }

    // Mutasi tujuan
    for (i = 0; i < s.mutasiTujuan.length; i++) {
      var mt = s.mutasiTujuan[i];
      if (mt.motor < 0 || mt.unit_mobil < 0) {
        return { ok: false, pesan: 'Motor/unit mobil mutasi tujuan negatif' };
      }
      if (mt.kasbon > KASBON_MAKS) {
        return { ok: false, pesan: 'Kasbon mutasi tujuan melebihi Rp20.000' };
      }
      if (mt.motor > 0 || mt.tips > 0 || mt.unit_mobil > 0 ||
          mt.kasbon > 0 || mt.hadir) adaData = true;
    }

    if (!adaData) {
      return { ok: false, pesan: 'Tidak ada data yang diisi' };
    }

    return { ok: true };
  }

  /**
   * _cekDuplikat — cek kombinasi cabang_id + user_id + tanggal.
   * Mengembalikan array {nama, user_id} yang sudah ada.
   */
  function _cekDuplikat(s, tanggal) {
    var existing = _laporanHariIni || [];
    var hasil = [];
    var cabangId = String(s.cabang_id);

    function sudahAda(userId) {
      for (var i = 0; i < existing.length; i++) {
        var r = existing[i];
        if (String(r.cabang_id) === cabangId &&
            String(r.user_id) === String(userId) &&
            String(r.tanggal).slice(0, 10) === tanggal) {
          return true;
        }
      }
      return false;
    }

    var i;
    for (i = 0; i < s.karyawan.length; i++) {
      var k = s.karyawan[i];
      if (sudahAda(k.user_id)) {
        hasil.push({ nama: k.nama, user_id: k.user_id });
      }
    }
    for (i = 0; i < s.freelance.length; i++) {
      var f = s.freelance[i];
      var nama = f.nama || f.namaBaru;
      var uid = f.user_id || ('FREELANCE:' + nama);
      if (sudahAda(uid)) {
        hasil.push({ nama: nama, user_id: uid });
      }
    }
    for (i = 0; i < s.mutasiAsal.length; i++) {
      var ma = s.mutasiAsal[i];
      if (sudahAda(ma.user_id)) {
        hasil.push({ nama: ma.nama, user_id: ma.user_id });
      }
    }
    for (i = 0; i < s.mutasiTujuan.length; i++) {
      var mt = s.mutasiTujuan[i];
      if (sudahAda(mt.user_id)) {
        hasil.push({ nama: mt.nama, user_id: mt.user_id });
      }
    }
    return Promise.resolve(hasil);
  }

  /**
   * _susunRows — susun array baris untuk insert ke laporan_harian.
   */
  function _susunRows(s, tanggal) {
    var rows = [];
    var cabangId = s.cabang_id;
    var i;

    // Hitung porsi mobil per karyawan (jika ada unit mobil)
    var porsiMobilMap = _hitungPorsiMobil(s);

    // Karyawan normal
    for (i = 0; i < s.karyawan.length; i++) {
      var k = s.karyawan[i];
      var porsi = porsiMobilMap[k.user_id] || 0;
      rows.push({
        cabang_id: cabangId,
        tanggal: tanggal,
        user_id: k.user_id,
        nama: k.nama,
        role: k.role,
        motor_dicuci: Number(k.motor || 0),
        unit_mobil: Number(k.unit_mobil || 0),
        tips: Number(k.tips || 0),
        bonus: Number(k.bonus || 0),
        kasbon: Number(k.kasbon || 0),
        hadir: !!k.hadir,
        wifi: WIFI_PER_ORANG,
        tembus_target: Number(k.bonus || 0) > 0,
        mobil_mode: s.mobilMode,
        porsi_mobil: porsi,
        catatan: ''
      });
    }

    // Freelance
    for (i = 0; i < s.freelance.length; i++) {
      var f = s.freelance[i];
      var namaF = f.nama || f.namaBaru;
      var uidF = 'FREELANCE:' + namaF;
      rows.push({
        cabang_id: cabangId,
        tanggal: tanggal,
        user_id: uidF,
        nama: namaF,
        role: 'freelance',
        motor_dicuci: Number(f.motor || 0),
        unit_mobil: 0,
        tips: Number(f.tips || 0),
        bonus: 0,
        kasbon: Number(f.kasbon || 0),
        hadir: !!f.hadir,
        wifi: WIFI_PER_ORANG,
        tembus_target: false,
        mobil_mode: s.mobilMode,
        porsi_mobil: 0,
        catatan: 'FREELANCE'
      });
    }

    // Mutasi asal
    for (i = 0; i < s.mutasiAsal.length; i++) {
      var ma = s.mutasiAsal[i];
      rows.push({
        cabang_id: cabangId,
        tanggal: tanggal,
        user_id: ma.user_id,
        nama: ma.nama,
        role: 'mutasi',
        motor_dicuci: Number(ma.motor || 0),
        unit_mobil: 0,
        tips: Number(ma.tips || 0),
        bonus: 0,
        kasbon: Number(ma.kasbon || 0),
        hadir: !!ma.hadir,
        wifi: 0,
        tembus_target: false,
        mobil_mode: s.mobilMode,
        porsi_mobil: 0,
        catatan: 'MUTASI_ASAL'
      });
    }

    // Mutasi tujuan
    for (i = 0; i < s.mutasiTujuan.length; i++) {
      var mt = s.mutasiTujuan[i];
      var porsiMt = porsiMobilMap[mt.user_id] || 0;
      rows.push({
        cabang_id: cabangId,
        tanggal: tanggal,
        user_id: mt.user_id,
        nama: mt.nama,
        role: 'mutasi',
        motor_dicuci: Number(mt.motor || 0),
        unit_mobil: Number(mt.unit_mobil || 0),
        tips: Number(mt.tips || 0),
        bonus: Number(mt.bonus || 0),
        kasbon: Number(mt.kasbon || 0),
        hadir: !!mt.hadir,
        wifi: WIFI_PER_ORANG,
        tembus_target: Number(mt.bonus || 0) > 0,
        mobil_mode: s.mobilMode,
        porsi_mobil: porsiMt,
        catatan: 'MUTASI_TUJUAN'
      });
    }

    return rows;
  }

  /**
   * _hitungPorsiMobil — hitung porsi mobil per karyawan.
   * Porsi pekerja Rp8.000/unit dibagi sesuai mode; sisa ganjil ke KT.
   * Mengembalikan map user_id -> porsi (rupiah).
   */
  function _hitungPorsiMobil(s) {
    var map = {};
    var totalUnit = 0;
    var i;

    for (i = 0; i < s.karyawan.length; i++) {
      totalUnit += Number(s.karyawan[i].unit_mobil || 0);
    }
    for (i = 0; i < s.mutasiTujuan.length; i++) {
      totalUnit += Number(s.mutasiTujuan[i].unit_mobil || 0);
    }

    if (totalUnit <= 0) return map;

    var totalPekerja = totalUnit * MOBIL_PEKERJA;

    if (s.mobilMode === 'PILIH_KARYAWAN') {
      var dipilih = s.mobilPilihKaryawan || [];
      var n = dipilih.length;
      if (n === 0) {
        // fallback: bagi rata ke semua karyawan hadir
        dipilih = [];
        for (i = 0; i < s.karyawan.length; i++) {
          if (s.karyawan[i].hadir) dipilih.push(s.karyawan[i].user_id);
        }
        n = dipilih.length;
      }
      if (n > 0) {
        var per = Math.floor(totalPekerja / n);
        var sisa = totalPekerja - (per * n);
        for (i = 0; i < dipilih.length; i++) {
          map[dipilih[i]] = per;
        }
        // sisa ke KT
        if (sisa > 0) {
          var ktId = _cariKTId(s);
          if (ktId) map[ktId] = (map[ktId] || 0) + sisa;
        }
      }
    } else {
      // BAGI_RATA ke semua karyawan hadir
      var hadir = [];
      for (i = 0; i < s.karyawan.length; i++) {
        if (s.karyawan[i].hadir) hadir.push(s.karyawan[i].user_id);
      }
      if (hadir.length === 0) {
        var ktId2 = _cariKTId(s);
        if (ktId2) map[ktId2] = totalPekerja;
      } else {
        var per2 = Math.floor(totalPekerja / hadir.length);
        var sisa2 = totalPekerja - (per2 * hadir.length);
        for (i = 0; i < hadir.length; i++) {
          map[hadir[i]] = per2;
        }
        if (sisa2 > 0) {
          var ktId3 = _cariKTId(s);
          if (ktId3) map[ktId3] = (map[ktId3] || 0) + sisa2;
        }
      }
    }

    return map;
  }

  /** Cari user_id KT di state karyawan. */
  function _cariKTId(s) {
    for (var i = 0; i < s.karyawan.length; i++) {
      var role = String(s.karyawan[i].role || '').toLowerCase();
      if (role.indexOf('kepala') >= 0) return s.karyawan[i].user_id;
    }
    return _user ? String(_user.id) : null;
  }

  /** Insert semua rows ke laporan_harian secara berurutan. */
  function _insertSemua(rows) {
    var hasil = [];
    var i = 0;

    function next() {
      if (i >= rows.length) return Promise.resolve(hasil);
      var row = rows[i++];
      return Core.apiInsert('laporan_harian', row).then(function (res) {
        hasil.push(res);
        return next();
      });
    }

    return next();
  }

  /** Catat log aktivitas INPUT_HARIAN. */
  function _catatLog(s, tanggal, totalMotor, jumlahHadir) {
    var cabang = _cabangById(s.cabang_id);
    var detail = 'Cabang: ' + (cabang ? cabang.nama : s.cabang_id) +
      ', Tanggal: ' + tanggal +
      ', Total Motor: ' + totalMotor +
      ', Hadir: ' + jumlahHadir;

    var payload = {
      tipe: 'INPUT_HARIAN',
      user_id: _user ? _user.id : '',
      nama: _user ? _user.nama : '',
      cabang_id: s.cabang_id,
      tanggal: tanggal,
      detail: detail,
      warna: 'HIJAU',
      waktu: new Date().toISOString()
    };

    if (window.Core && typeof Core.apiInsert === 'function') {
      return Core.apiInsert('log_aktivitas', payload).catch(function () {
        // jangan gagalkan simpan jika log gagal
        console.warn('[input.js] gagal catat log');
      });
    }
    return Promise.resolve();
  }

  /* =======================================================================
   * EXPOSE GLOBAL
   * ===================================================================== */
  window.Input = {
    initInput: initInput,
    renderInput: renderInput,
    openInputModal: openInputModal,
    simpanInput: simpanInput
  };

  // juga top-level global
  window.initInput = initInput;
  window.openInputModal = openInputModal;
  window.simpanInput = simpanInput;

})();
