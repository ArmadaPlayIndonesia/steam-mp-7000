/* ============================================================
   js/gaji.js — Tab Gaji (ADMIN & OWNER)
   Rekap gaji per karyawan per cabang, slip gaji, reset gaji
   multi-select. Bergantung pada: config.js, core.js, auth.js.
   ============================================================ */

(function () {
  'use strict';

  /* ------------------------------------------------------------
     STATE LOKAL
     ------------------------------------------------------------ */
  const state = {
    user: null,            // session user (ADMIN/OWNER)
    users: [],             // cache users dari Core
    cabang: [],            // cache cabang dari Core
    periode: {             // filter periode aktif
      mode: 'bulan',       // 'bulan' | 'tanggal'
      bulan: '',           // format YYYY-MM
      tanggal: ''          // format YYYY-MM-DD
    },
    rekap: [],             // hasil rekap gaji
    terpilih: new Set(),   // user_id terpilih untuk reset
    resetLog: {},          // map user_id -> timestamp reset terakhir
    loading: false
  };

  const TARIF_MOTOR = 3000;
  const TARIF_WIFI_HARIAN = 1000;

  /* ------------------------------------------------------------
     UTIL INTERNAL
     ------------------------------------------------------------ */

  // Ambil elemen container tab gaji
  function _container() {
    return document.getElementById('tab-gaji');
  }

  // Tampilkan loading lokal di container
  function _showLoading(msg) {
    const el = _container();
    if (!el) return;
    el.innerHTML = `
      <div class="gaji-loading" style="padding:24px;text-align:center;">
        <div class="spinner"></div>
        <p>${msg || 'Memuat data gaji...'}</p>
      </div>`;
  }

  // Tampilkan pesan error lokal
  function _showError(msg) {
    const el = _container();
    if (!el) return;
    el.innerHTML = `
      <div class="gaji-error" style="padding:24px;text-align:center;color:#c0392b;">
        <p>${msg || 'Gagal memuat data gaji.'}</p>
      </div>`;
  }

  // Normalisasi tanggal ke YYYY-MM-DD (pakai Core jika ada)
  function _normTanggal(t) {
    if (Core && typeof Core.normalisasiTanggal === 'function') {
      return Core.normalisasiTanggal(t);
    }
    if (!t) return '';
    if (typeof t === 'string') {
      const s = t.trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      const d = new Date(s);
      if (!isNaN(d)) return d.toISOString().slice(0, 10);
    }
    const d = new Date(t);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }

  // Format rupiah (pakai Core jika ada)
  function _rupiah(n) {
    if (Core && typeof Core.formatRupiah === 'function') {
      return Core.formatRupiah(n);
    }
    return 'Rp' + (Number(n) || 0).toLocaleString('id-ID');
  }

  // Toast (pakai Core jika ada)
  function _toast(msg, tipe) {
    if (Core && typeof Core.showToast === 'function') {
      Core.showToast(msg, tipe);
    } else {
      console.log('[Gaji]', msg);
    }
  }

  // Konfirmasi (pakai Core jika ada)
  function _confirm(msg) {
    if (Core && typeof Core.showConfirm === 'function') {
      return Core.showConfirm(msg);
    }
    return Promise.resolve(window.confirm(msg));
  }

  // Ambil bulan berjalan YYYY-MM
  function _bulanBerjalan() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  // Ambil tanggal hari ini YYYY-MM-DD
  function _hariIni() {
    const d = new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  // Cek apakah user admin/owner
  function _isAdminOwner(user) {
    const u = user || state.user;
    if (!u) return false;
    const role = (u.role || u.jabatan || '').toString().toUpperCase();
    return role === 'ADMIN' || role === 'OWNER';
  }

  // Ambil rentang tanggal dari periode aktif
  function _rentangPeriode() {
    if (state.periode.mode === 'tanggal' && state.periode.tanggal) {
      return { dari: state.periode.tanggal, sampai: state.periode.tanggal };
    }
    const bln = state.periode.bulan || _bulanBerjalan();
    const [y, m] = bln.split('-').map(Number);
    const awal = new Date(y, m - 1, 1);
    const akhir = new Date(y, m, 0);
    const fmt = (d) =>
      d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
    return { dari: fmt(awal), sampai: fmt(akhir) };
  }

  // Ambil nama cabang dari id
  function _namaCabang(id) {
    const c = (state.cabang || []).find(
      (x) => String(x.id) === String(id) || String(x.nama) === String(id)
    );
    return c ? (c.nama || c.id) : (id || '-');
  }

  // Ambil user by id
  function _userById(id) {
    return (state.users || []).find((u) => String(u.id) === String(id)) || null;
  }

  // Ambil timestamp reset terakhir untuk user
  function _resetTerakhir(userId) {
    const t = state.resetLog[String(userId)];
    return t ? _normTanggal(t) : '';
  }

  /* ------------------------------------------------------------
     A. FUNGSI UTAMA
     ------------------------------------------------------------ */

  /**
   * initGaji(user) — inisialisasi tab Gaji.
   * Menyiapkan container, cache users/cabang, dan memuat rekap.
   */
  async function initGaji(user) {
    state.user = user || (Core.getUserSession && Core.getUserSession()) || null;

    if (!_isAdminOwner(state.user)) {
      _showError('Akses ditolak. Tab Gaji hanya untuk ADMIN & OWNER.');
      return;
    }

    const el = _container();
    if (!el) {
      console.warn('[Gaji] Container #tab-gaji tidak ditemukan.');
      return;
    }

    // Default periode = bulan berjalan
    state.periode.mode = 'bulan';
    state.periode.bulan = _bulanBerjalan();
    state.periode.tanggal = '';

    // Render shell tab dulu
    _renderShell();

    // Cache users & cabang
    try {
      if (Core.getUsers) state.users = await Core.getUsers() || [];
      if (Core.getCabang) state.cabang = await Core.getCabang() || [];
    } catch (e) {
      console.warn('[Gaji] Gagal cache users/cabang:', e);
    }

    await loadGaji();
  }

  /**
   * loadGaji(filter) — ambil laporan_harian (filter tanggal/bulan),
   * users, cabang, dan log reset gaji terakhir per user, lalu render.
   */
  async function loadGaji(filter) {
    if (!_isAdminOwner(state.user)) return;

    if (filter) {
      if (filter.mode) state.periode.mode = filter.mode;
      if (filter.bulan) state.periode.bulan = filter.bulan;
      if (filter.tanggal) state.periode.tanggal = filter.tanggal;
    }

    state.loading = true;
    _showLoading('Memuat rekap gaji...');

    try {
      const { dari, sampai } = _rentangPeriode();

      // Pastikan cache users & cabang tersedia
      if (!state.users.length && Core.getUsers) {
        state.users = await Core.getUsers() || [];
      }
      if (!state.cabang.length && Core.getCabang) {
        state.cabang = await Core.getCabang() || [];
      }

      // Ambil laporan harian dalam rentang periode
      const laporan = await Core.apiRead('laporan_harian', {
        tanggal_dari: dari,
        tanggal_sampai: sampai
      }) || [];

      // Ambil log aktivitas RESET_GAJI untuk mengetahui reset terakhir
      let logReset = [];
      try {
        logReset = await Core.apiRead('log_aktivitas', {
          aksi: 'RESET_GAJI'
        }) || [];
      } catch (e) {
        console.warn('[Gaji] Gagal baca log_aktivitas:', e);
      }

      // Bangun map reset terakhir per user dari log
      state.resetLog = {};
      (logReset || []).forEach((row) => {
        const detail = row.detail || '';
        const m = detail.match(/\(([^)]+)\)/);
        const uid = m ? m[1] : (row.user_id || row.target_id);
        if (!uid) return;
        const t = row.timestamp || row.tanggal || row.created_at || '';
        const tn = _normTanggal(t);
        if (!tn) return;
        const prev = state.resetLog[String(uid)];
        if (!prev || tn > prev) state.resetLog[String(uid)] = tn;
      });

      // Hitung rekap per karyawan
      const rekap = _hitungRekap(laporan, dari, sampai);
      state.rekap = rekap;
      state.terpilih = new Set();

      renderGaji({ rekap, dari, sampai });
    } catch (e) {
      console.error('[Gaji] loadGaji error:', e);
      _showError('Gagal memuat data gaji: ' + (e.message || e));
    } finally {
      state.loading = false;
    }
  }

  /**
   * _hitungRekap(laporan, dari, sampai) — hitung total gaji per karyawan
   * berdasarkan laporan harian dalam rentang periode.
   */
  function _hitungRekap(laporan, dari, sampai) {
    const map = {};

    // Siapkan entri untuk semua karyawan tetap (termasuk KT)
    (state.users || []).forEach((u) => {
      const role = (u.role || u.jabatan || '').toString().toUpperCase();
      const isFreelance = role === 'FREELANCE' || u.freelance === true;
      if (isFreelance) return; // freelance hanya muncul bila difilter
      map[String(u.id)] = {
        user_id: u.id,
        nama: u.nama || u.name || '-',
        jabatan: role || '-',
        cabang_id: u.cabang_id || u.cabang || '',
        cabang_nama: _namaCabang(u.cabang_id || u.cabang),
        motor: 0,
        mobil: 0,
        tips: 0,
        bonus: 0,
        kasbon: 0,
        wifi: 0,
        total: 0,
        hari: 0,
        reset_terakhir: _resetTerakhir(u.id)
      };
    });

    // Akumulasi laporan
    (laporan || []).forEach((row) => {
      const uid = row.user_id || row.karyawan_id;
      if (!uid) return;

      const tgl = _normTanggal(row.tanggal || row.tgl || row.created_at);
      if (!tgl || tgl < dari || tgl > sampai) return;

      // Jika user sudah di-reset, hanya hitung laporan setelah tanggal reset
      const resetTgl = _resetTerakhir(uid);
      if (resetTgl && tgl <= resetTgl) return;

      // Pastikan entri ada (termasuk freelance yang muncul di laporan)
      if (!map[String(uid)]) {
        const u = _userById(uid) || {};
        const role = (u.role || u.jabatan || '').toString().toUpperCase();
        map[String(uid)] = {
          user_id: uid,
          nama: u.nama || row.nama_karyawan || '-',
          jabatan: role || 'FREELANCE',
          cabang_id: u.cabang_id || u.cabang || row.cabang_id || '',
          cabang_nama: _namaCabang(u.cabang_id || u.cabang || row.cabang_id),
          motor: 0, mobil: 0, tips: 0, bonus: 0, kasbon: 0, wifi: 0,
          total: 0, hari: 0,
          reset_terakhir: resetTgl
        };
      }

      const e = map[String(uid)];
      const isFreelance = (e.jabatan === 'FREELANCE');

      e.motor += Number(row.motor || row.jumlah_motor || 0);
      e.mobil += Number(row.mobil || row.unit_mobil || 0);
      e.tips += Number(row.tips || 0);
      e.kasbon += Number(row.kasbon || 0);
      e.wifi += Number(row.wifi || 0);
      // Bonus selalu 0 untuk freelance
      if (!isFreelance) {
        e.bonus += Number(row.bonus || 0);
      }
      e.hari += 1;
    });

    // Hitung total gaji bersih per karyawan
    const hasil = Object.values(map).map((e) => {
      // Wifi Rp1.000/hari jika belum tercatat di laporan
      const wifiFinal = e.wifi > 0 ? e.wifi : (e.hari * TARIF_WIFI_HARIAN);
      const total = (e.motor * TARIF_MOTOR)
        + e.tips
        + e.mobil
        + e.bonus
        - e.kasbon
        - wifiFinal;
      return {
        ...e,
        wifi: wifiFinal,
        total: total
      };
    });

    // Urutkan per cabang lalu nama
    hasil.sort((a, b) => {
      const ca = (a.cabang_nama || '').localeCompare(b.cabang_nama || '');
      if (ca !== 0) return ca;
      return (a.nama || '').localeCompare(b.nama || '');
    });

    return hasil;
  }

  /**
   * renderGaji(data) — tampilkan daftar karyawan + total gaji.
   */
  function renderGaji(data) {
    const el = _container();
    if (!el) return;

    const rekap = (data && data.rekap) || state.rekap || [];
    const { dari, sampai } = data || _rentangPeriode();

    // Kelompokkan per cabang
    const perCabang = {};
    rekap.forEach((r) => {
      const key = r.cabang_nama || '-';
      if (!perCabang[key]) perCabang[key] = [];
      perCabang[key].push(r);
    });

    // Render header + filter + tombol reset
    let html = `
      <div class="gaji-wrap">
        <div class="gaji-header">
          <h2>Rekap Gaji</h2>
          <div class="gaji-filter">
            <label>Periode:</label>
            <select id="gaji-filter-mode">
              <option value="bulan" ${state.periode.mode === 'bulan' ? 'selected' : ''}>Bulan</option>
              <option value="tanggal" ${state.periode.mode === 'tanggal' ? 'selected' : ''}>Tanggal</option>
            </select>
            <input type="month" id="gaji-filter-bulan"
              value="${state.periode.bulan || _bulanBerjalan()}"
              style="${state.periode.mode === 'bulan' ? '' : 'display:none'}" />
            <input type="date" id="gaji-filter-tanggal"
              value="${state.periode.tanggal || _hariIni()}"
              style="${state.periode.mode === 'tanggal' ? '' : 'display:none'}" />
            <button id="gaji-btn-load" class="btn btn-primary">Terapkan</button>
          </div>
          <div class="gaji-actions">
            <button id="gaji-btn-reset" class="btn btn-warning" disabled>
              Reset Gaji Terpilih (<span id="gaji-jumlah-terpilih">0</span>)
            </button>
          </div>
        </div>
        <div class="gaji-periode-info">
          Periode: <strong>${dari}</strong> s/d <strong>${sampai}</strong>
        </div>
    `;

    if (!rekap.length) {
      html += `<div class="gaji-empty" style="padding:24px;text-align:center;">
        Tidak ada data gaji pada periode ini.</div>`;
    } else {
      Object.keys(perCabang).forEach((cabang) => {
        html += `
          <div class="gaji-cabang">
            <h3 class="gaji-cabang-title">${cabang}</h3>
            <table class="gaji-table">
              <thead>
                <tr>
                  <th><input type="checkbox" class="gaji-check-all" data-cabang="${cabang}" /></th>
                  <th>Nama</th>
                  <th>Jabatan</th>
                  <th>Motor</th>
                  <th>Mobil</th>
                  <th>Tips</th>
                  <th>Bonus</th>
                  <th>Kasbon</th>
                  <th>Wifi</th>
                  <th>Total</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
        `;
        perCabang[cabang].forEach((r) => {
          const checked = state.terpilih.has(String(r.user_id)) ? 'checked' : '';
          const resetInfo = r.reset_terakhir
            ? `<div class="gaji-reset-info" style="font-size:11px;color:#e67e22;">
                 Sudah di-reset pada ${r.reset_terakhir}</div>`
            : '';
          html += `
            <tr data-user-id="${r.user_id}">
              <td><input type="checkbox" class="gaji-check" data-user-id="${r.user_id}" ${checked} /></td>
              <td>${r.nama}${resetInfo}</td>
              <td>${r.jabatan}</td>
              <td>${r.motor}</td>
              <td>${_rupiah(r.mobil)}</td>
              <td>${_rupiah(r.tips)}</td>
              <td>${_rupiah(r.bonus)}</td>
              <td>${_rupiah(r.kasbon)}</td>
              <td>${_rupiah(r.wifi)}</td>
              <td><strong>${_rupiah(r.total)}</strong></td>
              <td>
                <button class="btn btn-sm btn-info gaji-btn-slip"
                  data-user-id="${r.user_id}">Lihat Slip</button>
              </td>
            </tr>
          `;
        });
        html += `</tbody></table></div>`;
      });
    }

    html += `</div>`;
    el.innerHTML = html;

    _bindEvents();
    _updateJumlahTerpilih();
  }

  /**
   * resetGajiTerpilih() — proses reset untuk karyawan terpilih (multi-select).
   */
  async function resetGajiTerpilih() {
    if (!_isAdminOwner(state.user)) return;
    const ids = Array.from(state.terpilih);
    if (!ids.length) {
      _toast('Pilih minimal satu karyawan untuk di-reset.', 'warning');
      return;
    }

    const namaList = ids.map((id) => {
      const u = _userById(id);
      return u ? u.nama : id;
    }).join(', ');

    const ok = await _confirm(
      `Yakin reset gaji untuk ${ids.length} karyawan terpilih? ` +
      `Hitungan gaji mereka akan dimulai dari 0.\n\n${namaList}`
    );
    if (!ok) return;

    const now = new Date().toISOString();

    try {
      for (const id of ids) {
        const u = _userById(id);
        const nama = u ? u.nama : id;

        // Catat baris di log_aktivitas
        await Core.apiInsert('log_aktivitas', {
          aksi: 'RESET_GAJI',
          detail: `Reset gaji untuk ${nama} (${id})`,
          status_warna: 'KUNING',
          user_id: state.user && state.user.id,
          nama_user: state.user && state.user.nama,
          timestamp: now,
          tanggal: _normTanggal(now)
        });

        // Simpan timestamp reset terakhir per user
        state.resetLog[String(id)] = _normTanggal(now);
      }

      _toast(`Reset gaji berhasil untuk ${ids.length} karyawan.`, 'success');
      state.terpilih = new Set();
      await loadGaji();
    } catch (e) {
      console.error('[Gaji] resetGajiTerpilih error:', e);
      _toast('Gagal reset gaji: ' + (e.message || e), 'error');
    }
  }

  /**
   * renderSlipGaji(userId, periode) — modal slip gaji detail per user.
   */
  async function renderSlipGaji(userId, periode) {
    if (!_isAdminOwner(state.user)) return;

    const u = _userById(userId);
    if (!u) {
      _toast('Karyawan tidak ditemukan.', 'error');
      return;
    }

    // Tentukan rentang periode slip
    let dari, sampai;
    if (periode && periode.dari && periode.sampai) {
      dari = _normTanggal(periode.dari);
      sampai = _normTanggal(periode.sampai);
    } else if (periode && periode.bulan) {
      const [y, m] = periode.bulan.split('-').map(Number);
      const awal = new Date(y, m - 1, 1);
      const akhir = new Date(y, m, 0);
      const fmt = (d) =>
        d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0');
      dari = fmt(awal);
      sampai = fmt(akhir);
    } else {
      const r = _rentangPeriode();
      dari = r.dari; sampai = r.sampai;
    }

    if (Auth && typeof Auth.setModalTerbuka === 'function') {
      Auth.setModalTerbuka(true);
    }

    // Buat modal overlay
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay gaji-slip-overlay';
    overlay.style.cssText = `
      position:fixed;inset:0;background:rgba(0,0,0,.5);
      display:flex;align-items:center;justify-content:center;z-index:9999;`;
    overlay.innerHTML = `
      <div class="modal-box gaji-slip-modal"
        style="background:#fff;border-radius:8px;max-width:800px;width:95%;
        max-height:90vh;overflow:auto;padding:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>Slip Gaji — ${u.nama || u.name || '-'}</h3>
          <button class="btn btn-sm gaji-slip-close">✕</button>
        </div>
        <div class="gaji-slip-periode" style="margin:8px 0;color:#555;">
          Periode: ${dari} s/d ${sampai}
        </div>
        <div class="gaji-slip-body">Memuat...</div>
      </div>`;
    document.body.appendChild(overlay);

    const closeModal = () => {
      overlay.remove();
      if (Auth && typeof Auth.setModalTerbuka === 'function') {
        Auth.setModalTerbuka(false);
      }
    };
    overlay.querySelector('.gaji-slip-close').addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    // Ambil laporan harian user dalam rentang
    try {
      const laporan = await Core.apiRead('laporan_harian', {
        user_id: userId,
        tanggal_dari: dari,
        tanggal_sampai: sampai
      }) || [];

      const resetTgl = _resetTerakhir(userId);
      const rows = (laporan || [])
        .filter((row) => {
          const tgl = _normTanggal(row.tanggal || row.tgl || row.created_at);
          if (!tgl || tgl < dari || tgl > sampai) return false;
          if (resetTgl && tgl <= resetTgl) return false;
          return true;
        })
        .sort((a, b) => {
          const ta = _normTanggal(a.tanggal || a.tgl || a.created_at);
          const tb = _normTanggal(b.tanggal || b.tgl || b.created_at);
          return ta.localeCompare(tb);
        });

      const isFreelance = ((u.role || u.jabatan || '').toString().toUpperCase() === 'FREELANCE');

      // Rincian per hari
      let totalMotor = 0, totalMobil = 0, totalTips = 0,
          totalBonus = 0, totalKasbon = 0, totalWifi = 0, totalHari = 0;

      let bodyHtml = `
        <table class="gaji-slip-table" style="width:100%;border-collapse:collapse;">
          <thead>
            <tr>
              <th>Tanggal</th><th>Cabang</th><th>Motor</th><th>Mobil</th>
              <th>Tips</th><th>Bonus</th><th>Kasbon</th><th>Wifi</th><th>Total</th>
            </tr>
          </thead>
          <tbody>
      `;

      rows.forEach((row) => {
        const tgl = _normTanggal(row.tanggal || row.tgl || row.created_at);
        const cab = _namaCabang(row.cabang_id || row.cabang);
        const motor = Number(row.motor || row.jumlah_motor || 0);
        const mobil = Number(row.mobil || row.unit_mobil || 0);
        const tips = Number(row.tips || 0);
        const bonus = isFreelance ? 0 : Number(row.bonus || 0);
        const kasbon = Number(row.kasbon || 0);
        const wifi = Number(row.wifi || 0);
        const hariTotal = (motor * TARIF_MOTOR) + tips + mobil + bonus - kasbon - wifi;

        totalMotor += motor;
        totalMobil += mobil;
        totalTips += tips;
        totalBonus += bonus;
        totalKasbon += kasbon;
        totalWifi += wifi;
        totalHari += 1;

        bodyHtml += `
          <tr>
            <td>${tgl}</td>
            <td>${cab}</td>
            <td>${motor}</td>
            <td>${_rupiah(mobil)}</td>
            <td>${_rupiah(tips)}</td>
            <td>${_rupiah(bonus)}</td>
            <td>${_rupiah(kasbon)}</td>
            <td>${_rupiah(wifi)}</td>
            <td>${_rupiah(hariTotal)}</td>
          </tr>`;
      });

      const wifiFinal = totalWifi > 0 ? totalWifi : (totalHari * TARIF_WIFI_HARIAN);
      const grandTotal = (totalMotor * TARIF_MOTOR)
        + totalTips + totalMobil + totalBonus - totalKasbon - wifiFinal;

      bodyHtml += `
          </tbody>
          <tfoot>
            <tr>
              <th colspan="2">TOTAL</th>
              <th>${totalMotor}</th>
              <th>${_rupiah(totalMobil)}</th>
              <th>${_rupiah(totalTips)}</th>
              <th>${_rupiah(totalBonus)}</th>
              <th>${_rupiah(totalKasbon)}</th>
              <th>${_rupiah(wifiFinal)}</th>
              <th>${_rupiah(grandTotal)}</th>
            </tr>
          </tfoot>
        </table>`;

      if (resetTgl) {
        bodyHtml += `<div class="gaji-slip-reset" style="margin-top:8px;color:#e67e22;">
          Catatan: Gaji di-reset pada ${resetTgl}. Hanya laporan setelah tanggal tersebut yang dihitung.
        </div>`;
      }

      overlay.querySelector('.gaji-slip-body').innerHTML = bodyHtml;
    } catch (e) {
      console.error('[Gaji] renderSlipGaji error:', e);
      overlay.querySelector('.gaji-slip-body').innerHTML =
        `<div style="color:#c0392b;">Gagal memuat slip: ${e.message || e}</div>`;
    }
  }

  /* ------------------------------------------------------------
     RENDER SHELL & EVENT BINDING
     ------------------------------------------------------------ */

  // Render kerangka awal tab
  function _renderShell() {
    const el = _container();
    if (!el) return;
    el.innerHTML = `<div class="gaji-loading" style="padding:24px;text-align:center;">Memuat...</div>`;
  }

  // Update jumlah terpilih di tombol reset
  function _updateJumlahTerpilih() {
    const span = document.getElementById('gaji-jumlah-terpilih');
    const btn = document.getElementById('gaji-btn-reset');
    if (span) span.textContent = state.terpilih.size;
    if (btn) btn.disabled = state.terpilih.size === 0;
  }

  // Bind event pada elemen tab gaji
  function _bindEvents() {
    // Filter mode
    const selMode = document.getElementById('gaji-filter-mode');
    const inpBulan = document.getElementById('gaji-filter-bulan');
    const inpTanggal = document.getElementById('gaji-filter-tanggal');
    if (selMode) {
      selMode.addEventListener('change', () => {
        const v = selMode.value;
        if (inpBulan) inpBulan.style.display = v === 'bulan' ? '' : 'none';
        if (inpTanggal) inpTanggal.style.display = v === 'tanggal' ? '' : 'none';
      });
    }

    // Tombol terapkan
    const btnLoad = document.getElementById('gaji-btn-load');
    if (btnLoad) {
      btnLoad.addEventListener('click', () => {
        const mode = selMode ? selMode.value : 'bulan';
        loadGaji({
          mode,
          bulan: inpBulan ? inpBulan.value : _bulanBerjalan(),
          tanggal: inpTanggal ? inpTanggal.value : _hariIni()
        });
      });
    }

    // Checkbox per baris
    document.querySelectorAll('.gaji-check').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const uid = e.target.getAttribute('data-user-id');
        if (e.target.checked) state.terpilih.add(String(uid));
        else state.terpilih.delete(String(uid));
        _updateJumlahTerpilih();
      });
    });

    // Checkbox check-all per cabang
    document.querySelectorAll('.gaji-check-all').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const cabang = e.target.getAttribute('data-cabang');
        const rows = document.querySelectorAll(
          `.gaji-cabang .gaji-cabang-title`
        );
        // Pilih semua checkbox di tbody cabang yang sama
        document.querySelectorAll('.gaji-table').forEach((table) => {
          const title = table.previousElementSibling;
          if (!title || title.textContent.trim() !== cabang) return;
          table.querySelectorAll('.gaji-check').forEach((c) => {
            c.checked = e.target.checked;
            const uid = c.getAttribute('data-user-id');
            if (e.target.checked) state.terpilih.add(String(uid));
            else state.terpilih.delete(String(uid));
          });
        });
        _updateJumlahTerpilih();
      });
    });

    // Tombol reset terpilih
    const btnReset = document.getElementById('gaji-btn-reset');
    if (btnReset) {
      btnReset.addEventListener('click', resetGajiTerpilih);
    }

    // Tombol lihat slip
    document.querySelectorAll('.gaji-btn-slip').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const uid = e.target.getAttribute('data-user-id');
        renderSlipGaji(uid);
      });
    });
  }

  /* ------------------------------------------------------------
     EXPORT KE GLOBAL
     ------------------------------------------------------------ */
  window.Gaji = {
    initGaji,
    loadGaji,
    renderGaji,
    resetGajiTerpilih,
    renderSlipGaji,
    _state: state
  };

  // Juga sediakan di top-level global
  window.initGaji = initGaji;
  window.loadGaji = loadGaji;
  window.renderGaji = renderGaji;
  window.resetGajiTerpilih = resetGajiTerpilih;
  window.renderSlipGaji = renderSlipGaji;

})();
