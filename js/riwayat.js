/* ============================================================
   js/riwayat.js
   Tab "Riwayat Laporan" untuk dashboard.html
   Steam MP 7000
   ------------------------------------------------------------
   Dependensi (dari file sebelumnya):
   - Core.apiRead(sheet, filter)        -> Promise<Array>
   - Core.apiUpdate(sheet, id, payload) -> Promise<Object>
   - Core.apiDelete(sheet, id)          -> Promise<Object>
   - Core.getUserSession()              -> { id, nama, role, cabang_id }
   - Core.normalisasiTanggal(str)       -> "YYYY-MM-DD"
   - Core.tanggalLokalISO()             -> "YYYY-MM-DD"
   - Core.formatRupiah(num)             -> "Rp1.000"
   - Core.showToast(msg, tipe)          -> void
   - Core.showConfirm(msg)              -> Promise<boolean>
   - Core.catatLog/jenis, pesan, warna  -> (lihat catatan di bawah)
   - Auth.setModalTerbuka(bool)         -> void
   - Core.getCacheCabang()              -> Array<{id,nama}>
   - Core.getCacheUsers()               -> Array<{id,nama,cabang_id,role}>
   ============================================================ */

(function () {
  'use strict';

  // ---------- State modul ----------
  const state = {
    user: null,
    filter: {
      tanggal: null,      // "YYYY-MM-DD"
      cabang_id: ''       // '' = semua cabang (hanya Admin/Owner)
    },
    data: [],             // seluruh hasil load (sudah terfilter di server)
    limit: 20,            // jumlah tampil per halaman
    shown: 20,            // jumlah yang sedang ditampilkan
    container: null,
    modalEl: null,
    editingRow: null
  };

  // ---------- Util kecil ----------
  const ROLE = {
    KARYAWAN: 'KARYAWAN',
    KEPALA_TOKO: 'KEPALA TOKO',
    ADMIN: 'ADMIN',
    OWNER: 'OWNER'
  };

  function isAdminOrOwner(user) {
    return user && (user.role === ROLE.ADMIN || user.role === ROLE.OWNER);
  }
  function isKepalaToko(user) {
    return user && user.role === ROLE.KEPALA_TOKO;
  }
  function isKaryawan(user) {
    return user && user.role === ROLE.KARYAWAN;
  }
  function isFreelanceRow(row) {
    return row && typeof row.user_id === 'string' &&
           row.user_id.indexOf('FREELANCE:') === 0;
  }
  function isMutasiAsal(row) {
    return row && typeof row.catatan === 'string' &&
           row.catatan.indexOf('MUTASI_ASAL') !== -1;
  }
  function isMutasiTujuan(row) {
    return row && typeof row.catatan === 'string' &&
           row.catatan.indexOf('MUTASI_TUJUAN') !== -1;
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
  function toNumber(v) {
    if (v === null || v === undefined || v === '') return 0;
    const n = Number(String(v).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  }
  function formatTanggalIndo(iso) {
    if (!iso) return '-';
    const parts = String(iso).split('-');
    if (parts.length !== 3) return iso;
    const bulan = [
      'Januari','Februari','Maret','April','Mei','Juni',
      'Juli','Agustus','September','Oktober','November','Desember'
    ];
    const y = parts[0], m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
    if (!m || m < 1 || m > 12) return iso;
    return d + ' ' + bulan[m - 1] + ' ' + y;
  }
  function tanggalKemarinISO() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function getNamaCabang(cabang_id) {
    try {
      const list = (Core.getCacheCabang && Core.getCacheCabang()) || [];
      const found = list.find(c => String(c.id) === String(cabang_id));
      return found ? found.nama : (cabang_id || '-');
    } catch (e) { return cabang_id || '-'; }
  }
  function getNamaUser(row) {
    if (isFreelanceRow(row)) {
      return String(row.user_id).replace('FREELANCE:', '') || 'Freelance';
    }
    try {
      const list = (Core.getCacheUsers && Core.getCacheUsers()) || [];
      const found = list.find(u => String(u.id) === String(row.user_id));
      if (found && found.nama) return found.nama;
    } catch (e) { /* ignore */ }
    return row.nama || row.user_id || '-';
  }
  function catatLog(jenis, pesan, warna) {
    // Sesuaikan dengan fungsi log di core.js Anda.
    // Jika Core.catatLog tersedia, pakai. Jika tidak, coba Core.logAktivitas.
    try {
      if (typeof Core.catatLog === 'function') {
        Core.catatLog(jenis, pesan, warna);
      } else if (typeof Core.logAktivitas === 'function') {
        Core.logAktivitas(jenis, pesan, warna);
      } else {
        console.log('[LOG]', jenis, warna, pesan);
      }
    } catch (e) { console.warn('Gagal catat log:', e); }
  }

  // ---------- A. INIT ----------
  /**
   * initRiwayat(user)
   * Siapkan container #tab-riwayat, default filter tanggal hari ini,
   * lalu load laporan sesuai role user.
   */
  function initRiwayat(user) {
    state.user = user || (Core.getUserSession && Core.getUserSession());
    if (!state.user) {
      console.warn('[Riwayat] user session tidak tersedia');
      return;
    }

    // default filter
    state.filter.tanggal = Core.tanggalLokalISO();
    state.filter.cabang_id = '';
    state.shown = state.limit;
    state.data = [];

    // container
    const container = document.getElementById('tab-riwayat');
    if (!container) {
      console.warn('[Riwayat] container #tab-riwayat tidak ditemukan');
      return;
    }
    state.container = container;

    buildShell(container);
    bindEvents(container);
    loadRiwayat(state.filter);
  }

  // ---------- B. SHELL UI ----------
  /**
   * buildShell(container)
   * Bangun struktur HTML tab riwayat: filter, info, daftar, load more.
   */
  function buildShell(container) {
    const user = state.user;
    const showCabangFilter = isAdminOrOwner(user);

    let cabangOptions = '<option value="">Semua Cabang</option>';
    if (showCabangFilter) {
      const list = (Core.getCacheCabang && Core.getCacheCabang()) || [];
      cabangOptions += list.map(c =>
        '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.nama) + '</option>'
      ).join('');
    }

    container.innerHTML =
      '<div class="riwayat-wrap">' +
        '<div class="riwayat-filter">' +
          '<label>Tanggal:</label>' +
          '<input type="date" id="riwayat-filter-tanggal" value="' + escapeHtml(state.filter.tanggal) + '" />' +
          '<button type="button" class="btn btn-sm" id="riwayat-btn-hariini">Hari Ini</button>' +
          '<button type="button" class="btn btn-sm" id="riwayat-btn-kemarin">Kemarin</button>' +
          (showCabangFilter
            ? '<label style="margin-left:12px;">Cabang:</label>' +
              '<select id="riwayat-filter-cabang">' + cabangOptions + '</select>'
            : '') +
        '</div>' +
        '<div class="riwayat-info" id="riwayat-info" style="margin:8px 0;font-weight:600;"></div>' +
        '<div class="riwayat-list" id="riwayat-list"></div>' +
        '<div class="riwayat-loadmore" id="riwayat-loadmore" style="text-align:center;margin:12px 0;"></div>' +
      '</div>';
  }

  // ---------- EVENT BINDING ----------
  /**
   * bindEvents(container)
   * Pasang event listener untuk filter, tombol cepat, dan load more.
   */
  function bindEvents(container) {
    const inpTanggal = container.querySelector('#riwayat-filter-tanggal');
    const btnHariIni = container.querySelector('#riwayat-btn-hariini');
    const btnKemarin = container.querySelector('#riwayat-btn-kemarin');
    const selCabang = container.querySelector('#riwayat-filter-cabang');
    const btnLoadMore = container.querySelector('#riwayat-loadmore');

    if (inpTanggal) {
      inpTanggal.addEventListener('change', function () {
        const val = Core.normalisasiTanggal(this.value) || this.value;
        state.filter.tanggal = val;
        state.shown = state.limit;
        loadRiwayat(state.filter);
      });
    }
    if (btnHariIni) {
      btnHariIni.addEventListener('click', function () {
        state.filter.tanggal = Core.tanggalLokalISO();
        if (inpTanggal) inpTanggal.value = state.filter.tanggal;
        state.shown = state.limit;
        loadRiwayat(state.filter);
      });
    }
    if (btnKemarin) {
      btnKemarin.addEventListener('click', function () {
        state.filter.tanggal = tanggalKemarinISO();
        if (inpTanggal) inpTanggal.value = state.filter.tanggal;
        state.shown = state.limit;
        loadRiwayat(state.filter);
      });
    }
    if (selCabang) {
      selCabang.addEventListener('change', function () {
        state.filter.cabang_id = this.value;
        state.shown = state.limit;
        loadRiwayat(state.filter);
      });
    }
    if (btnLoadMore) {
      btnLoadMore.addEventListener('click', function (e) {
        if (e.target && e.target.id === 'riwayat-btn-loadmore') {
          state.shown += state.limit;
          renderRiwayat(state.data, state.user);
        }
      });
    }
  }

  // ---------- A. LOAD ----------
  /**
   * loadRiwayat(filter)
   * Ambil data laporan_harian sesuai role + filter tanggal/cabang,
   * lalu render ke container.
   */
  function loadRiwayat(filter) {
    const user = state.user;
    const listEl = state.container && state.container.querySelector('#riwayat-list');
    if (listEl) listEl.innerHTML = '<div class="riwayat-loading">Memuat...</div>';

    // Susun filter read ke server
    const readFilter = {};
    if (filter && filter.tanggal) {
      readFilter.tanggal = Core.normalisasiTanggal(filter.tanggal) || filter.tanggal;
    }
    if (isAdminOrOwner(user)) {
      if (filter && filter.cabang_id) readFilter.cabang_id = filter.cabang_id;
    } else if (isKepalaToko(user)) {
      readFilter.cabang_id = user.cabang_id;
    } else if (isKaryawan(user)) {
      readFilter.user_id = user.id;
    }

    Core.apiRead('laporan_harian', readFilter)
      .then(function (rows) {
        let data = Array.isArray(rows) ? rows.slice() : [];

        // Safety filter di frontend (jaga-jaga jika server belum menerapkan)
        if (isKaryawan(user)) {
          data = data.filter(r => String(r.user_id) === String(user.id));
        } else if (isKepalaToko(user)) {
          data = data.filter(r => String(r.cabang_id) === String(user.cabang_id));
        }

        // Filter tanggal juga di frontend jika kolom tanggal ada
        const tgl = Core.normalisasiTanggal(filter && filter.tanggal);
        if (tgl) {
          data = data.filter(r => {
            const rt = Core.normalisasiTanggal(r.tanggal || r.tgl || r.date);
            return !rt || rt === tgl;
          });
        }
        // Filter cabang untuk admin/owner jika dipilih
        if (isAdminOrOwner(user) && filter && filter.cabang_id) {
          data = data.filter(r => String(r.cabang_id) === String(filter.cabang_id));
        }

        // Urut terbaru dulu (jika ada kolom id/timestamp)
        data.sort(function (a, b) {
          const ai = toNumber(a.id || a.row_index || a.timestamp);
          const bi = toNumber(b.id || b.row_index || b.timestamp);
          return bi - ai;
        });

        state.data = data;
        state.shown = state.limit;
        renderRiwayat(data, user);
      })
      .catch(function (err) {
        console.error('[Riwayat] gagal load:', err);
        if (listEl) {
          listEl.innerHTML = '<div class="riwayat-empty">Gagal memuat laporan. ' +
            escapeHtml(err && err.message ? err.message : '') + '</div>';
        }
        if (Core.showToast) Core.showToast('Gagal memuat riwayat laporan', 'error');
      });
  }

  // ---------- A/B. RENDER ----------
  /**
   * renderRiwayat(data, user)
   * Tampilkan info jumlah data + daftar card laporan (maks state.shown)
   * + tombol "Muat Lebih Banyak" jika masih ada sisa.
   */
  function renderRiwayat(data, user) {
    if (!state.container) return;
    const infoEl = state.container.querySelector('#riwayat-info');
    const listEl = state.container.querySelector('#riwayat-list');
    const loadMoreEl = state.container.querySelector('#riwayat-loadmore');

    if (!listEl) return;

    const tglTampil = formatTanggalIndo(state.filter.tanggal);
    const total = data.length;

    if (infoEl) {
      infoEl.textContent = 'Menampilkan laporan tanggal ' + tglTampil +
        ' — ' + total + ' data';
    }

    if (total === 0) {
      listEl.innerHTML = '<div class="riwayat-empty">Tidak ada laporan pada tanggal ini</div>';
      if (loadMoreEl) loadMoreEl.innerHTML = '';
      return;
    }

    const slice = data.slice(0, state.shown);
    const html = slice.map(function (row) {
      return buildCard(row, user);
    }).join('');
    listEl.innerHTML = html;

    // load more
    if (loadMoreEl) {
      if (state.shown < total) {
        loadMoreEl.innerHTML =
          '<button type="button" class="btn btn-sm" id="riwayat-btn-loadmore">' +
          'Muat Lebih Banyak (' + (total - state.shown) + ' lagi)</button>';
      } else {
        loadMoreEl.innerHTML = '';
      }
    }

    // Pasang aksi edit/hapus
    bindCardActions(listEl);
  }

  /**
   * buildCard(row, user)
   * Bangun satu card laporan beserta badge & tombol aksi sesuai role.
   */
  function buildCard(row, user) {
    const nama = getNamaUser(row);
    const cabangNama = getNamaCabang(row.cabang_id);
    const tanggal = formatTanggalIndo(Core.normalisasiTanggal(row.tanggal || row.tgl || row.date) || row.tanggal);

    const motor = toNumber(row.motor_dicuci);
    const unitMobil = toNumber(row.unit_mobil);
    const tips = toNumber(row.tips);
    const bonus = toNumber(row.bonus);
    const kasbon = toNumber(row.kasbon);
    const wifi = toNumber(row.wifi);
    const hadir = row.hadir;
    const totalGaji = toNumber(
      row.total_gaji !== undefined ? row.total_gaji :
      (row.total !== undefined ? row.total : 0)
    );

    const badges = [];
    if (isFreelanceRow(row)) {
      badges.push('<span class="badge badge-freelance">FREELANCE</span>');
    }
    if (isMutasiAsal(row)) {
      badges.push('<span class="badge badge-mutasi-asal">MUTASI ASAL</span>');
    }
    if (isMutasiTujuan(row)) {
      badges.push('<span class="badge badge-mutasi-tujuan">MUTASI TUJUAN</span>');
    }
    if (row.tembus_target === true || row.tembus_target === 'TRUE' ||
        row.tembus_target === 'true' || row.tembus_target === 1) {
      badges.push('<span class="badge badge-emas">TEMBUS TARGET</span>');
    }

    // Tombol aksi sesuai role
    const canEdit = isAdminOrOwner(user) || isKepalaToko(user);
    const canDelete = isAdminOrOwner(user);
    const rowId = row.id || row.row_index || row._id;

    let aksiHtml = '';
    if (canEdit || canDelete) {
      aksiHtml = '<div class="riwayat-aksi">' +
        (canEdit
          ? '<button type="button" class="btn btn-sm btn-edit" data-aksi="edit" data-id="' +
            escapeHtml(rowId) + '">Edit</button>'
          : '') +
        (canDelete
          ? '<button type="button" class="btn btn-sm btn-hapus" data-aksi="hapus" data-id="' +
            escapeHtml(rowId) + '">Hapus</button>'
          : '') +
        '</div>';
    }

    return (
      '<div class="riwayat-card" data-id="' + escapeHtml(rowId) + '">' +
        '<div class="riwayat-card-head">' +
          '<strong>' + escapeHtml(nama) + '</strong> ' +
          badges.join(' ') +
          '<span class="riwayat-tanggal">' + escapeHtml(tanggal) + '</span>' +
        '</div>' +
        '<div class="riwayat-card-body">' +
          '<div>Cabang: <b>' + escapeHtml(cabangNama) + '</b></div>' +
          '<div>Motor: <b>' + motor + '</b>' +
            (unitMobil > 0 ? ' &nbsp;|&nbsp; Unit Mobil: <b>' + unitMobil + '</b>' : '') +
          '</div>' +
          '<div>Tips: <b>' + escapeHtml(Core.formatRupiah(tips)) + '</b>' +
            ' &nbsp;|&nbsp; Bonus: <b>' + escapeHtml(Core.formatRupiah(bonus)) + '</b>' +
          '</div>' +
          '<div>Kasbon: <b>' + escapeHtml(Core.formatRupiah(kasbon)) + '</b>' +
            ' &nbsp;|&nbsp; Wifi: <b>' + escapeHtml(Core.formatRupiah(wifi)) + '</b>' +
          '</div>' +
          '<div>Hadir: <b>' + escapeHtml(hadir === undefined || hadir === null ? '-' : hadir) + '</b>' +
            ' &nbsp;|&nbsp; Total Gaji: <b>' + escapeHtml(Core.formatRupiah(totalGaji)) + '</b>' +
          '</div>' +
          (row.catatan
            ? '<div class="riwayat-catatan">Catatan: ' + escapeHtml(row.catatan) + '</div>'
            : '') +
        '</div>' +
        aksiHtml +
      '</div>'
    );
  }

  /**
   * bindCardActions(listEl)
   * Pasang listener tombol Edit & Hapus pada card yang baru dirender.
   */
  function bindCardActions(listEl) {
    if (!listEl) return;
    listEl.querySelectorAll('button[data-aksi]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const aksi = this.getAttribute('data-aksi');
        const id = this.getAttribute('data-id');
        const row = state.data.find(function (r) {
          const rid = r.id || r.row_index || r._id;
          return String(rid) === String(id);
        });
        if (!row) {
          if (Core.showToast) Core.showToast('Data laporan tidak ditemukan', 'error');
          return;
        }
        if (aksi === 'edit') {
          editLaporan(id, row);
        } else if (aksi === 'hapus') {
          hapusLaporan(id, row);
        }
      });
    });
  }

  // ---------- E. EDIT ----------
  /**
   * editLaporan(id, row)
   * Buka modal edit laporan. Field: motor_dicuci, unit_mobil, tips, bonus,
   * kasbon, wifi (read-only), hadir, catatan.
   * Hanya Admin/Owner/KT yang boleh.
   */
  function editLaporan(id, row) {
    const user = state.user;
    if (!user) return;

    // Cek hak akses
    if (isKaryawan(user)) {
      if (Core.showToast) Core.showToast('Anda tidak dapat mengedit laporan', 'error');
      return;
    }
    if (isKepalaToko(user) && String(row.cabang_id) !== String(user.cabang_id)) {
      if (Core.showToast) Core.showToast('Tidak boleh mengedit laporan cabang lain', 'error');
      return;
    }

    state.editingRow = row;
    const rowId = id || row.id || row.row_index || row._id;

    // Hapus modal lama jika ada
    if (state.modalEl && state.modalEl.parentNode) {
      state.modalEl.parentNode.removeChild(state.modalEl);
    }

    const modal = document.createElement('div');
    modal.className = 'modal-overlay riwayat-modal';
    modal.id = 'riwayat-modal-edit';
    modal.innerHTML =
      '<div class="modal-box" role="dialog" aria-modal="true">' +
        '<div class="modal-header">' +
          '<h3>Edit Laporan</h3>' +
          '<button type="button" class="modal-close" id="riwayat-modal-close">&times;</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div class="form-row">' +
            '<label>Motor Dicuci</label>' +
            '<input type="number" id="edit-motor" min="0" step="1" value="' + toNumber(row.motor_dicuci) + '" />' +
          '</div>' +
          '<div class="form-row">' +
            '<label>Unit Mobil</label>' +
            '<input type="number" id="edit-mobil" min="0" step="1" value="' + toNumber(row.unit_mobil) + '" />' +
          '</div>' +
          '<div class="form-row">' +
            '<label>Tips</label>' +
            '<input type="number" id="edit-tips" min="0" step="1000" value="' + toNumber(row.tips) + '" />' +
          '</div>' +
          '<div class="form-row">' +
            '<label>Bonus</label>' +
            '<input type="number" id="edit-bonus" min="0" step="1000" value="' + toNumber(row.bonus) + '" />' +
          '</div>' +
          '<div class="form-row">' +
            '<label>Kasbon (maks 20.000)</label>' +
            '<input type="number" id="edit-kasbon" min="0" max="20000" step="1000" value="' + toNumber(row.kasbon) + '" />' +
          '</div>' +
          '<div class="form-row">' +
            '<label>Wifi (otomatis)</label>' +
            '<input type="text" id="edit-wifi" value="' + escapeHtml(Core.formatRupiah(toNumber(row.wifi))) + '" readonly />' +
          '</div>' +
          '<div class="form-row">' +
            '<label>Hadir</label>' +
            '<input type="number" id="edit-hadir" min="0" step="1" value="' + escapeHtml(row.hadir === undefined || row.hadir === null ? '' : row.hadir) + '" />' +
          '</div>' +
          '<div class="form-row">' +
            '<label>Catatan</label>' +
            '<textarea id="edit-catatan" rows="2">' + escapeHtml(row.catatan || '') + '</textarea>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn" id="riwayat-modal-cancel">Batal</button>' +
          '<button type="button" class="btn btn-primary" id="riwayat-modal-save">Simpan</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);
    state.modalEl = modal;

    if (Auth && typeof Auth.setModalTerbuka === 'function') {
      Auth.setModalTerbuka(true);
    }

    function tutupModal() {
      if (state.modalEl && state.modalEl.parentNode) {
        state.modalEl.parentNode.removeChild(state.modalEl);
      }
      state.modalEl = null;
      state.editingRow = null;
      if (Auth && typeof Auth.setModalTerbuka === 'function') {
        Auth.setModalTerbuka(false);
      }
    }

    modal.querySelector('#riwayat-modal-close').addEventListener('click', tutupModal);
    modal.querySelector('#riwayat-modal-cancel').addEventListener('click', tutupModal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) tutupModal();
    });

    modal.querySelector('#riwayat-modal-save').addEventListener('click', function () {
      // Validasi
      const motor = toNumber(modal.querySelector('#edit-motor').value);
      const mobil = toNumber(modal.querySelector('#edit-mobil').value);
      const tips = toNumber(modal.querySelector('#edit-tips').value);
      const bonus = toNumber(modal.querySelector('#edit-bonus').value);
      const kasbon = toNumber(modal.querySelector('#edit-kasbon').value);
      const hadirRaw = modal.querySelector('#edit-hadir').value;
      const hadir = hadirRaw === '' ? '' : toNumber(hadirRaw);
      const catatan = modal.querySelector('#edit-catatan').value;

      if (motor < 0 || mobil < 0) {
        if (Core.showToast) Core.showToast('Motor / unit mobil tidak boleh negatif', 'error');
        return;
      }
      if (kasbon < 0 || kasbon > 20000) {
        if (Core.showToast) Core.showToast('Kasbon maksimal Rp20.000', 'error');
        return;
      }
      if (tips < 0 || bonus < 0) {
        if (Core.showToast) Core.showToast('Tips / bonus tidak boleh negatif', 'error');
        return;
      }

      // Siapkan payload perubahan + detail log
      const lama = {
        motor_dicuci: toNumber(row.motor_dicuci),
        unit_mobil: toNumber(row.unit_mobil),
        tips: toNumber(row.tips),
        bonus: toNumber(row.bonus),
        kasbon: toNumber(row.kasbon),
        hadir: row.hadir,
        catatan: row.catatan || ''
      };
      const baru = {
        motor_dicuci: motor,
        unit_mobil: mobil,
        tips: tips,
        bonus: bonus,
        kasbon: kasbon,
        hadir: hadir,
        catatan: catatan
        // wifi tidak diubah (read-only, aturan Rp1.000)
      };

      const changes = [];
      Object.keys(baru).forEach(function (k) {
        const lv = lama[k] === undefined || lama[k] === null ? '' : String(lama[k]);
        const nv = baru[k] === undefined || baru[k] === null ? '' : String(baru[k]);
        if (lv !== nv) {
          changes.push(k + ': "' + lv + '" → "' + nv + '"');
        }
      });

      if (changes.length === 0) {
        if (Core.showToast) Core.showToast('Tidak ada perubahan', 'info');
        return;
      }

      Core.apiUpdate('laporan_harian', rowId, baru)
        .then(function () {
          const nama = getNamaUser(row);
          const tglIndo = formatTanggalIndo(
            Core.normalisasiTanggal(row.tanggal || row.tgl || row.date) || row.tanggal
          );
          catatLog(
            'EDIT_LAPORAN',
            nama + ' tanggal ' + tglIndo + ': ' + changes.join('; '),
            'KUNING'
          );
          if (Core.showToast) Core.showToast('Laporan berhasil diperbarui', 'success');
          tutupModal();
          loadRiwayat(state.filter);
        })
        .catch(function (err) {
          console.error('[Riwayat] gagal update:', err);
          if (Core.showToast) {
            Core.showToast('Gagal menyimpan perubahan: ' +
              (err && err.message ? err.message : 'unknown'), 'error');
          }
        });
    });
  }

  // ---------- F. HAPUS ----------
  /**
   * hapusLaporan(id, row)
   * Konfirmasi → Core.apiDelete('laporan_harian', id) → catat log HAPUS_LAPORAN.
   * Hanya Admin & Owner.
   */
  function hapusLaporan(id, row) {
    const user = state.user;
    if (!isAdminOrOwner(user)) {
      if (Core.showToast) Core.showToast('Hanya Admin/Owner yang dapat menghapus', 'error');
      return;
    }

    const rowId = id || (row && (row.id || row.row_index || row._id));
    if (!rowId) {
      if (Core.showToast) Core.showToast('ID laporan tidak ditemukan', 'error');
      return;
    }

    const nama = row ? getNamaUser(row) : '-';
    const tglIndo = row
      ? formatTanggalIndo(Core.normalisasiTanggal(row.tanggal || row.tgl || row.date) || row.tanggal)
      : '-';

    const konfirmasi = Core.showConfirm
      ? Core.showConfirm('Hapus laporan ' + nama + ' tanggal ' + tglIndo + '? Tindakan ini tidak dapat dibatalkan.')
      : Promise.resolve(window.confirm('Hapus laporan ini?'));

    Promise.resolve(konfirmasi).then(function (ok) {
      if (!ok) return;

      Core.apiDelete('laporan_harian', rowId)
        .then(function () {
          catatLog(
            'HAPUS_LAPORAN',
            nama + ' tanggal ' + tglIndo + ' (id=' + rowId + ')',
            'MERAH'
          );
          if (Core.showToast) Core.showToast('Laporan berhasil dihapus', 'success');
          loadRiwayat(state.filter);
        })
        .catch(function (err) {
          console.error('[Riwayat] gagal hapus:', err);
          if (Core.showToast) {
            Core.showToast('Gagal menghapus laporan: ' +
              (err && err.message ? err.message : 'unknown'), 'error');
          }
        });
    });
  }

  // ---------- Ekspor ke global ----------
  window.Riwayat = {
    initRiwayat: initRiwayat,
    loadRiwayat: loadRiwayat,
    renderRiwayat: renderRiwayat,
    editLaporan: editLaporan,
    hapusLaporan: hapusLaporan,
    // helper opsional
    _state: state
  };

  // Ekspos juga sebagai top-level global jika dibutuhkan
  window.initRiwayat = initRiwayat;
  window.loadRiwayat = loadRiwayat;
  window.renderRiwayat = renderRiwayat;
  window.editLaporan = editLaporan;
  window.hapusLaporan = hapusLaporan;

})();
