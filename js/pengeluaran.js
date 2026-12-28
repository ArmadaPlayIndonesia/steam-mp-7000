/* ============================================================
   js/pengeluaran.js — Modul Pengeluaran (Steam MP 7000)
   Hanya untuk OWNER & ADMIN.
   ============================================================ */

(function () {
  'use strict';

  // ---------- State lokal ----------
  var _pengeluaranState = {
    user: null,
    container: null,
    filter: {
      cabang_id: '',
      tanggal: ''
    },
    data: [],
    limit: 20,
    allData: [],
    cabangList: []
  };

  var KATEGORI_LIST = [
    'Beras', 'Kopi', 'Kanebo', 'Lap', 'Sikat', 'Sabun', 'Galon',
    'Pembayaran Wifi', 'Lainnya'
  ];

  var SATUAN_LIST = ['pcs', 'kg', 'liter', 'botol', 'pack', 'lainnya'];

  // ---------- Helper: ambil container ----------
  function _getContainer() {
    return document.getElementById('tab-pengeluaran');
  }

  // ---------- Helper: cek hak akses ----------
  function _bolehAkses(user) {
    if (!user) return false;
    var role = (user.role || '').toUpperCase();
    return role === 'OWNER' || role === 'ADMIN';
  }

  // ---------- Helper: tanggal hari ini (ISO lokal) ----------
  function _hariIni() {
    if (Core && typeof Core.tanggalLokalISO === 'function') {
      return Core.tanggalLokalISO();
    }
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  // ---------- Helper: normalisasi tanggal ----------
  function _normTanggal(tgl) {
    if (Core && typeof Core.normalisasiTanggal === 'function') {
      return Core.normalisasiTanggal(tgl);
    }
    return tgl || '';
  }

  // ---------- Helper: format rupiah ----------
  function _rupiah(n) {
    if (Core && typeof Core.formatRupiah === 'function') {
      return Core.formatRupiah(n);
    }
    var num = Number(n) || 0;
    return 'Rp ' + num.toLocaleString('id-ID');
  }

  // ---------- Helper: parse angka ribuan ----------
  function _parseAngka(val) {
    if (Core && typeof Core.parseAngkaRibuan === 'function') {
      return Core.parseAngkaRibuan(val);
    }
    if (typeof val === 'number') return val;
    var s = String(val || '').replace(/[^\d,-]/g, '').replace(/\./g, '').replace(',', '.');
    return parseFloat(s) || 0;
  }

  // ---------- Helper: toast ----------
  function _toast(msg, tipe) {
    if (Core && typeof Core.showToast === 'function') {
      Core.showToast(msg, tipe || 'info');
    } else {
      console.log('[Toast]', msg);
    }
  }

  // ---------- Helper: konfirmasi ----------
  function _confirm(msg, cb) {
    if (Core && typeof Core.showConfirm === 'function') {
      Core.showConfirm(msg, cb);
    } else {
      if (window.confirm(msg)) cb();
    }
  }

  // ---------- Helper: modal terbuka/tertutup ----------
  function _setModal(open) {
    if (window.Auth && typeof Auth.setModalTerbuka === 'function') {
      Auth.setModalTerbuka(!!open);
    }
  }

  // ---------- Helper: id unik ----------
  function _genId(prefix) {
    return (prefix || 'PGL') + '_' + Date.now() + '_' +
      Math.random().toString(36).substr(2, 6).toUpperCase();
  }

  // ---------- Helper: ambil cabang dari cache Core ----------
  function _getCabangList() {
    try {
      if (Core && typeof Core.getCabang === 'function') {
        var c = Core.getCabang();
        if (Array.isArray(c)) return c;
        if (c && Array.isArray(c.data)) return c.data;
      }
    } catch (e) { /* ignore */ }
    return _pengeluaranState.cabangList || [];
  }

  // ---------- Helper: cari nama cabang ----------
  function _namaCabang(id) {
    var list = _getCabangList();
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var cid = c.id || c.cabang_id || c.kode;
      if (String(cid) === String(id)) {
        return c.nama || c.nama_cabang || c.label || String(id);
      }
    }
    return id ? String(id) : '-';
  }

  // ---------- Helper: build filter untuk apiRead ----------
  function _buildReadFilter(filter) {
    var f = {};
    if (filter && filter.tanggal) {
      f.tanggal = _normTanggal(filter.tanggal);
    }
    if (filter && filter.cabang_id) {
      f.cabang_id = filter.cabang_id;
    }
    return f;
  }

  // ============================================================
  // A. FUNGSI UTAMA
  // ============================================================

  /**
   * initPengeluaran(user): siapkan container #tab-pengeluaran.
   * Hanya OWNER & ADMIN.
   */
  function initPengeluaran(user) {
    _pengeluaranState.user = user || (window.Core && Core.getUserSession ? Core.getUserSession() : null);

    if (!_bolehAkses(_pengeluaranState.user)) {
      var cek = _getContainer();
      if (cek) {
        cek.innerHTML = '<div class="empty-state">Anda tidak memiliki akses ke menu Pengeluaran.</div>';
      }
      return;
    }

    var container = _getContainer();
    if (!container) return;
    _pengeluaranState.container = container;

    // default filter tanggal hari ini
    _pengeluaranState.filter.tanggal = _hariIni();
    _pengeluaranState.filter.cabang_id = '';
    _pengeluaranState.limit = 20;

    // siapkan kerangka UI
    _renderKerangka(container);

    // pasang event
    _pasangEvent();

    // load data
    loadPengeluaran(_pengeluaranState.filter);
  }

  /**
   * Render kerangka HTML tab pengeluaran (ringkasan + filter + daftar).
   */
  function _renderKerangka(container) {
    container.innerHTML =
      '<div class="pengeluaran-wrap">' +
        '<div class="pengeluaran-header">' +
          '<h2>Pengeluaran</h2>' +
          '<button type="button" id="btnTambahPengeluaran" class="btn btn-primary">+ Tambah Pengeluaran</button>' +
        '</div>' +

        '<div id="pengeluaranRingkasan" class="pengeluaran-ringkasan"></div>' +

        '<div class="pengeluaran-filter">' +
          '<div class="filter-item">' +
            '<label>Cabang</label>' +
            '<select id="filterPengeluaranCabang"></select>' +
          '</div>' +
          '<div class="filter-item">' +
            '<label>Tanggal</label>' +
            '<input type="date" id="filterPengeluaranTanggal" />' +
          '</div>' +
          '<div class="filter-item filter-actions">' +
            '<button type="button" id="btnPengeluaranHariIni" class="btn btn-sm">Hari Ini</button>' +
            '<button type="button" id="btnPengeluaranKemarin" class="btn btn-sm">Kemarin</button>' +
          '</div>' +
        '</div>' +

        '<div id="pengeluaranDaftar" class="pengeluaran-daftar"></div>' +

        '<div id="pengeluaranLoadMoreWrap" class="load-more-wrap"></div>' +
      '</div>';

    // isi dropdown cabang
    _isiDropdownCabang();
    // set nilai filter
    var selCabang = document.getElementById('filterPengeluaranCabang');
    if (selCabang) selCabang.value = _pengeluaranState.filter.cabang_id || '';
    var inpTanggal = document.getElementById('filterPengeluaranTanggal');
    if (inpTanggal) inpTanggal.value = _pengeluaranState.filter.tanggal || _hariIni();
  }

  /**
   * Isi dropdown cabang pada filter.
   */
  function _isiDropdownCabang() {
    var sel = document.getElementById('filterPengeluaranCabang');
    if (!sel) return;
    var list = _getCabangList();
    var html = '<option value="">Semua Cabang</option>';
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var cid = c.id || c.cabang_id || c.kode;
      var nama = c.nama || c.nama_cabang || c.label || cid;
      html += '<option value="' + _esc(String(cid)) + '">' + _esc(String(nama)) + '</option>';
    }
    sel.innerHTML = html;
  }

  /**
   * Pasang event listener pada elemen tab pengeluaran.
   */
  function _pasangEvent() {
    var btnTambah = document.getElementById('btnTambahPengeluaran');
    if (btnTambah) {
      btnTambah.onclick = function () {
        openFormPengeluaran();
      };
    }

    var selCabang = document.getElementById('filterPengeluaranCabang');
    if (selCabang) {
      selCabang.onchange = function () {
        _pengeluaranState.filter.cabang_id = selCabang.value || '';
        loadPengeluaran(_pengeluaranState.filter);
      };
    }

    var inpTanggal = document.getElementById('filterPengeluaranTanggal');
    if (inpTanggal) {
      inpTanggal.onchange = function () {
        _pengeluaranState.filter.tanggal = _normTanggal(inpTanggal.value) || _hariIni();
        loadPengeluaran(_pengeluaranState.filter);
      };
    }

    var btnHariIni = document.getElementById('btnPengeluaranHariIni');
    if (btnHariIni) {
      btnHariIni.onclick = function () {
        _pengeluaranState.filter.tanggal = _hariIni();
        var inp = document.getElementById('filterPengeluaranTanggal');
        if (inp) inp.value = _pengeluaranState.filter.tanggal;
        loadPengeluaran(_pengeluaranState.filter);
      };
    }

    var btnKemarin = document.getElementById('btnPengeluaranKemarin');
    if (btnKemarin) {
      btnKemarin.onclick = function () {
        var d = new Date();
        d.setDate(d.getDate() - 1);
        var m = String(d.getMonth() + 1).padStart(2, '0');
        var day = String(d.getDate()).padStart(2, '0');
        var tgl = d.getFullYear() + '-' + m + '-' + day;
        _pengeluaranState.filter.tanggal = tgl;
        var inp = document.getElementById('filterPengeluaranTanggal');
        if (inp) inp.value = tgl;
        loadPengeluaran(_pengeluaranState.filter);
      };
    }
  }

  /**
   * loadPengeluaran(filter): ambil data pengeluaran sesuai filter, render.
   */
  function loadPengeluaran(filter) {
    var container = _getContainer();
    if (!container) return;

    var daftarEl = document.getElementById('pengeluaranDaftar');
    if (daftarEl) {
      daftarEl.innerHTML = '<div class="loading">Memuat data pengeluaran...</div>';
    }

    var f = filter || _pengeluaranState.filter;
    var readFilter = _buildReadFilter(f);

    Core.apiRead('pengeluaran', readFilter)
      .then(function (res) {
        var data = _extractData(res);
        // filter tanggal & cabang di sisi klien juga (jaga-jaga)
        data = _filterLokal(data, f);
        // urutkan terbaru
        data.sort(function (a, b) {
          var ta = (a.tanggal || '') + ' ' + (a.created_at || '');
          var tb = (b.tanggal || '') + ' ' + (b.created_at || '');
          return tb.localeCompare(ta);
        });

        _pengeluaranState.allData = data;
        _pengeluaranState.data = data;
        _pengeluaranState.limit = 20;

        renderPengeluaran(data, _pengeluaranState.user);
        _renderRingkasan(f);
      })
      .catch(function (err) {
        console.error('[Pengeluaran] load error', err);
        if (daftarEl) {
          daftarEl.innerHTML = '<div class="empty-state">Gagal memuat pengeluaran.</div>';
        }
        _toast('Gagal memuat pengeluaran', 'error');
      });
  }

  /**
   * Ambil array data dari response API (bisa array langsung atau {data:[]}).
   */
  function _extractData(res) {
    if (!res) return [];
    if (Array.isArray(res)) return res;
    if (Array.isArray(res.data)) return res.data;
    if (res.data && Array.isArray(res.data.data)) return res.data.data;
    return [];
  }

  /**
   * Filter lokal berdasarkan tanggal & cabang.
   */
  function _filterLokal(data, filter) {
    if (!Array.isArray(data)) return [];
    var out = data;
    if (filter && filter.tanggal) {
      var t = _normTanggal(filter.tanggal);
      out = out.filter(function (d) {
        return _normTanggal(d.tanggal) === t;
      });
    }
    if (filter && filter.cabang_id) {
      out = out.filter(function (d) {
        return String(d.cabang_id) === String(filter.cabang_id);
      });
    }
    return out;
  }

  /**
   * renderPengeluaran(data, user): tampilkan ringkasan + daftar + aksi.
   */
  function renderPengeluaran(data, user) {
    var daftarEl = document.getElementById('pengeluaranDaftar');
    if (!daftarEl) return;

    if (!data || data.length === 0) {
      daftarEl.innerHTML = '<div class="empty-state">Belum ada pengeluaran</div>';
      _renderLoadMore(0, 0);
      return;
    }

    var limit = _pengeluaranState.limit || 20;
    var tampil = data.slice(0, limit);
    var bolehEdit = _bolehAkses(user);

    var html = '<table class="tabel-pengeluaran">' +
      '<thead><tr>' +
        '<th>Tanggal</th>' +
        '<th>Cabang</th>' +
        '<th>Kategori / Item</th>' +
        '<th>Jumlah</th>' +
        '<th>Harga Satuan</th>' +
        '<th>Total</th>' +
        '<th>Keterangan</th>' +
        (bolehEdit ? '<th>Aksi</th>' : '') +
      '</tr></thead><tbody>';

    for (var i = 0; i < tampil.length; i++) {
      var d = tampil[i];
      var id = d.id || d.row_id || '';
      var namaItem = d.nama_item || d.kategori || '-';
      var kategori = d.kategori || '-';
      var labelItem = (kategori && kategori !== namaItem)
        ? kategori + ' / ' + namaItem
        : namaItem;
      var jumlah = d.jumlah != null ? d.jumlah : '';
      var satuan = d.satuan || '';
      var hargaSatuan = Number(d.harga_satuan) || 0;
      var total = Number(d.total) || 0;
      var ket = d.keterangan || '';

      html += '<tr data-id="' + _esc(String(id)) + '">' +
        '<td>' + _esc(String(d.tanggal || '-')) + '</td>' +
        '<td>' + _esc(_namaCabang(d.cabang_id)) + '</td>' +
        '<td>' + _esc(String(labelItem)) + '</td>' +
        '<td>' + _esc(String(jumlah)) + ' ' + _esc(String(satuan)) + '</td>' +
        '<td>' + _rupiah(hargaSatuan) + '</td>' +
        '<td><strong>' + _rupiah(total) + '</strong></td>' +
        '<td>' + _esc(String(ket)) + '</td>' +
        (bolehEdit
          ? '<td class="aksi-cell">' +
              '<button type="button" class="btn btn-sm btn-edit-pengeluaran" data-id="' + _esc(String(id)) + '">Edit</button> ' +
              '<button type="button" class="btn btn-sm btn-danger btn-hapus-pengeluaran" data-id="' + _esc(String(id)) + '">Hapus</button>' +
            '</td>'
          : '') +
      '</tr>';
    }

    html += '</tbody></table>';
    daftarEl.innerHTML = html;

    // pasang event edit/hapus
    if (bolehEdit) {
      var btnEdits = daftarEl.querySelectorAll('.btn-edit-pengeluaran');
      for (var e = 0; e < btnEdits.length; e++) {
        btnEdits[e].onclick = function () {
          var id = this.getAttribute('data-id');
          var row = _cariDataById(id);
          if (row) editPengeluaran(id, row);
        };
      }
      var btnHapus = daftarEl.querySelectorAll('.btn-hapus-pengeluaran');
      for (var h = 0; h < btnHapus.length; h++) {
        btnHapus[h].onclick = function () {
          var id = this.getAttribute('data-id');
          hapusPengeluaran(id);
        };
      }
    }

    _renderLoadMore(tampil.length, data.length);
  }

  /**
   * Render tombol load more.
   */
  function _renderLoadMore(tampil, total) {
    var wrap = document.getElementById('pengeluaranLoadMoreWrap');
    if (!wrap) return;
    if (tampil < total) {
      wrap.innerHTML = '<button type="button" id="btnLoadMorePengeluaran" class="btn btn-sm">Muat Lebih Banyak (' + (total - tampil) + ')</button>';
      var btn = document.getElementById('btnLoadMorePengeluaran');
      if (btn) {
        btn.onclick = function () {
          _pengeluaranState.limit += 20;
          renderPengeluaran(_pengeluaranState.allData, _pengeluaranState.user);
        };
      }
    } else {
      wrap.innerHTML = '';
    }
  }

  /**
   * Cari data berdasarkan id di state.
   */
  function _cariDataById(id) {
    var arr = _pengeluaranState.allData || [];
    for (var i = 0; i < arr.length; i++) {
      var d = arr[i];
      if (String(d.id || d.row_id || '') === String(id)) return d;
    }
    return null;
  }

  // ============================================================
  // C. FORM TAMBAH / EDIT PENGELUARAN
  // ============================================================

  /**
   * openFormPengeluaran(): buka modal tambah pengeluaran.
   */
  function openFormPengeluaran() {
    _bukaModalForm(null);
  }

  /**
   * editPengeluaran(id, row): buka modal edit dengan data terisi.
   */
  function editPengeluaran(id, row) {
    if (!row) row = _cariDataById(id);
    if (!row) {
      _toast('Data pengeluaran tidak ditemukan', 'error');
      return;
    }
    _bukaModalForm(row);
  }

  /**
   * Buka modal form (tambah jika row null, edit jika ada).
   */
  function _bukaModalForm(row) {
    var isEdit = !!row;
    var modalId = 'modalFormPengeluaran';
    var lama = document.getElementById(modalId);
    if (lama) lama.parentNode.removeChild(lama);

    var listCabang = _getCabangList();
    var opsiCabang = '<option value="">-- Pilih Cabang --</option>';
    for (var i = 0; i < listCabang.length; i++) {
      var c = listCabang[i];
      var cid = c.id || c.cabang_id || c.kode;
      var nama = c.nama || c.nama_cabang || c.label || cid;
      opsiCabang += '<option value="' + _esc(String(cid)) + '"' +
        (row && String(row.cabang_id) === String(cid) ? ' selected' : '') +
        '>' + _esc(String(nama)) + '</option>';
    }

    var opsiKategori = '';
    for (var k = 0; k < KATEGORI_LIST.length; k++) {
      var kat = KATEGORI_LIST[k];
      opsiKategori += '<option value="' + _esc(kat) + '"' +
        (row && row.kategori === kat ? ' selected' : '') +
        '>' + _esc(kat) + '</option>';
    }

    var opsiSatuan = '';
    for (var s = 0; s < SATUAN_LIST.length; s++) {
      var sat = SATUAN_LIST[s];
      opsiSatuan += '<option value="' + _esc(sat) + '"' +
        (row && row.satuan === sat ? ' selected' : '') +
        '>' + _esc(sat) + '</option>';
    }

    var tanggalVal = row && row.tanggal ? _normTanggal(row.tanggal) : _hariIni();
    var kategoriVal = row && row.kategori ? row.kategori : 'Beras';
    var namaItemVal = row && row.nama_item ? row.nama_item : '';
    var jumlahVal = row && row.jumlah != null ? row.jumlah : '';
    var hargaVal = row && row.harga_satuan != null ? row.harga_satuan : '';
    var ketVal = row && row.keterangan ? row.keterangan : '';
    var totalVal = row && row.total != null ? row.total : 0;

    var showNamaItem = kategoriVal === 'Lainnya';

    var modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'modal-overlay';
    modal.innerHTML =
      '<div class="modal-box">' +
        '<div class="modal-header">' +
          '<h3>' + (isEdit ? 'Edit Pengeluaran' : 'Tambah Pengeluaran') + '</h3>' +
          '<button type="button" class="modal-close" id="btnTutupModalPengeluaran">&times;</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<form id="formPengeluaran">' +
            '<div class="form-group">' +
              '<label>Cabang <span class="wajib">*</span></label>' +
              '<select id="pglCabang" required>' + opsiCabang + '</select>' +
            '</div>' +
            '<div class="form-group">' +
              '<label>Tanggal <span class="wajib">*</span></label>' +
              '<input type="date" id="pglTanggal" value="' + _esc(tanggalVal) + '" required />' +
            '</div>' +
            '<div class="form-group">' +
              '<label>Kategori <span class="wajib">*</span></label>' +
              '<select id="pglKategori">' + opsiKategori + '</select>' +
            '</div>' +
            '<div class="form-group" id="pglNamaItemWrap" style="' + (showNamaItem ? '' : 'display:none;') + '">' +
              '<label>Nama Item (manual) <span class="wajib">*</span></label>' +
              '<input type="text" id="pglNamaItem" value="' + _esc(namaItemVal) + '" placeholder="Tulis nama item" />' +
            '</div>' +
            '<div class="form-group">' +
              '<label>Jumlah <span class="wajib">*</span></label>' +
              '<input type="number" id="pglJumlah" value="' + _esc(String(jumlahVal)) + '" min="0" step="any" required />' +
            '</div>' +
            '<div class="form-group">' +
              '<label>Satuan</label>' +
              '<select id="pglSatuan">' + opsiSatuan + '</select>' +
            '</div>' +
            '<div class="form-group">' +
              '<label>Harga Satuan <span class="wajib">*</span></label>' +
              '<input type="text" id="pglHargaSatuan" value="' + _esc(hargaVal ? String(hargaVal) : '') + '" placeholder="Contoh: 20.000 atau 20000" required />' +
            '</div>' +
            '<div class="form-group">' +
              '<label>Total</label>' +
              '<input type="text" id="pglTotal" value="' + _esc(_rupiah(totalVal)) + '" readonly />' +
            '</div>' +
            '<div class="form-group">' +
              '<label>Keterangan (opsional)</label>' +
              '<textarea id="pglKeterangan" rows="2">' + _esc(ketVal) + '</textarea>' +
            '</div>' +
            '<input type="hidden" id="pglEditId" value="' + (isEdit ? _esc(String(row.id || row.row_id || '')) : '') + '" />' +
          '</form>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn" id="btnBatalModalPengeluaran">Batal</button>' +
          '<button type="button" class="btn btn-primary" id="btnSimpanPengeluaran">Simpan</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);
    _setModal(true);

    // event kategori -> toggle nama_item
    var selKat = document.getElementById('pglKategori');
    var wrapNama = document.getElementById('pglNamaItemWrap');
    if (selKat) {
      selKat.onchange = function () {
        if (selKat.value === 'Lainnya') {
          if (wrapNama) wrapNama.style.display = '';
        } else {
          if (wrapNama) wrapNama.style.display = 'none';
        }
        _hitungTotalForm();
      };
    }

    // event jumlah & harga -> hitung total
    var inpJumlah = document.getElementById('pglJumlah');
    var inpHarga = document.getElementById('pglHargaSatuan');
    if (inpJumlah) inpJumlah.oninput = _hitungTotalForm;
    if (inpHarga) inpHarga.oninput = _hitungTotalForm;

    // tombol tutup / batal
    var btnTutup = document.getElementById('btnTutupModalPengeluaran');
    var btnBatal = document.getElementById('btnBatalModalPengeluaran');
    if (btnTutup) btnTutup.onclick = _tutupModalForm;
    if (btnBatal) btnBatal.onclick = _tutupModalForm;

    // tombol simpan
    var btnSimpan = document.getElementById('btnSimpanPengeluaran');
    if (btnSimpan) btnSimpan.onclick = simpanPengeluaran;

    _hitungTotalForm();
  }

  /**
   * Hitung total di form secara otomatis.
   */
  function _hitungTotalForm() {
    var inpJumlah = document.getElementById('pglJumlah');
    var inpHarga = document.getElementById('pglHargaSatuan');
    var inpTotal = document.getElementById('pglTotal');
    if (!inpJumlah || !inpHarga || !inpTotal) return;

    var jumlah = _parseAngka(inpJumlah.value);
    var harga = _parseAngka(inpHarga.value);
    var total = jumlah * harga;
    inpTotal.value = _rupiah(total);
  }

  /**
   * Tutup modal form.
   */
  function _tutupModalForm() {
    var modal = document.getElementById('modalFormPengeluaran');
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    _setModal(false);
  }

  /**
   * simpanPengeluaran(): validasi & insert/update ke sheet pengeluaran, catat log.
   */
  function simpanPengeluaran() {
    var cabangId = (document.getElementById('pglCabang') || {}).value || '';
    var tanggal = _normTanggal((document.getElementById('pglTanggal') || {}).value || '');
    var kategori = (document.getElementById('pglKategori') || {}).value || '';
    var namaItemInput = (document.getElementById('pglNamaItem') || {}).value || '';
    var jumlahRaw = (document.getElementById('pglJumlah') || {}).value || '';
    var satuan = (document.getElementById('pglSatuan') || {}).value || 'pcs';
    var hargaRaw = (document.getElementById('pglHargaSatuan') || {}).value || '';
    var keterangan = (document.getElementById('pglKeterangan') || {}).value || '';
    var editId = (document.getElementById('pglEditId') || {}).value || '';

    // validasi
    if (!cabangId) { _toast('Cabang wajib dipilih', 'error'); return; }
    if (!tanggal) { _toast('Tanggal wajib diisi', 'error'); return; }
    if (!kategori) { _toast('Kategori wajib dipilih', 'error'); return; }

    var namaItem;
    if (kategori === 'Lainnya') {
      namaItem = (namaItemInput || '').trim();
      if (!namaItem) { _toast('Nama item wajib diisi untuk kategori Lainnya', 'error'); return; }
    } else {
      namaItem = kategori;
    }

    var jumlah = _parseAngka(jumlahRaw);
    if (!jumlah || jumlah <= 0) { _toast('Jumlah harus lebih dari 0', 'error'); return; }

    var hargaSatuan = _parseAngka(hargaRaw);
    if (!hargaSatuan || hargaSatuan <= 0) { _toast('Harga satuan harus lebih dari 0', 'error'); return; }

    var total = jumlah * hargaSatuan;
    var user = _pengeluaranState.user || (window.Core && Core.getUserSession ? Core.getUserSession() : null);
    var userId = user && (user.id || user.user_id) ? (user.id || user.user_id) : '';
    var now = new Date().toISOString();

    var payload = {
      id: editId || _genId('PGL'),
      tanggal: tanggal,
      cabang_id: cabangId,
      kategori: kategori,
      nama_item: namaItem,
      jumlah: jumlah,
      satuan: satuan,
      harga_satuan: hargaSatuan,
      total: total,
      keterangan: keterangan,
      input_by: userId,
      created_at: now,
      updated_at: now
    };

    var btnSimpan = document.getElementById('btnSimpanPengeluaran');
    if (btnSimpan) { btnSimpan.disabled = true; btnSimpan.textContent = 'Menyimpan...'; }

    var aksi;
    if (editId) {
      aksi = Core.apiUpdate('pengeluaran', editId, payload);
    } else {
      aksi = Core.apiInsert('pengeluaran', payload);
    }

    aksi.then(function () {
      // catat log
      _catatLog(
        editId ? 'EDIT_PENGELUARAN' : 'TAMBAH_PENGELUARAN',
        editId ? 'KUNING' : 'HIJAU',
        (editId ? 'Edit' : 'Tambah') + ' pengeluaran: ' + namaItem + ' total ' + _rupiah(total)
      );

      _toast(editId ? 'Pengeluaran berhasil diperbarui' : 'Pengeluaran berhasil ditambahkan', 'success');
      _tutupModalForm();
      loadPengeluaran(_pengeluaranState.filter);
    }).catch(function (err) {
      console.error('[Pengeluaran] simpan error', err);
      _toast('Gagal menyimpan pengeluaran', 'error');
      if (btnSimpan) { btnSimpan.disabled = false; btnSimpan.textContent = 'Simpan'; }
    });
  }

  /**
   * hapusPengeluaran(id): konfirmasi → delete → catat log.
   */
  function hapusPengeluaran(id) {
    if (!id) return;
    var row = _cariDataById(id);
    var label = row ? (row.nama_item || row.kategori || id) : id;

    _confirm('Yakin ingin menghapus pengeluaran "' + label + '"?', function () {
      Core.apiDelete('pengeluaran', id)
        .then(function () {
          _catatLog('HAPUS_PENGELUARAN', 'MERAH', 'Hapus pengeluaran: ' + label);
          _toast('Pengeluaran berhasil dihapus', 'success');
          loadPengeluaran(_pengeluaranState.filter);
        })
        .catch(function (err) {
          console.error('[Pengeluaran] hapus error', err);
          _toast('Gagal menghapus pengeluaran', 'error');
        });
    });
  }

  /**
   * Catat log ke sheet log (jika Core.apiInsert tersedia).
   */
  function _catatLog(jenis, warna, pesan) {
    try {
      var user = _pengeluaranState.user || (window.Core && Core.getUserSession ? Core.getUserSession() : null);
      var userId = user && (user.id || user.user_id) ? (user.id || user.user_id) : '';
      var payload = {
        id: _genId('LOG'),
        waktu: new Date().toISOString(),
        user_id: userId,
        jenis: jenis,
        warna: warna,
        pesan: pesan
      };
      if (Core && typeof Core.apiInsert === 'function') {
        Core.apiInsert('log', payload).catch(function () { /* silent */ });
      }
    } catch (e) { /* silent */ }
  }

  // ============================================================
  // E. RINGKASAN
  // ============================================================

  /**
   * _renderRingkasan(filter): render ringkasan harian, bulanan, per cabang.
   */
  function _renderRingkasan(filter) {
    var el = document.getElementById('pengeluaranRingkasan');
    if (!el) return;

    var tanggal = (filter && filter.tanggal) ? _normTanggal(filter.tanggal) : _hariIni();
    var bulan = tanggal ? tanggal.substr(0, 7) : _hariIni().substr(0, 7);

    el.innerHTML = '<div class="loading">Menghitung ringkasan...</div>';

    Promise.all([
      hitungPengeluaranHarian(tanggal),
      hitungPengeluaranBulanan(bulan),
      hitungPengeluaranPerCabang(bulan)
    ]).then(function (hasil) {
      var harian = hasil[0] || 0;
      var bulanan = hasil[1] || 0;
      var perCabang = hasil[2] || [];

      var html =
        '<div class="ringkasan-cards">' +
          '<div class="ringkasan-card">' +
            '<div class="ringkasan-label">Pengeluaran Harian (' + _esc(tanggal) + ')</div>' +
            '<div class="ringkasan-value">' + _rupiah(harian) + '</div>' +
          '</div>' +
          '<div class="ringkasan-card">' +
            '<div class="ringkasan-label">Pengeluaran Bulanan (' + _esc(bulan) + ')</div>' +
            '<div class="ringkasan-value">' + _rupiah(bulanan) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="ringkasan-per-cabang">' +
          '<h4>Pengeluaran per Cabang (bulan ' + _esc(bulan) + ')</h4>';

      if (!perCabang || perCabang.length === 0) {
        html += '<div class="empty-state">Belum ada data per cabang.</div>';
      } else {
        html += '<ul class="per-cabang-list">';
        for (var i = 0; i < perCabang.length; i++) {
          var pc = perCabang[i];
          html += '<li class="per-cabang-item" data-cabang-id="' + _esc(String(pc.cabang_id)) + '">' +
            '<span class="per-cabang-nama">' + _esc(pc.nama || _namaCabang(pc.cabang_id)) + '</span>' +
            '<span class="per-cabang-total">' + _rupiah(pc.total) + '</span>' +
          '</li>';
        }
        html += '</ul>';
      }
      html += '</div>';

      el.innerHTML = html;

      // pasang event klik cabang -> tampilkan rincian
      var items = el.querySelectorAll('.per-cabang-item');
      for (var j = 0; j < items.length; j++) {
        items[j].onclick = function () {
          var cid = this.getAttribute('data-cabang-id');
          _tampilkanRincianCabang(cid, tanggal);
        };
      }
    }).catch(function (err) {
      console.error('[Pengeluaran] ringkasan error', err);
      el.innerHTML = '<div class="empty-state">Gagal menghitung ringkasan.</div>';
    });
  }

  /**
   * Tampilkan rincian pengeluaran cabang tertentu pada tanggal terpilih.
   */
  function _tampilkanRincianCabang(cabangId, tanggal) {
    var el = document.getElementById('pengeluaranRingkasan');
    if (!el) return;

    // set filter cabang & tanggal lalu reload daftar
    _pengeluaranState.filter.cabang_id = cabangId || '';
    _pengeluaranState.filter.tanggal = tanggal || _hariIni();

    var selCabang = document.getElementById('filterPengeluaranCabang');
    if (selCabang) selCabang.value = _pengeluaranState.filter.cabang_id;
    var inpTanggal = document.getElementById('filterPengeluaranTanggal');
    if (inpTanggal) inpTanggal.value = _pengeluaranState.filter.tanggal;

    loadPengeluaran(_pengeluaranState.filter);
  }

  // ============================================================
  // HITUNG PENGELUARAN (BEBERAPA FUNGSI)
  // ============================================================

  /**
   * hitungPengeluaranHarian(tanggal): total pengeluaran semua cabang untuk tanggal itu.
   * Mengembalikan Promise<Number>.
   */
  function hitungPengeluaranHarian(tanggal) {
    var tgl = _normTanggal(tanggal) || _hariIni();
    return Core.apiRead('pengeluaran', { tanggal: tgl })
      .then(function (res) {
        var data = _extractData(res);
        var total = 0;
        for (var i = 0; i < data.length; i++) {
          if (_normTanggal(data[i].tanggal) === tgl) {
            total += Number(data[i].total) || 0;
          }
        }
        return total;
      })
      .catch(function () { return 0; });
  }

  /**
   * hitungPengeluaranBulanan(bulan): total pengeluaran semua cabang bulan berjalan.
   * Parameter bulan format "YYYY-MM". Mengembalikan Promise<Number>.
   */
  function hitungPengeluaranBulanan(bulan) {
    var bln = bulan || _hariIni().substr(0, 7);
    return Core.apiRead('pengeluaran', { bulan: bln })
      .then(function (res) {
        var data = _extractData(res);
        var total = 0;
        for (var i = 0; i < data.length; i++) {
          var t = _normTanggal(data[i].tanggal) || '';
          if (t.substr(0, 7) === bln) {
            total += Number(data[i].total) || 0;
          }
        }
        return total;
      })
      .catch(function () { return 0; });
  }

  /**
   * hitungPengeluaranPerCabang(bulan): total pengeluaran per cabang bulan berjalan.
   * Mengembalikan Promise<Array<{cabang_id, nama, total}>>.
   */
  function hitungPengeluaranPerCabang(bulan) {
    var bln = bulan || _hariIni().substr(0, 7);
    return Core.apiRead('pengeluaran', { bulan: bln })
      .then(function (res) {
        var data = _extractData(res);
        var map = {};
        for (var i = 0; i < data.length; i++) {
          var d = data[i];
          var t = _normTanggal(d.tanggal) || '';
          if (t.substr(0, 7) !== bln) continue;
          var cid = String(d.cabang_id || '');
          if (!map[cid]) map[cid] = 0;
          map[cid] += Number(d.total) || 0;
        }
        var result = [];
        for (var key in map) {
          if (map.hasOwnProperty(key)) {
            result.push({
              cabang_id: key,
              nama: _namaCabang(key),
              total: map[key]
            });
          }
        }
        result.sort(function (a, b) { return b.total - a.total; });
        return result;
      })
      .catch(function () { return []; });
  }

  // ============================================================
  // F. DAMPAK KE OMSET/PENDAPATAN OWNER
  // ============================================================

  /**
   * totalPengeluaranHariIni(): angka murni total pengeluaran hari ini.
   * Mengembalikan Promise<Number>.
   */
  function totalPengeluaranHariIni() {
    return hitungPengeluaranHarian(_hariIni());
  }

  /**
   * totalPengeluaranBulanIni(): angka murni total pengeluaran bulan ini.
   * Mengembalikan Promise<Number>.
   */
  function totalPengeluaranBulanIni() {
    return hitungPengeluaranBulanan(_hariIni().substr(0, 7));
  }

  // ============================================================
  // ESCAPE HTML SEDERHANA
  // ============================================================

  function _esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ============================================================
  // EKSPOR KE GLOBAL
  // ============================================================

  window.Pengeluaran = {
    init: initPengeluaran,
    initPengeluaran: initPengeluaran,
    loadPengeluaran: loadPengeluaran,
    renderPengeluaran: renderPengeluaran,
    openFormPengeluaran: openFormPengeluaran,
    simpanPengeluaran: simpanPengeluaran,
    editPengeluaran: editPengeluaran,
    hapusPengeluaran: hapusPengeluaran,
    hitungPengeluaranHarian: hitungPengeluaranHarian,
    hitungPengeluaranBulanan: hitungPengeluaranBulanan,
    hitungPengeluaranPerCabang: hitungPengeluaranPerCabang,
    totalPengeluaranHariIni: totalPengeluaranHariIni,
    totalPengeluaranBulanIni: totalPengeluaranBulanIni
  };

  // juga sebagai top-level global (sesuai permintaan)
  window.initPengeluaran = initPengeluaran;
  window.loadPengeluaran = loadPengeluaran;
  window.renderPengeluaran = renderPengeluaran;
  window.openFormPengeluaran = openFormPengeluaran;
  window.simpanPengeluaran = simpanPengeluaran;
  window.editPengeluaran = editPengeluaran;
  window.hapusPengeluaran = hapusPengeluaran;
  window.hitungPengeluaranHarian = hitungPengeluaranHarian;
  window.hitungPengeluaranBulanan = hitungPengeluaranBulanan;
  window.hitungPengeluaranPerCabang = hitungPengeluaranPerCabang;
  window.totalPengeluaranHariIni = totalPengeluaranHariIni;
  window.totalPengeluaranBulanIni = totalPengeluaranBulanIni;

})();
