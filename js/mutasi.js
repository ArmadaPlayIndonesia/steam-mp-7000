/* ============================================================
   Steam MP 7000 — js/mutasi.js
   Menu Mutasi (pengajuan, penerimaan, penyelesaian, pembatalan)
   ============================================================ */
(function () {
  'use strict';

  var Mutasi = {};

  /* ---------- STATE ---------- */
  var state = {
    user: null,
    data: [],
    filter: {
      status: 'SEMUA',
      tanggalDari: '',
      tanggalSampai: '',
      modeTanggal: 'tanggal_ajuan'
    },
    page: 1,
    perPage: 20,
    container: null,
    modalEl: null,
    modalOpen: false,
    karyawanCache: null,
    cabangCache: null
  };

  /* ---------- HELPER ---------- */
  function todayStr() {
    var d = new Date();
    return Core.normalisasiTanggal(d);
  }

  function firstDayMonthStr() {
    var d = new Date();
    d.setDate(1);
    return Core.normalisasiTanggal(d);
  }

  function lastDayMonthStr() {
    var d = new Date();
    d.setMonth(d.getMonth() + 1);
    d.setDate(0);
    return Core.normalisasiTanggal(d);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function uid(prefix) {
    return (prefix || 'MUT') + '-' + Date.now() + '-' +
      Math.random().toString(36).substr(2, 6).toUpperCase();
  }

  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getRole(user) {
    return (user && (user.role || user.hak_akses || '')).toString().toUpperCase();
  }

  function isAdminOwner(user) {
    var r = getRole(user);
    return r === 'ADMIN' || r === 'OWNER';
  }

  function isKepalaToko(user) {
    return getRole(user) === 'KEPALA TOKO';
  }

  function isKaryawan(user) {
    return getRole(user) === 'KARYAWAN';
  }

  /* ---------- CACHE CABANG & USERS ---------- */
  async function ensureCabang() {
    if (!state.cabangCache) {
      try {
        state.cabangCache = await Core.getCabang();
      } catch (e) {
        state.cabangCache = [];
      }
    }
    return state.cabangCache || [];
  }

  async function ensureUsers(force) {
    if (force || !state.karyawanCache) {
      try {
        state.karyawanCache = await Core.getUsers();
      } catch (e) {
        state.karyawanCache = [];
      }
    }
    return state.karyawanCache || [];
  }

  function namaCabang(cabangId, cabangList) {
    var list = cabangList || state.cabangCache || [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (String(c.id || c.cabang_id) === String(cabangId)) {
        return c.nama || c.nama_cabang || c.cabang || String(cabangId);
      }
    }
    return cabangId ? ('Cabang ' + cabangId) : '-';
  }

  function cariUser(userId, users) {
    var list = users || state.karyawanCache || [];
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (String(u.id || u.user_id) === String(userId)) return u;
    }
    return null;
  }

  function namaKaryawan(userId, users) {
    var u = cariUser(userId, users);
    if (!u) return '-';
    return u.nama || u.nama_lengkap || u.username || String(userId);
  }

  function getKaryawanByCabang(cabangId, users) {
    var list = users || state.karyawanCache || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      var cid = u.cabang_id !== undefined ? u.cabang_id : u.cabang;
      var aktif = u.aktif === undefined ? true : !(u.aktif === false || u.aktif === 'FALSE' || u.aktif === '0' || u.aktif === 0);
      if (String(cid) === String(cabangId) && aktif) out.push(u);
    }
    return out;
  }

  function getKepalaTokoCabang(cabangId, users) {
    var list = users || state.karyawanCache || [];
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      var cid = u.cabang_id !== undefined ? u.cabang_id : u.cabang;
      if (String(cid) === String(cabangId) && getRole(u) === 'KEPALA TOKO') {
        return u;
      }
    }
    return null;
  }

  /* ---------- LOG AKTIVITAS ---------- */
  async function catatLog(jenis, keterangan, warna, refId) {
    try {
      await Core.apiInsert('log_aktivitas', {
        id: uid('LOG'),
        tanggal: nowIso(),
        user_id: state.user ? (state.user.id || state.user.user_id) : '',
        nama_user: state.user ? (state.user.nama || state.user.username || '') : '',
        jenis: jenis,
        keterangan: keterangan,
        warna: warna || 'KUNING',
        ref_id: refId || '',
        created_at: nowIso()
      });
    } catch (e) {
      console.warn('[Mutasi] gagal catat log:', e);
    }
  }

  /* ============================================================
     A. INIT
     ============================================================ */
  Mutasi.initMutasi = async function (user) {
    state.user = user || Core.getUserSession();
    state.container = document.getElementById('tab-mutasi');
    if (!state.container) {
      console.warn('[Mutasi] container #tab-mutasi tidak ditemukan');
      return;
    }

    state.filter.status = 'SEMUA';
    state.filter.modeTanggal = 'tanggal_ajuan';
    state.filter.tanggalDari = firstDayMonthStr();
    state.filter.tanggalSampai = lastDayMonthStr();
    state.page = 1;

    await ensureCabang();
    await ensureUsers(true);

    renderShell();
    await loadMutasi(state.filter);
  };

  /* ---------- RENDER SHELL (filter + list + tombol ajukan) ---------- */
  function renderShell() {
    var user = state.user;
    var role = getRole(user);
    var bolehAjukan = isAdminOwner(user) || isKepalaToko(user);

    var html = '';
    html += '<div class="mutasi-toolbar">';
    html += '  <div class="mutasi-filter">';
    html += '    <label>Status';
    html += '      <select id="mutasi-filter-status">';
    html += '        <option value="SEMUA">Semua</option>';
    html += '        <option value="MENUNGGU">MENUNGGU</option>';
    html += '        <option value="AKTIF">AKTIF</option>';
    html += '        <option value="SELESAI">SELESAI</option>';
    html += '        <option value="BATAL">BATAL</option>';
    html += '      </select>';
    html += '    </label>';
    html += '    <label>Berdasarkan';
    html += '      <select id="mutasi-filter-mode">';
    html += '        <option value="tanggal_ajuan">Tanggal Ajuan</option>';
    html += '        <option value="tanggal_mulai">Tanggal Mulai</option>';
    html += '      </select>';
    html += '    </label>';
    html += '    <label>Dari';
    html += '      <input type="date" id="mutasi-filter-dari" value="' + escapeHtml(state.filter.tanggalDari) + '">';
    html += '    </label>';
    html += '    <label>Sampai';
    html += '      <input type="date" id="mutasi-filter-sampai" value="' + escapeHtml(state.filter.tanggalSampai) + '">';
    html += '    </label>';
    html += '    <button type="button" id="mutasi-btn-filter" class="btn btn-primary">Terapkan</button>';
    html += '  </div>';
    if (bolehAjukan) {
      html += '  <div class="mutasi-aksi-top">';
      html += '    <button type="button" id="mutasi-btn-ajukan" class="btn btn-success">+ Ajukan Mutasi</button>';
      html += '  </div>';
    }
    html += '</div>';
    html += '<div id="mutasi-list" class="mutasi-list"></div>';
    html += '<div id="mutasi-loadmore-wrap" class="mutasi-loadmore-wrap"></div>';

    state.container.innerHTML = html;

    // set nilai filter
    var selStatus = document.getElementById('mutasi-filter-status');
    if (selStatus) selStatus.value = state.filter.status;
    var selMode = document.getElementById('mutasi-filter-mode');
    if (selMode) selMode.value = state.filter.modeTanggal;

    // event
    var btnFilter = document.getElementById('mutasi-btn-filter');
    if (btnFilter) {
      btnFilter.addEventListener('click', function () {
        state.filter.status = document.getElementById('mutasi-filter-status').value;
        state.filter.modeTanggal = document.getElementById('mutasi-filter-mode').value;
        state.filter.tanggalDari = document.getElementById('mutasi-filter-dari').value;
        state.filter.tanggalSampai = document.getElementById('mutasi-filter-sampai').value;
        state.page = 1;
        loadMutasi(state.filter);
      });
    }

    var btnAjukan = document.getElementById('mutasi-btn-ajukan');
    if (btnAjukan) {
      btnAjukan.addEventListener('click', function () {
        Mutasi.openFormAjukan();
      });
    }
  }

  /* ============================================================
     B. LOAD & FILTER DATA
     ============================================================ */
  Mutasi.loadMutasi = async function (filter) {
    if (!filter) filter = state.filter;
    state.filter = filter;

    var listEl = document.getElementById('mutasi-list');
    if (listEl) listEl.innerHTML = '<div class="mutasi-loading">Memuat data mutasi...</div>';

    var rows = [];
    try {
      rows = await Core.apiRead('mutasi');
    } catch (e) {
      console.error('[Mutasi] gagal baca sheet mutasi:', e);
      rows = [];
    }
    if (!Array.isArray(rows)) rows = [];

    var user = state.user;
    var role = getRole(user);
    var users = await ensureUsers();

    // filter role
    rows = rows.filter(function (r) {
      if (isAdminOwner(user)) return true;

      if (isKaryawan(user)) {
        var uidMe = user.id || user.user_id;
        return String(r.user_id) === String(uidMe);
      }

      if (isKepalaToko(user)) {
        var cabangSaya = user.cabang_id !== undefined ? user.cabang_id : user.cabang;
        var asal = String(r.cabang_asal_id);
        var tujuan = String(r.cabang_tujuan_id);
        var st = (r.status || '').toUpperCase();
        // mutasi yang diajukan cabangnya (asal cabang saya, semua status)
        if (asal === String(cabangSaya)) return true;
        // mutasi masuk untuk cabangnya (tujuan cabang saya, status MENUNGGU atau AKTIF)
        if (tujuan === String(cabangSaya) && (st === 'MENUNGGU' || st === 'AKTIF')) return true;
        return false;
      }

      return false;
    });

    // filter status
    if (filter.status && filter.status !== 'SEMUA') {
      rows = rows.filter(function (r) {
        return (r.status || '').toUpperCase() === filter.status;
      });
    }

    // filter tanggal
    if (filter.tanggalDari || filter.tanggalSampai) {
      var mode = filter.modeTanggal || 'tanggal_ajuan';
      var dari = filter.tanggalDari ? Core.normalisasiTanggal(filter.tanggalDari) : '';
      var sampai = filter.tanggalSampai ? Core.normalisasiTanggal(filter.tanggalSampai) : '';
      rows = rows.filter(function (r) {
        var tgl = Core.normalisasiTanggal(r[mode] || '');
        if (!tgl) return false;
        if (dari && tgl < dari) return false;
        if (sampai && tgl > sampai) return false;
        return true;
      });
    }

    // urutkan terbaru di atas
    rows.sort(function (a, b) {
      var ta = Core.normalisasiTanggal(a.tanggal_ajuan || a.created_at || '');
      var tb = Core.normalisasiTanggal(b.tanggal_ajuan || b.created_at || '');
      if (ta < tb) return 1;
      if (ta > tb) return -1;
      return 0;
    });

    state.data = rows;
    renderMutasi(rows, user);
  };

  /* ============================================================
     C. RENDER LIST CARD
     ============================================================ */
  function badgeStatus(status) {
    var st = (status || '').toUpperCase();
    var cls = 'badge';
    if (st === 'MENUNGGU') cls += ' badge-kuning';
    else if (st === 'AKTIF') cls += ' badge-biru';
    else if (st === 'SELESAI') cls += ' badge-hijau';
    else if (st === 'BATAL') cls += ' badge-merah';
    else cls += ' badge-abu';
    return '<span class="' + cls + '">' + escapeHtml(st || '-') + '</span>';
  }

  function isPerluDiselesaikan(r) {
    var st = (r.status || '').toUpperCase();
    if (st !== 'AKTIF') return false;
    if ((r.jenis || '').toUpperCase() !== 'SEMENTARA') return false;
    if (!r.tanggal_selesai) return false;
    var hariIni = todayStr();
    var tglSelesai = Core.normalisasiTanggal(r.tanggal_selesai);
    return tglSelesai && tglSelesai < hariIni;
  }

  function tombolAksi(r, user) {
    var role = getRole(user);
    var st = (r.status || '').toUpperCase();
    var cabangSaya = user.cabang_id !== undefined ? user.cabang_id : user.cabang;
    var asal = String(r.cabang_asal_id);
    var tujuan = String(r.cabang_tujuan_id);
    var html = '';

    if (isAdminOwner(user)) {
      if (st === 'MENUNGGU') {
        html += '<button type="button" class="btn btn-primary btn-sm" data-aksi="terima" data-id="' + escapeHtml(r.id) + '">Terima</button> ';
        html += '<button type="button" class="btn btn-danger btn-sm" data-aksi="batal" data-id="' + escapeHtml(r.id) + '">Batalkan</button>';
      } else if (st === 'AKTIF') {
        html += '<button type="button" class="btn btn-success btn-sm" data-aksi="selesai" data-id="' + escapeHtml(r.id) + '">Selesaikan</button> ';
        html += '<button type="button" class="btn btn-danger btn-sm" data-aksi="batal" data-id="' + escapeHtml(r.id) + '">Batalkan</button>';
      }
      return html;
    }

    if (isKepalaToko(user)) {
      if (st === 'MENUNGGU' && tujuan === String(cabangSaya)) {
        html += '<button type="button" class="btn btn-primary btn-sm" data-aksi="terima" data-id="' + escapeHtml(r.id) + '">Terima</button> ';
      }
      if (st === 'MENUNGGU' && asal === String(cabangSaya)) {
        html += '<button type="button" class="btn btn-danger btn-sm" data-aksi="batal" data-id="' + escapeHtml(r.id) + '">Batalkan</button> ';
      }
      if (st === 'AKTIF' && asal === String(cabangSaya)) {
        html += '<button type="button" class="btn btn-success btn-sm" data-aksi="selesai" data-id="' + escapeHtml(r.id) + '">Selesaikan</button> ';
      }
      return html;
    }

    // KARYAWAN: tidak ada tombol
    return html;
  }

  Mutasi.renderMutasi = function (data, user) {
    user = user || state.user;
    var listEl = document.getElementById('mutasi-list');
    var loadWrap = document.getElementById('mutasi-loadmore-wrap');
    if (!listEl) return;

    var users = state.karyawanCache || [];
    var cabang = state.cabangCache || [];
    var total = data.length;
    var batas = state.page * state.perPage;
    var tampil = data.slice(0, batas);

    if (total === 0) {
      listEl.innerHTML = '<div class="mutasi-empty">Belum ada mutasi</div>';
      if (loadWrap) loadWrap.innerHTML = '';
      return;
    }

    var html = '';
    for (var i = 0; i < tampil.length; i++) {
      var r = tampil[i];
      var st = (r.status || '').toUpperCase();
      var jenis = (r.jenis || '').toUpperCase();
      var perlu = isPerluDiselesaikan(r);

      html += '<div class="mutasi-card" data-id="' + escapeHtml(r.id) + '">';
      html += '  <div class="mutasi-card-head">';
      html += '    <div class="mutasi-card-title">' + escapeHtml(namaKaryawan(r.user_id, users)) + '</div>';
      html += '    <div class="mutasi-card-badges">';
      html += '      ' + badgeStatus(st);
      html += '      ' + (jenis === 'MENETAP'
        ? '<span class="badge badge-abu">MENETAP</span>'
        : '<span class="badge badge-abu">SEMENTARA</span>');
      if (perlu) html += '      <span class="badge badge-merah">Perlu Diselesaikan</span>';
      html += '    </div>';
      html += '  </div>';

      html += '  <div class="mutasi-card-body">';
      html += '    <div class="mutasi-row"><span class="mutasi-label">Cabang</span><span class="mutasi-val">' +
        escapeHtml(namaCabang(r.cabang_asal_id, cabang)) + ' &rarr; ' +
        escapeHtml(namaCabang(r.cabang_tujuan_id, cabang)) + '</span></div>';
      html += '    <div class="mutasi-row"><span class="mutasi-label">Tanggal Ajuan</span><span class="mutasi-val">' +
        escapeHtml(Core.normalisasiTanggal(r.tanggal_ajuan || '') || '-') + '</span></div>';
      html += '    <div class="mutasi-row"><span class="mutasi-label">Mulai–Selesai</span><span class="mutasi-val">' +
        escapeHtml(Core.normalisasiTanggal(r.tanggal_mulai || '') || '-') + ' &ndash; ' +
        escapeHtml(r.tanggal_selesai ? Core.normalisasiTanggal(r.tanggal_selesai) : '-') + '</span></div>';
      html += '    <div class="mutasi-row"><span class="mutasi-label">Diajukan oleh</span><span class="mutasi-val">' +
        escapeHtml(namaKaryawan(r.diajukan_oleh, users)) + '</span></div>';
      html += '    <div class="mutasi-row"><span class="mutasi-label">Diterima oleh</span><span class="mutasi-val">' +
        escapeHtml(r.diterima_oleh ? namaKaryawan(r.diterima_oleh, users) : '-') + '</span></div>';
      if (r.catatan) {
        html += '    <div class="mutasi-row"><span class="mutasi-label">Catatan</span><span class="mutasi-val">' +
          escapeHtml(r.catatan) + '</span></div>';
      }
      html += '  </div>';

      var aksi = tombolAksi(r, user);
      if (aksi) {
        html += '  <div class="mutasi-card-actions">' + aksi + '</div>';
      }
      html += '</div>';
    }

    listEl.innerHTML = html;

    // load more
    if (loadWrap) {
      if (total > batas) {
        loadWrap.innerHTML = '<button type="button" id="mutasi-btn-loadmore" class="btn btn-outline">Muat lebih banyak (' +
          (total - batas) + ')</button>';
        var btn = document.getElementById('mutasi-btn-loadmore');
        if (btn) {
          btn.addEventListener('click', function () {
            state.page += 1;
            renderMutasi(state.data, state.user);
          });
        }
      } else {
        loadWrap.innerHTML = '';
      }
    }

    // delegasi aksi
    listEl.querySelectorAll('button[data-aksi]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var aksi = btn.getAttribute('data-aksi');
        var id = btn.getAttribute('data-id');
        if (aksi === 'terima') Mutasi.terimaMutasi(id);
        else if (aksi === 'selesai') Mutasi.selesaikanMutasi(id);
        else if (aksi === 'batal') Mutasi.batalkanMutasi(id);
      });
    });
  };

  /* ============================================================
     D. FORM PENGAJUAN
     ============================================================ */
  Mutasi.openFormAjukan = async function () {
    var user = state.user;
    if (!isAdminOwner(user) && !isKepalaToko(user)) {
      Core.showToast('Anda tidak berhak mengajukan mutasi', 'error');
      return;
    }

    await ensureCabang();
    await ensureUsers(true);
    var cabangList = state.cabangCache || [];
    var users = state.karyawanCache || [];

    var cabangSaya = user.cabang_id !== undefined ? user.cabang_id : user.cabang;
    var karyawanList = isAdminOwner(user)
      ? users.filter(function (u) {
          var aktif = u.aktif === undefined ? true : !(u.aktif === false || u.aktif === 'FALSE' || u.aktif === '0' || u.aktif === 0);
          return aktif;
        })
      : getKaryawanByCabang(cabangSaya, users);

    // cabang tujuan = selain cabang asal karyawan (default: selain cabang saya)
    var cabangTujuanList = cabangList.filter(function (c) {
      var cid = c.id || c.cabang_id;
      return String(cid) !== String(cabangSaya);
    });

    var optKaryawan = '<option value="">-- Pilih Karyawan --</option>';
    karyawanList.forEach(function (u) {
      var uidv = u.id || u.user_id;
      var cid = u.cabang_id !== undefined ? u.cabang_id : u.cabang;
      optKaryawan += '<option value="' + escapeHtml(uidv) + '" data-cabang="' + escapeHtml(cid) + '">' +
        escapeHtml(u.nama || u.nama_lengkap || u.username || uidv) +
        ' (' + escapeHtml(namaCabang(cid, cabangList)) + ')</option>';
    });

    var optCabang = '<option value="">-- Pilih Cabang Tujuan --</option>';
    cabangTujuanList.forEach(function (c) {
      var cid = c.id || c.cabang_id;
      var kt = getKepalaTokoCabang(cid, users);
      var ktNama = kt ? (kt.nama || kt.username || '') : '';
      optCabang += '<option value="' + escapeHtml(cid) + '" data-kt="' + escapeHtml(ktNama) + '">' +
        escapeHtml(c.nama || c.nama_cabang || cid) + '</option>';
    });

    var modalHtml = '';
    modalHtml += '<div class="modal-overlay" id="mutasi-modal">';
    modalHtml += '  <div class="modal-box">';
    modalHtml += '    <div class="modal-head">';
    modalHtml += '      <h3>Ajukan Mutasi</h3>';
    modalHtml += '      <button type="button" class="modal-close" id="mutasi-modal-close">&times;</button>';
    modalHtml += '    </div>';
    modalHtml += '    <div class="modal-body">';
    modalHtml += '      <div class="form-group"><label>Karyawan *</label><select id="mutasi-f-karyawan">' + optKaryawan + '</select></div>';
    modalHtml += '      <div class="form-group"><label>Cabang Tujuan *</label><select id="mutasi-f-cabang">' + optCabang + '</select></div>';
    modalHtml += '      <div class="form-group"><label>Kepala Toko Tujuan</label><input type="text" id="mutasi-f-kt" readonly placeholder="Otomatis"></div>';
    modalHtml += '      <div class="form-group"><label>Jenis Mutasi *</label><select id="mutasi-f-jenis"><option value="SEMENTARA">SEMENTARA</option><option value="MENETAP">MENETAP</option></select></div>';
    modalHtml += '      <div class="form-group"><label>Tanggal Mulai *</label><input type="date" id="mutasi-f-mulai" value="' + escapeHtml(todayStr()) + '"></div>';
    modalHtml += '      <div class="form-group" id="mutasi-grp-selesai"><label>Tanggal Selesai (wajib untuk SEMENTARA)</label><input type="date" id="mutasi-f-selesai"></div>';
    modalHtml += '      <div class="form-group"><label>Catatan/Alasan</label><textarea id="mutasi-f-catatan" rows="2"></textarea></div>';
    modalHtml += '    </div>';
    modalHtml += '    <div class="modal-foot">';
    modalHtml += '      <button type="button" class="btn btn-outline" id="mutasi-modal-cancel">Batal</button>';
    modalHtml += '      <button type="button" class="btn btn-primary" id="mutasi-modal-save">Simpan</button>';
    modalHtml += '    </div>';
    modalHtml += '  </div>';
    modalHtml += '</div>';

    // hapus modal lama jika ada
    var old = document.getElementById('mutasi-modal');
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var wrap = document.createElement('div');
    wrap.innerHTML = modalHtml;
    document.body.appendChild(wrap.firstChild);

    state.modalEl = document.getElementById('mutasi-modal');
    state.modalOpen = true;
    if (window.Auth && typeof Auth.setModalTerbuka === 'function') {
      Auth.setModalTerbuka(true);
    }

    // event tutup
    var btnClose = document.getElementById('mutasi-modal-close');
    var btnCancel = document.getElementById('mutasi-modal-cancel');
    if (btnClose) btnClose.addEventListener('click', closeFormAjukan);
    if (btnCancel) btnCancel.addEventListener('click', closeFormAjukan);

    // event cabang tujuan -> tampil KT
    var selCabang = document.getElementById('mutasi-f-cabang');
    if (selCabang) {
      selCabang.addEventListener('change', function () {
        var opt = selCabang.options[selCabang.selectedIndex];
        var kt = opt ? (opt.getAttribute('data-kt') || '') : '';
        var inp = document.getElementById('mutasi-f-kt');
        if (inp) inp.value = kt || '-';
      });
    }

    // event karyawan -> jika admin, sesuaikan cabang tujuan (exclude cabang karyawan)
    var selKaryawan = document.getElementById('mutasi-f-karyawan');
    if (selKaryawan && isAdminOwner(user)) {
      selKaryawan.addEventListener('change', function () {
        var opt = selKaryawan.options[selKaryawan.selectedIndex];
        var cidKaryawan = opt ? opt.getAttribute('data-cabang') : '';
        var selC = document.getElementById('mutasi-f-cabang');
        if (!selC) return;
        // rebuild opsi cabang tujuan
        var baru = '<option value="">-- Pilih Cabang Tujuan --</option>';
        cabangList.forEach(function (c) {
          var cid = c.id || c.cabang_id;
          if (String(cid) === String(cidKaryawan)) return;
          var kt = getKepalaTokoCabang(cid, users);
          var ktNama = kt ? (kt.nama || kt.username || '') : '';
          baru += '<option value="' + escapeHtml(cid) + '" data-kt="' + escapeHtml(ktNama) + '">' +
            escapeHtml(c.nama || c.nama_cabang || cid) + '</option>';
        });
        selC.innerHTML = baru;
        var inp = document.getElementById('mutasi-f-kt');
        if (inp) inp.value = '';
      });
    }

    // event jenis -> toggle tanggal selesai
    var selJenis = document.getElementById('mutasi-f-jenis');
    if (selJenis) {
      selJenis.addEventListener('change', function () {
        var grp = document.getElementById('mutasi-grp-selesai');
        if (grp) grp.style.display = selJenis.value === 'SEMENTARA' ? '' : 'none';
      });
    }

    // save
    var btnSave = document.getElementById('mutasi-modal-save');
    if (btnSave) btnSave.addEventListener('click', Mutasi.ajukanMutasi);
  };

  function closeFormAjukan() {
    var m = document.getElementById('mutasi-modal');
    if (m && m.parentNode) m.parentNode.removeChild(m);
    state.modalEl = null;
    state.modalOpen = false;
    if (window.Auth && typeof Auth.setModalTerbuka === 'function') {
      Auth.setModalTerbuka(false);
    }
  }

  /* ---------- AJUKAN MUTASI ---------- */
  Mutasi.ajukanMutasi = async function () {
    var user = state.user;
    var karyawanId = (document.getElementById('mutasi-f-karyawan') || {}).value;
    var cabangTujuanId = (document.getElementById('mutasi-f-cabang') || {}).value;
    var jenis = ((document.getElementById('mutasi-f-jenis') || {}).value || '').toUpperCase();
    var tglMulai = (document.getElementById('mutasi-f-mulai') || {}).value;
    var tglSelesai = (document.getElementById('mutasi-f-selesai') || {}).value;
    var catatan = (document.getElementById('mutasi-f-catatan') || {}).value || '';

    if (!karyawanId) return Core.showToast('Pilih karyawan terlebih dahulu', 'error');
    if (!cabangTujuanId) return Core.showToast('Pilih cabang tujuan', 'error');
    if (jenis !== 'SEMENTARA' && jenis !== 'MENETAP') return Core.showToast('Jenis mutasi tidak valid', 'error');
    if (!tglMulai) return Core.showToast('Tanggal mulai wajib diisi', 'error');
    if (jenis === 'SEMENTARA' && !tglSelesai) return Core.showToast('Tanggal selesai wajib untuk mutasi SEMENTARA', 'error');

    tglMulai = Core.normalisasiTanggal(tglMulai);
    if (tglSelesai) tglSelesai = Core.normalisasiTanggal(tglSelesai);
    if (tglSelesai && tglSelesai < tglMulai) {
      return Core.showToast('Tanggal selesai tidak boleh sebelum tanggal mulai', 'error');
    }

    var users = await ensureUsers();
    var karyawan = cariUser(karyawanId, users);
    if (!karyawan) return Core.showToast('Karyawan tidak ditemukan', 'error');

    var cabangAsal = karyawan.cabang_id !== undefined ? karyawan.cabang_id : karyawan.cabang;
    var cabangSaya = user.cabang_id !== undefined ? user.cabang_id : user.cabang;

    // validasi karyawan aktif
    var aktif = karyawan.aktif === undefined ? true : !(karyawan.aktif === false || karyawan.aktif === 'FALSE' || karyawan.aktif === '0' || karyawan.aktif === 0);
    if (!aktif) return Core.showToast('Karyawan tidak aktif', 'error');

    // KT hanya boleh karyawan cabangnya
    if (isKepalaToko(user) && String(cabangAsal) !== String(cabangSaya)) {
      return Core.showToast('Karyawan bukan dari cabang Anda', 'error');
    }

    // tujuan tidak boleh sama dengan asal
    if (String(cabangTujuanId) === String(cabangAsal)) {
      return Core.showToast('Cabang tujuan tidak boleh sama dengan cabang asal', 'error');
    }

    // anti double: cek mutasi MENUNGGU/AKTIF untuk karyawan ini
    var existing = [];
    try {
      existing = await Core.apiRead('mutasi');
    } catch (e) {
      existing = [];
    }
    if (!Array.isArray(existing)) existing = [];
    var double = existing.some(function (r) {
      var st = (r.status || '').toUpperCase();
      return String(r.user_id) === String(karyawanId) && (st === 'MENUNGGU' || st === 'AKTIF');
    });
    if (double) {
      return Core.showToast('Karyawan masih memiliki mutasi MENUNGGU/AKTIF', 'error');
    }

    var id = uid('MUT');
    var payload = {
      id: id,
      tanggal_ajuan: nowIso(),
      user_id: karyawanId,
      cabang_asal_id: cabangAsal,
      cabang_tujuan_id: cabangTujuanId,
      jenis: jenis,
      tanggal_mulai: tglMulai,
      tanggal_selesai: tglSelesai || '',
      status: 'MENUNGGU',
      diajukan_oleh: user.id || user.user_id,
      diterima_oleh: '',
      catatan: catatan,
      created_at: nowIso(),
      updated_at: nowIso()
    };

    try {
      await Core.apiInsert('mutasi', payload);
    } catch (e) {
      console.error('[Mutasi] gagal insert:', e);
      return Core.showToast('Gagal menyimpan pengajuan mutasi', 'error');
    }

    await catatLog('MUTASI_AJUAN', 'Pengajuan mutasi ' + jenis + ' untuk ' + namaKaryawan(karyawanId, users), 'KUNING', id);

    closeFormAjukan();
    Core.showToast('Pengajuan mutasi berhasil disimpan', 'success');
    await loadMutasi(state.filter);
  };

  /* ============================================================
     E. TERIMA MUTASI
     ============================================================ */
  Mutasi.terimaMutasi = async function (id) {
    var user = state.user;
    var rows = [];
    try {
      rows = await Core.apiRead('mutasi');
    } catch (e) { rows = []; }
    if (!Array.isArray(rows)) rows = [];

    var mut = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === String(id)) { mut = rows[i]; break; }
    }
    if (!mut) return Core.showToast('Mutasi tidak ditemukan', 'error');

    var st = (mut.status || '').toUpperCase();
    if (st !== 'MENUNGGU') return Core.showToast('Mutasi tidak dalam status MENUNGGU', 'error');

    var cabangSaya = user.cabang_id !== undefined ? user.cabang_id : user.cabang;
    if (!isAdminOwner(user)) {
      if (!isKepalaToko(user) || String(mut.cabang_tujuan_id) !== String(cabangSaya)) {
        return Core.showToast('Anda tidak berhak menerima mutasi ini', 'error');
      }
    }

    var users = await ensureUsers();
    var jenis = (mut.jenis || '').toUpperCase();

    // update status ke AKTIF + diterima_oleh
    var update = {
      status: 'AKTIF',
      diterima_oleh: user.id || user.user_id,
      updated_at: nowIso()
    };

    try {
      await Core.apiUpdate('mutasi', id, update);
    } catch (e) {
      console.error('[Mutasi] gagal update terima:', e);
      return Core.showToast('Gagal menerima mutasi', 'error');
    }

    await catatLog('MUTASI_TERIMA', 'Penerimaan mutasi ' + jenis + ' untuk ' + namaKaryawan(mut.user_id, users), 'KUNING', id);

    // Jika MENETAP dan tanggal_mulai <= hari ini -> pindah cabang & selesai
    if (jenis === 'MENETAP') {
      var hariIni = todayStr();
      var tglMulai = Core.normalisasiTanggal(mut.tanggal_mulai || '');
      if (!tglMulai || tglMulai <= hariIni) {
        await pindahCabangDanSelesai(mut, user, users);
      }
    }

    Core.showToast('Mutasi diterima', 'success');
    await loadMutasi(state.filter);
  };

  async function pindahCabangDanSelesai(mut, user, users) {
    // update users.cabang_id -> cabang_tujuan_id
    try {
      await Core.apiUpdate('users', mut.user_id, { cabang_id: mut.cabang_tujuan_id });
      if (typeof Core.clearCache === 'function') Core.clearCache();
    } catch (e) {
      console.error('[Mutasi] gagal pindah cabang:', e);
    }

    try {
      await Core.apiUpdate('mutasi', mut.id, {
        status: 'SELESAI',
        updated_at: nowIso()
      });
    } catch (e) {
      console.error('[Mutasi] gagal set SELESAI:', e);
    }

    var cabangList = state.cabangCache || [];
    await catatLog('MUTASI_SELESAI',
      'Pindah menetap ke cabang ' + namaCabang(mut.cabang_tujuan_id, cabangList) +
      ' untuk ' + namaKaryawan(mut.user_id, users),
      'HIJAU', mut.id);
  }

  /* ============================================================
     F. SELESAIKAN MUTASI SEMENTARA
     ============================================================ */
  Mutasi.selesaikanMutasi = async function (id) {
    var user = state.user;
    var rows = [];
    try { rows = await Core.apiRead('mutasi'); } catch (e) { rows = []; }
    if (!Array.isArray(rows)) rows = [];

    var mut = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === String(id)) { mut = rows[i]; break; }
    }
    if (!mut) return Core.showToast('Mutasi tidak ditemukan', 'error');

    var st = (mut.status || '').toUpperCase();
    if (st !== 'AKTIF') return Core.showToast('Mutasi tidak dalam status AKTIF', 'error');

    var cabangSaya = user.cabang_id !== undefined ? user.cabang_id : user.cabang;
    if (!isAdminOwner(user)) {
      if (!isKepalaToko(user) || String(mut.cabang_asal_id) !== String(cabangSaya)) {
        return Core.showToast('Anda tidak berhak menyelesaikan mutasi ini', 'error');
      }
    }

    try {
      await Core.apiUpdate('mutasi', id, {
        status: 'SELESAI',
        updated_at: nowIso()
      });
    } catch (e) {
      console.error('[Mutasi] gagal selesaikan:', e);
      return Core.showToast('Gagal menyelesaikan mutasi', 'error');
    }

    var users = await ensureUsers();
    await catatLog('MUTASI_SELESAI',
      'Penyelesaian mutasi SEMENTARA untuk ' + namaKaryawan(mut.user_id, users),
      'HIJAU', id);

    Core.showToast('Mutasi diselesaikan', 'success');
    await loadMutasi(state.filter);
  };

  /* ============================================================
     G. BATALKAN MUTASI
     ============================================================ */
  Mutasi.batalkanMutasi = async function (id) {
    var user = state.user;
    var rows = [];
    try { rows = await Core.apiRead('mutasi'); } catch (e) { rows = []; }
    if (!Array.isArray(rows)) rows = [];

    var mut = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === String(id)) { mut = rows[i]; break; }
    }
    if (!mut) return Core.showToast('Mutasi tidak ditemukan', 'error');

    var st = (mut.status || '').toUpperCase();
    if (st === 'SELESAI' || st === 'BATAL') {
      return Core.showToast('Mutasi tidak dapat dibatalkan', 'error');
    }

    var cabangSaya = user.cabang_id !== undefined ? user.cabang_id : user.cabang;
    if (!isAdminOwner(user)) {
      // KT asal hanya boleh batalkan saat MENUNGGU
      if (!isKepalaToko(user) || String(mut.cabang_asal_id) !== String(cabangSaya) || st !== 'MENUNGGU') {
        return Core.showToast('Anda tidak berhak membatalkan mutasi ini', 'error');
      }
    }

    var konfirmasi = await Core.showConfirm('Batalkan mutasi ini?');
    if (!konfirmasi) return;

    try {
      await Core.apiUpdate('mutasi', id, {
        status: 'BATAL',
        updated_at: nowIso()
      });
    } catch (e) {
      console.error('[Mutasi] gagal batalkan:', e);
      return Core.showToast('Gagal membatalkan mutasi', 'error');
    }

    var users = await ensureUsers();
    await catatLog('MUTASI_BATAL',
      'Pembatalan mutasi untuk ' + namaKaryawan(mut.user_id, users),
      'MERAH', id);

    Core.showToast('Mutasi dibatalkan', 'success');
    await loadMutasi(state.filter);
  };

  /* ---------- EXPORT GLOBAL ---------- */
  window.Mutasi = Mutasi;
  window.initMutasi = Mutasi.initMutasi;

})();
