/* ============================================================
 * js/dashboard.js — Tab Dashboard (semua role) — versi perbaikan
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Dashboard = {};
  let _state = {
    user: null, cabang: [], users: [],
    laporan: [], pengeluaran: [], mutasi: []
  };

  // ---------- Helper ----------
  function getUser() {
    if (window.Auth && typeof Auth.getUser === "function") return Auth.getUser();
    if (window.Core && typeof Core.getUserSession === "function") return Core.getUserSession();
    try { return JSON.parse(localStorage.getItem("user") || "null"); }
    catch { return null; }
  }
  function esc(s) {
    if (window.Core && typeof Core.escapeHtml === "function") return Core.escapeHtml(String(s ?? ""));
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function tglISO(d) {
    if (window.Core && typeof Core.tanggalLokalISO === "function") return Core.tanggalLokalISO(d || new Date());
    const x = d || new Date();
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  }
  function normTgl(v) {
    if (window.Core && typeof Core.normalisasiTanggal === "function") return Core.normalisasiTanggal(v);
    if (!v) return "";
    if (v instanceof Date) return tglISO(v);
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return "";
  }
  function fmtTglIndo(iso) {
    if (window.Core && typeof Core.formatTanggalIndo === "function") return Core.formatTanggalIndo(iso);
    return iso || "-";
  }
  function fmtRp(n) {
    if (window.Core && typeof Core.formatRupiah === "function") return Core.formatRupiah(Number(n) || 0);
    return "Rp " + (Number(n) || 0).toLocaleString("id-ID");
  }
  function toast(msg, tipe) {
    if (window.Core && typeof Core.showToast === "function") Core.showToast(msg, tipe || "info");
    else alert(msg);
  }
  function roleOf(u) { return (u?.role || "").toUpperCase(); }
  function isOwner(u) { return roleOf(u) === "OWNER"; }
  function isAdmin(u) { return roleOf(u) === "ADMIN"; }
  function isKT(u) { return roleOf(u) === "KEPALA_TOKO"; }
  function isKaryawan(u) { return roleOf(u) === "KARYAWAN"; }
  function isOwnerOrAdmin(u) { return isOwner(u) || isAdmin(u); }

  function unwrapArray(res) {
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.data)) return res.data;
    return [];
  }

  // ---------- Load data ----------
  async function loadCabang(force) {
    if (window.Core && typeof Core.getCabang === "function") return unwrapArray(await Core.getCabang(force === true));
    return unwrapArray(await Core.apiRead("cabang"));
  }
  async function loadUsers(force) {
    if (window.Core && typeof Core.getUsers === "function") return unwrapArray(await Core.getUsers(force === true));
    return unwrapArray(await Core.apiRead("users"));
  }
  async function loadLaporanRaw() {
    let data = unwrapArray(await Core.apiRead("laporan_harian"));
    return data.map((r) => ({ ...r, _tanggal: normTgl(r.tanggal) }));
  }
  async function loadPengeluaranRaw() {
    try {
      let data = unwrapArray(await Core.apiRead("pengeluaran"));
      return data.map((r) => ({ ...r, _tanggal: normTgl(r.tanggal) }));
    } catch { return []; }
  }
  async function loadMutasiRaw() {
    try { return unwrapArray(await Core.apiRead("mutasi")); }
    catch { return []; }
  }

  function namaCabang(id) {
    const c = _state.cabang.find((x) => String(x.id) === String(id));
    return c ? c.nama : "-";
  }
  function targetHarian(cabangId) {
    const c = _state.cabang.find((x) => String(x.id) === String(cabangId));
    return c ? Number(c.target_harian) || 0 : 0;
  }
  function cabangIdUser(u) { return String(u?.cabang_id || ""); }
  function bulanBerjalanPrefix() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function motorBaris(r) { return Number(r.motor_dicuci) || 0; }
  function mobilBaris(r) { return Number(r.unit_mobil) || 0; }
  function porsiMobilBaris(r) { return Number(r.porsi_mobil) || 0; }
  function tipsBaris(r) { return Number(r.tips) || 0; }
  function bonusBaris(r) { return Number(r.bonus) || 0; }
  function kasbonBaris(r) { return Number(r.kasbon) || 0; }
  function wifiBaris(r) { return Number(r.wifi) || 0; }

  function hitungGajiBaris(r) {
    return motorBaris(r) * 3000 + tipsBaris(r) + porsiMobilBaris(r) + bonusBaris(r) - kasbonBaris(r) - wifiBaris(r);
  }

  // ---------- Rekap ----------
  function totalMotorPerCabangHariIni(laporan, tgl) {
    const map = {};
    laporan.forEach((r) => {
      if (r._tanggal !== tgl) return;
      const cid = String(r.cabang_id || ""); if (!cid) return;
      map[cid] = (map[cid] || 0) + motorBaris(r);
    });
    return map;
  }
  function totalMotorPerCabangBulanIni(laporan) {
    const prefix = bulanBerjalanPrefix(); const map = {};
    laporan.forEach((r) => {
      if (!r._tanggal.startsWith(prefix)) return;
      const cid = String(r.cabang_id || ""); if (!cid) return;
      map[cid] = (map[cid] || 0) + motorBaris(r);
    });
    return map;
  }
  function totalMobilPerCabangHariIni(laporan, tgl) {
    // ambil MAX unit_mobil per cabang per tanggal (agar tidak double)
    const map = {};
    laporan.forEach((r) => {
      if (r._tanggal !== tgl) return;
      const cid = String(r.cabang_id || ""); if (!cid) return;
      const um = mobilBaris(r);
      map[cid] = Math.max(map[cid] || 0, um);
    });
    return map;
  }
  function totalMobilPerCabangBulanIni(laporan) {
    // jumlahkan MAX per tanggal per cabang
    const prefix = bulanBerjalanPrefix();
    const map = {};
    const perTanggal = {};
    laporan.forEach((r) => {
      if (!r._tanggal.startsWith(prefix)) return;
      const cid = String(r.cabang_id || ""); if (!cid) return;
      const key = `${cid}|${r._tanggal}`;
      perTanggal[key] = Math.max(perTanggal[key] || 0, mobilBaris(r));
    });
    Object.keys(perTanggal).forEach((key) => {
      const [cid, tgl] = key.split("|");
      map[cid] = (map[cid] || 0) + perTanggal[key];
    });
    return map;
  }
  function totalMobilSemuaHariIni(laporan, tgl) {
    const perCab = totalMobilPerCabangHariIni(laporan, tgl);
    return Object.values(perCab).reduce((s, v) => s + v, 0);
  }
  function totalMobilSemuaBulanIni(laporan) {
    const perCab = totalMobilPerCabangBulanIni(laporan);
    return Object.values(perCab).reduce((s, v) => s + v, 0);
  }

  function totalMotorSemuaHariIni(laporan, tgl) {
    return laporan.filter((r) => r._tanggal === tgl).reduce((s, r) => s + motorBaris(r), 0);
  }
  function totalMotorSemuaBulanIni(laporan) {
    const prefix = bulanBerjalanPrefix();
    return laporan.filter((r) => r._tanggal.startsWith(prefix)).reduce((s, r) => s + motorBaris(r), 0);
  }

  function totalMotorUserHariIni(laporan, userId, tgl) {
    return laporan.filter((r) => String(r.user_id) === String(userId) && r._tanggal === tgl)
      .reduce((s, r) => s + motorBaris(r), 0);
  }
  function totalMotorUserBulanIni(laporan, userId) {
    const prefix = bulanBerjalanPrefix();
    return laporan.filter((r) => String(r.user_id) === String(userId) && r._tanggal.startsWith(prefix))
      .reduce((s, r) => s + motorBaris(r), 0);
  }
  function totalPorsiMobilUserHariIni(laporan, userId, tgl) {
    return laporan.filter((r) => String(r.user_id) === String(userId) && r._tanggal === tgl)
      .reduce((s, r) => s + porsiMobilBaris(r), 0);
  }
  function totalPorsiMobilUserBulanIni(laporan, userId) {
    const prefix = bulanBerjalanPrefix();
    return laporan.filter((r) => String(r.user_id) === String(userId) && r._tanggal.startsWith(prefix))
      .reduce((s, r) => s + porsiMobilBaris(r), 0);
  }
  function totalGajiUserHariIni(laporan, userId, tgl) {
    return laporan.filter((r) => String(r.user_id) === String(userId) && r._tanggal === tgl)
      .reduce((s, r) => s + hitungGajiBaris(r), 0);
  }
  function totalGajiUserBulanIni(laporan, userId) {
    const prefix = bulanBerjalanPrefix();
    return laporan.filter((r) => String(r.user_id) === String(userId) && r._tanggal.startsWith(prefix))
      .reduce((s, r) => s + hitungGajiBaris(r), 0);
  }
  function totalPengeluaranHariIni(pengeluaran, tgl) {
    return pengeluaran.filter((r) => r._tanggal === tgl).reduce((s, r) => s + (Number(r.total) || 0), 0);
  }
  function totalPengeluaranBulanIni(pengeluaran) {
    const prefix = bulanBerjalanPrefix();
    return pengeluaran.filter((r) => r._tanggal.startsWith(prefix)).reduce((s, r) => s + (Number(r.total) || 0), 0);
  }

  function hitungHariTembusBulanIni(laporan, cabangId, target) {
    if (target <= 0) return 0;
    const prefix = bulanBerjalanPrefix();
    const map = {};
    laporan.forEach((r) => {
      if (String(r.cabang_id) !== String(cabangId)) return;
      if (!r._tanggal.startsWith(prefix)) return;
      map[r._tanggal] = (map[r._tanggal] || 0) + motorBaris(r);
    });
    return Object.values(map).filter((v) => v >= target).length;
  }

  // ---------- Render ----------
  function renderKerangka() {
    const c = document.getElementById("tab-dashboard");
    if (!c) return;
    c.innerHTML = `<div class="page" id="db-page"><div class="loading-inline">Memuat dashboard...</div></div>`;
  }

  function renderDashboard() {
    const c = document.getElementById("db-page");
    if (!c) return;
    const u = _state.user;
    const tgl = tglISO();
    const laporan = _state.laporan;
    const pengeluaran = _state.pengeluaran;

    const totalMotorHari = totalMotorSemuaHariIni(laporan, tgl);
    const totalMobilHari = totalMobilSemuaHariIni(laporan, tgl);
    const totalMotorBulan = totalMotorSemuaBulanIni(laporan);
    const totalMobilBulan = totalMobilSemuaBulanIni(laporan);

    const pengeluaranHari = totalPengeluaranHariIni(pengeluaran, tgl);
    const pengeluaranBulan = totalPengeluaranBulanIni(pengeluaran);

    const pendapatanOwnerKotorHari = totalMotorHari * 4000 + totalMobilHari * 12000;
    const pendapatanOwnerKotorBulan = totalMotorBulan * 4000 + totalMobilBulan * 12000;
    const pendapatanOwnerBersihHari = pendapatanOwnerKotorHari - pengeluaranHari;
    const pendapatanOwnerBersihBulan = pendapatanOwnerKotorBulan - pengeluaranBulan;

    const omzetKotorHari = totalMotorHari * 7000 + totalMobilHari * 20000;
    const omzetKotorBulan = totalMotorBulan * 7000 + totalMobilBulan * 20000;

    const motorPerCabangHari = totalMotorPerCabangHariIni(laporan, tgl);
    const motorPerCabangBulan = totalMotorPerCabangBulanIni(laporan);
    const cabangHarian = _state.cabang.map((cb) => {
      const motor = motorPerCabangHari[String(cb.id)] || 0;
      const target = Number(cb.target_harian) || 0;
      const tembus = target > 0 && motor >= target;
      return { ...cb, motor, target, tembus };
    }).sort((a, b) => b.motor - a.motor);

    const cabangBulanan = _state.cabang.map((cb) => {
      const motor = motorPerCabangBulan[String(cb.id)] || 0;
      return { ...cb, motor };
    }).sort((a, b) => b.motor - a.motor).slice(0, 3);

    let konten = `<div class="card card-elevated hero-card">
      <div class="hero-greeting">Halo, ${esc(u.nama)}</div>
      <div class="hero-sub">${esc(u.jabatan || u.role)}${u.cabang_id ? ` • ${esc(namaCabang(u.cabang_id))}` : ""}</div>
    </div>`;

    if (isKaryawan(u)) {
      const motorHari = totalMotorUserHariIni(laporan, u.id, tgl);
      const gajiHari = totalGajiUserHariIni(laporan, u.id, tgl);
      const porsiMobilHari = totalPorsiMobilUserHariIni(laporan, u.id, tgl);
      const motorBulan = totalMotorUserBulanIni(laporan, u.id);
      const gajiBulan = totalGajiUserBulanIni(laporan, u.id);
      const porsiMobilBulan = totalPorsiMobilUserBulanIni(laporan, u.id);

      konten += `
        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Hari Ini (${esc(fmtTglIndo(tgl))})</div>
          ${motorHari > 0 || gajiHari !== 0 || porsiMobilHari > 0 ? `
            <div class="grid-2">
              <div class="stat-card"><div class="stat-label">Motor Dicuci</div><div class="stat-value">${motorHari}</div></div>
              <div class="stat-card"><div class="stat-label">Porsi Mobil</div><div class="stat-value">${fmtRp(porsiMobilHari)}</div></div>
            </div>
            <div class="stat-card" style="margin-top:8px;"><div class="stat-label">Gaji Bersih Hari Ini</div><div class="stat-value" style="color:#B71C1C;">${fmtRp(gajiHari)}</div></div>
          ` : `<div class="empty-state">Belum ada input hari ini</div>`}
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Bulan Ini</div>
          <div class="grid-2">
            <div class="stat-card"><div class="stat-label">Total Motor</div><div class="stat-value">${motorBulan}</div></div>
            <div class="stat-card"><div class="stat-label">Total Gaji</div><div class="stat-value" style="color:#C9A227;">${fmtRp(gajiBulan)}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Total Porsi Mobil</div><div class="stat-value">${fmtRp(porsiMobilBulan)}</div></div>
            <div class="stat-card"><div class="stat-label">Total Unit Mobil (Cabang)</div><div class="stat-value">${totalMobilBulan}</div></div>
          </div>
          <div style="font-size:13px;color:#616161;margin-top:6px;">Detail riwayat ada di tab Riwayat.</div>
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Cabang Terbaik Hari Ini</div>
          ${renderCabangHarian(cabangHarian)}
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Cabang Terbaik Bulan Ini</div>
          ${renderCabangBulanan(cabangBulanan)}
        </div>`;
    } else if (isKT(u)) {
      const cid = cabangIdUser(u);
      const motorHari = motorPerCabangHari[String(cid)] || 0;
      const target = targetHarian(cid);
      const tembus = target > 0 && motorHari >= target;
      const motorBulan = motorPerCabangBulan[String(cid)] || 0;
      const mobilHari = totalMobilPerCabangHariIni(laporan, tgl)[String(cid)] || 0;
      const mobilBulan = totalMobilPerCabangBulanIni(laporan)[String(cid)] || 0;
      const hariTembus = hitungHariTembusBulanIni(laporan, cid, target);
      const gajiKTHari = totalGajiUserHariIni(laporan, u.id, tgl);
      const gajiKTBulan = totalGajiUserBulanIni(laporan, u.id);

      konten += `
        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">${esc(namaCabang(cid))}</div>
          <div style="font-size:13px;color:#616161;">Kepala Toko: <b>${esc(u.nama)}</b></div>
          <div class="grid-2" style="margin-top:10px;">
            <div class="stat-card">
              <div class="stat-label">Motor Hari Ini</div>
              <div class="stat-value">${motorHari > 0 ? motorHari : "—"}</div>
              <div style="font-size:12px;color:#616161;">${motorHari > 0 ? "sudah input" : "Belum ada input"}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Target Harian</div>
              <div class="stat-value">${target}</div>
            </div>
          </div>
          <div class="progress" style="margin-top:10px;">
            <div class="progress-bar" style="width:${target > 0 ? Math.min(100, Math.round(motorHari / target * 100)) : 0}%;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:12px;color:#616161;margin-top:4px;">
            <span>${target > 0 ? Math.min(100, Math.round(motorHari / target * 100)) : 0}% tercapai</span>
            <span>${motorHari}/${target}</span>
          </div>
          <div style="margin-top:10px;text-align:center;">
            ${tembus ? `<span class="badge badge-gold">TEMBUS TARGET</span>` : (motorHari > 0 ? `<span class="badge badge-yellow">Belum tembus (${Math.max(0, target - motorHari)} motor lagi)</span>` : `<span class="badge">Belum ada input hari ini</span>`)}
          </div>
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Akumulasi Bulan Ini</div>
          <div class="grid-2">
            <div class="stat-card"><div class="stat-label">Total Motor Bulan Ini</div><div class="stat-value" style="color:#B71C1C;">${motorBulan}</div></div>
            <div class="stat-card"><div class="stat-label">Hari Tembus Target</div><div class="stat-value" style="color:#2E7D32;">${hariTembus} hari</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Unit Mobil Hari Ini</div><div class="stat-value">${mobilHari}</div></div>
            <div class="stat-card"><div class="stat-label">Unit Mobil Bulan Ini</div><div class="stat-value">${mobilBulan}</div></div>
          </div>
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Slip Gaji Saya</div>
          <div class="grid-2">
            <div class="stat-card"><div class="stat-label">Gaji Bersih Hari Ini</div><div class="stat-value" style="color:#B71C1C;">${fmtRp(gajiKTHari)}</div></div>
            <div class="stat-card"><div class="stat-label">Gaji Bersih Bulan Ini</div><div class="stat-value" style="color:#C9A227;">${fmtRp(gajiKTBulan)}</div></div>
          </div>
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Cabang Terbaik Hari Ini</div>
          ${renderCabangHarian(cabangHarian)}
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Cabang Terbaik Bulan Ini</div>
          ${renderCabangBulanan(cabangBulanan)}
        </div>`;
    } else if (isOwnerOrAdmin(u)) {
      konten += `
        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Ringkasan Hari Ini (${esc(fmtTglIndo(tgl))})</div>
          <div class="grid-2">
            <div class="stat-card"><div class="stat-label">Total Motor</div><div class="stat-value">${totalMotorHari}</div></div>
            <div class="stat-card"><div class="stat-label">Total Unit Mobil</div><div class="stat-value">${totalMobilHari}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Omzet Kotor</div><div class="stat-value">${fmtRp(omzetKotorHari)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Kotor</div><div class="stat-value">${fmtRp(pendapatanOwnerKotorHari)}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Pengeluaran</div><div class="stat-value">${fmtRp(pengeluaranHari)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Bersih</div><div class="stat-value" style="color:${pendapatanOwnerBersihHari < 0 ? "#B71C1C" : "#2E7D32"};">${fmtRp(pendapatanOwnerBersihHari)}</div></div>
          </div>
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Ringkasan Bulan Ini</div>
          <div class="grid-2">
            <div class="stat-card"><div class="stat-label">Total Motor</div><div class="stat-value">${totalMotorBulan}</div></div>
            <div class="stat-card"><div class="stat-label">Total Unit Mobil</div><div class="stat-value">${totalMobilBulan}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Omzet Kotor</div><div class="stat-value">${fmtRp(omzetKotorBulan)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Kotor</div><div class="stat-value">${fmtRp(pendapatanOwnerKotorBulan)}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Pengeluaran</div><div class="stat-value">${fmtRp(pengeluaranBulan)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Bersih</div><div class="stat-value" style="color:${pendapatanOwnerBersihBulan < 0 ? "#B71C1C" : "#2E7D32"};">${fmtRp(pendapatanOwnerBersihBulan)}</div></div>
          </div>
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Cabang Terbaik Hari Ini</div>
          ${renderCabangHarian(cabangHarian)}
        </div>

        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Cabang Terbaik Bulan Ini (3 Teratas)</div>
          ${renderCabangBulanan(cabangBulanan)}
        </div>`;
    }

    c.innerHTML = konten;
  }

  function renderCabangHarian(cabangHarian) {
    if (!cabangHarian || cabangHarian.length === 0) return `<div class="empty-state">Belum ada cabang</div>`;
    return cabangHarian.map((cb, idx) => {
      const badge = cb.tembus ? `<span class="badge badge-gold">TEMBUS TARGET</span>` : "";
      return `
        <div class="card" style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div><b>${idx + 1}. ${esc(cb.nama)}</b> ${badge}</div>
            <div style="text-align:right;">
              <div style="font-size:16px;font-weight:700;">${cb.motor} motor</div>
              <div style="font-size:12px;color:#616161;">target ${cb.target}</div>
            </div>
          </div>
        </div>`;
    }).join("");
  }

  function renderCabangBulanan(cabangBulanan) {
    if (!cabangBulanan || cabangBulanan.length === 0) return `<div class="empty-state">Belum ada cabang</div>`;
    return cabangBulanan.map((cb, idx) => {
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉";
      return `
        <div class="card" style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div>${medal} <b>${esc(cb.nama)}</b></div>
            <div style="text-align:right;">
              <div style="font-size:16px;font-weight:700;">${cb.motor} motor</div>
              <div style="font-size:12px;color:#616161;">Total motor tertinggi bulan ini</div>
            </div>
          </div>
        </div>`;
    }).join("");
  }

  // ---------- Init ----------
  async function initDashboard(user) {
    const u = user || getUser();
    if (!u) return;
    _state.user = u;
    renderKerangka();
    try {
      const [cabang, users, laporan, pengeluaran, mutasi] = await Promise.all([
        loadCabang(true), loadUsers(true), loadLaporanRaw(), loadPengeluaranRaw(), loadMutasiRaw()
      ]);
      _state.cabang = cabang; _state.users = users; _state.laporan = laporan;
      _state.pengeluaran = pengeluaran; _state.mutasi = mutasi;
      renderDashboard();
    } catch (err) {
      console.error("Dashboard gagal muat:", err);
      const c = document.getElementById("db-page");
      if (c) c.innerHTML = `<div class="empty-state">Gagal memuat dashboard: ${esc(err.message || err)}</div>`;
    }
  }

  Dashboard.initDashboard = initDashboard;
  Dashboard.renderDashboard = renderDashboard;

  window.Dashboard = Dashboard;
})();
