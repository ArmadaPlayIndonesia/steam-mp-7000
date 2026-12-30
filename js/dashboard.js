/* ============================================================
 * js/dashboard.js — Tab Dashboard (semua role)
 * Sumber: rekap_harian (Owner/Admin/KT) + rekap_user_harian (Karyawan)
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";
  const Dashboard = {};
  let _state = {
    user: null, cabang: [], users: [],
    rekapHarian: [], rekapUserHarian: [], pengeluaran: []
  };

  // ---------- Helper ----------
  function getUser() {
    if (window.Auth && typeof Auth.getUser === "function") return Auth.getUser();
    if (window.Core && typeof Core.getUserSession === "function") return Core.getUserSession();
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; }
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
  function pilihTanggal(row) {
    const iso = String(row.tanggal_iso || "").trim();
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    return normTgl(row.tanggal);
  }
  function fmtTglIndo(iso) {
    if (window.Core && typeof Core.formatTanggalIndo === "function") return Core.formatTanggalIndo(iso);
    return iso || "-";
  }
  function fmtRp(n) {
    if (window.Core && typeof Core.formatRupiah === "function") return Core.formatRupiah(Number(n) || 0);
    return "Rp " + (Number(n) || 0).toLocaleString("id-ID");
  }
  function num(v) { return Number(v) || 0; }
  function isTrue(v) { return String(v).toUpperCase() === "TRUE"; }
  function roleOf(u) { return (u?.role || "").toUpperCase(); }
  function isOwner(u) { return roleOf(u) === "OWNER"; }
  function isAdmin(u) { return roleOf(u) === "ADMIN"; }
  function isKT(u) { return roleOf(u) === "KEPALA_TOKO"; }
  function isKaryawan(u) { return roleOf(u) === "KARYAWAN"; }
  function isOwnerOrAdmin(u) { return isOwner(u) || isAdmin(u); }
  function unwrapArray(res) { return Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []); }

  // ---------- Load ----------
  async function loadCabang(force) {
    if (window.Core && typeof Core.getCabang === "function") return unwrapArray(await Core.getCabang(force === true));
    return unwrapArray(await Core.apiRead("cabang"));
  }
  async function loadUsers(force) {
    if (window.Core && typeof Core.getUsers === "function") return unwrapArray(await Core.getUsers(force === true));
    return unwrapArray(await Core.apiRead("users"));
  }
  async function loadRekapHarian() {
    const arr = unwrapArray(await Core.apiRead("rekap_harian"));
    return arr.map((r) => ({
      ...r,
      _tanggal: pilihTanggal(r),
      _cabang: String(r.cabang_id || "")
    }));
  }
  async function loadRekapUserHarian() {
    const arr = unwrapArray(await Core.apiRead("rekap_user_harian"));
    return arr.map((r) => ({
      ...r,
      _tanggal: pilihTanggal(r),
      _cabang: String(r.cabang_id || ""),
      _user: String(r.user_id || "")
    }));
  }
  async function loadPengeluaranRaw() {
    try {
      const arr = unwrapArray(await Core.apiRead("pengeluaran"));
      return arr.map((r) => ({ ...r, _tanggal: pilihTanggal(r) }));
    } catch { return []; }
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

  // ---------- Rekap helpers ----------
  function rekapHariIniSemua() {
    const tgl = tglISO();
    return _state.rekapHarian.filter((r) => r._tanggal === tgl);
  }
  function rekapBulanIniSemua() {
    const prefix = bulanBerjalanPrefix();
    return _state.rekapHarian.filter((r) => r._tanggal.startsWith(prefix));
  }
  function rekapHariIniCabang(cid) {
    const tgl = tglISO();
    return _state.rekapHarian.filter((r) => r._cabang === String(cid) && r._tanggal === tgl);
  }
  function rekapBulanIniCabang(cid) {
    const prefix = bulanBerjalanPrefix();
    return _state.rekapHarian.filter((r) => r._cabang === String(cid) && r._tanggal.startsWith(prefix));
  }
  function totalPengeluaranHariIni() {
    const tgl = tglISO();
    return _state.pengeluaran.filter((r) => r._tanggal === tgl).reduce((s, r) => s + num(r.total), 0);
  }
  function totalPengeluaranBulanIni() {
    const prefix = bulanBerjalanPrefix();
    return _state.pengeluaran.filter((r) => r._tanggal.startsWith(prefix)).reduce((s, r) => s + num(r.total), 0);
  }
  function hitungRekapUserHariIni(u) {
    const tgl = tglISO();
    return _state.rekapUserHarian.filter((r) => r._user === String(u.id) && r._tanggal === tgl);
  }
  function hitungRekapUserBulanIni(u) {
    const prefix = bulanBerjalanPrefix();
    return _state.rekapUserHarian.filter((r) => r._user === String(u.id) && r._tanggal.startsWith(prefix));
  }
  function sumField(arr, field) { return arr.reduce((s, r) => s + num(r[field]), 0); }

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

    let konten = `<div class="card card-elevated hero-card">
      <div class="hero-greeting">Halo, ${esc(u.nama)}</div>
      <div class="hero-sub">${esc(u.jabatan || u.role)}${u.cabang_id ? ` • ${esc(namaCabang(u.cabang_id))}` : ""}</div>
    </div>`;

    if (isKaryawan(u)) {
      const rUserHari = hitungRekapUserHariIni(u);
      const rUserBulan = hitungRekapUserBulanIni(u);
      const motorHari = sumField(rUserHari, "motor_dicuci");
      const gajiHari = sumField(rUserHari, "total_gaji");
      const porsiMobilHari = sumField(rUserHari, "porsi_mobil");
      const motorBulan = sumField(rUserBulan, "motor_dicuci");
      const gajiBulan = sumField(rUserBulan, "total_gaji");
      const porsiMobilBulan = sumField(rUserBulan, "porsi_mobil");

      konten += `
        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Hari Ini (${esc(fmtTglIndo(tgl))})</div>
          ${rUserHari.length > 0 ? `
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
            <div class="stat-card"><div class="stat-label">Hari Input</div><div class="stat-value">${rUserBulan.length} hari</div></div>
          </div>
          <div style="font-size:13px;color:#616161;margin-top:6px;">Detail riwayat ada di tab Riwayat.</div>
        </div>
        <div class="card card-elevated" style="margin-top:12px;"><div class="card-title">Cabang Terbaik Hari Ini</div>${renderCabangHarian()}</div>
        <div class="card card-elevated" style="margin-top:12px;"><div class="card-title">Cabang Terbaik Bulan Ini</div>${renderCabangBulanan()}</div>`;
    } else if (isKT(u)) {
      const cid = cabangIdUser(u);
      const rHari = rekapHariIniCabang(cid);
      const rBulan = rekapBulanIniCabang(cid);
      const motorHari = sumField(rHari, "total_motor");
      const target = targetHarian(cid);
      const tembus = rHari.some((r) => isTrue(r.tembus_target)) || (target > 0 && motorHari >= target);
      const motorBulan = sumField(rBulan, "total_motor");
      const mobilHari = rHari.reduce((m, r) => Math.max(m, num(r.total_mobil)), 0);
      const mobilBulan = rBulan.reduce((m, r) => Math.max(m, num(r.total_mobil)), 0);
      const hariTembus = rBulan.filter((r) => isTrue(r.tembus_target)).length;

      const rUserHari = _state.rekapUserHarian.filter((r) => r._user === String(u.id) && r._tanggal === tgl);
      const rUserBulan = _state.rekapUserHarian.filter((r) => r._user === String(u.id) && r._tanggal.startsWith(bulanBerjalanPrefix()));
      const gajiHari = sumField(rUserHari, "total_gaji");
      const gajiBulan = sumField(rUserBulan, "total_gaji");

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
            <div class="stat-card"><div class="stat-label">Target Harian</div><div class="stat-value">${target}</div></div>
          </div>
          <div class="progress" style="margin-top:10px;"><div class="progress-bar" style="width:${target > 0 ? Math.min(100, Math.round(motorHari / target * 100)) : 0}%;"></div></div>
          <div style="display:flex;justify-content:space-between;font-size:12px;color:#616161;margin-top:4px;">
            <span>${target > 0 ? Math.min(100, Math.round(motorHari / target * 100)) : 0}% tercapai</span><span>${motorHari}/${target}</span>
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
            <div class="stat-card"><div class="stat-label">Gaji Bersih Hari Ini</div><div class="stat-value" style="color:#B71C1C;">${fmtRp(gajiHari)}</div></div>
            <div class="stat-card"><div class="stat-label">Gaji Bersih Bulan Ini</div><div class="stat-value" style="color:#C9A227;">${fmtRp(gajiBulan)}</div></div>
          </div>
        </div>
        <div class="card card-elevated" style="margin-top:12px;"><div class="card-title">Cabang Terbaik Hari Ini</div>${renderCabangHarian()}</div>
        <div class="card card-elevated" style="margin-top:12px;"><div class="card-title">Cabang Terbaik Bulan Ini</div>${renderCabangBulanan()}</div>`;
    } else if (isOwnerOrAdmin(u)) {
      const rHari = rekapHariIniSemua();
      const rBulan = rekapBulanIniSemua();
      const totalMotorHari = sumField(rHari, "total_motor");
      const totalMobilHari = rHari.reduce((s, r) => s + num(r.total_mobil), 0);
      const omzetHari = sumField(rHari, "omzet_kotor");
      const porsiOwnerHari = sumField(rHari, "porsi_owner_kotor");
      const pengeluaranHari = totalPengeluaranHariIni();
      const ownerBersihHari = porsiOwnerHari - pengeluaranHari;

      const totalMotorBulan = sumField(rBulan, "total_motor");
      const totalMobilBulan = rBulan.reduce((s, r) => s + num(r.total_mobil), 0);
      const omzetBulan = sumField(rBulan, "omzet_kotor");
      const porsiOwnerBulan = sumField(rBulan, "porsi_owner_kotor");
      const pengeluaranBulan = totalPengeluaranBulanIni();
      const ownerBersihBulan = porsiOwnerBulan - pengeluaranBulan;

      konten += `
        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Ringkasan Hari Ini (${esc(fmtTglIndo(tgl))})</div>
          <div class="grid-2">
            <div class="stat-card"><div class="stat-label">Total Motor</div><div class="stat-value">${totalMotorHari}</div></div>
            <div class="stat-card"><div class="stat-label">Total Unit Mobil</div><div class="stat-value">${totalMobilHari}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Omzet Kotor</div><div class="stat-value">${fmtRp(omzetHari)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Kotor</div><div class="stat-value">${fmtRp(porsiOwnerHari)}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Pengeluaran</div><div class="stat-value">${fmtRp(pengeluaranHari)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Bersih</div><div class="stat-value" style="color:${ownerBersihHari < 0 ? "#B71C1C" : "#2E7D32"};">${fmtRp(ownerBersihHari)}</div></div>
          </div>
        </div>
        <div class="card card-elevated" style="margin-top:12px;">
          <div class="card-title">Ringkasan Bulan Ini</div>
          <div class="grid-2">
            <div class="stat-card"><div class="stat-label">Total Motor</div><div class="stat-value">${totalMotorBulan}</div></div>
            <div class="stat-card"><div class="stat-label">Total Unit Mobil</div><div class="stat-value">${totalMobilBulan}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Omzet Kotor</div><div class="stat-value">${fmtRp(omzetBulan)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Kotor</div><div class="stat-value">${fmtRp(porsiOwnerBulan)}</div></div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="stat-card"><div class="stat-label">Pengeluaran</div><div class="stat-value">${fmtRp(pengeluaranBulan)}</div></div>
            <div class="stat-card"><div class="stat-label">Pendapatan Owner Bersih</div><div class="stat-value" style="color:${ownerBersihBulan < 0 ? "#B71C1C" : "#2E7D32"};">${fmtRp(ownerBersihBulan)}</div></div>
          </div>
        </div>
        <div class="card card-elevated" style="margin-top:12px;"><div class="card-title">Cabang Terbaik Hari Ini</div>${renderCabangHarian()}</div>
        <div class="card card-elevated" style="margin-top:12px;"><div class="card-title">Cabang Terbaik Bulan Ini (3 Teratas)</div>${renderCabangBulanan()}</div>`;
    }
    c.innerHTML = konten;
  }

  // ---------- Cabang Terbaik ----------
  function renderCabangHarian() {
    const rHari = rekapHariIniSemua();
    const map = {};
    rHari.forEach((r) => { map[r._cabang] = num(r.total_motor); });
    const cabangHarian = _state.cabang.map((cb) => {
      const motor = map[String(cb.id)] || 0;
      const target = Number(cb.target_harian) || 0;
      const tembus = rHari.some((r) => r._cabang === String(cb.id) && isTrue(r.tembus_target)) || (target > 0 && motor >= target);
      return { ...cb, motor, target, tembus };
    }).sort((a, b) => b.motor - a.motor);

    if (cabangHarian.length === 0) return `<div class="empty-state">Belum ada cabang</div>`;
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

  function renderCabangBulanan() {
    const rBulan = rekapBulanIniSemua();
    const map = {};
    rBulan.forEach((r) => { map[r._cabang] = (map[r._cabang] || 0) + num(r.total_motor); });
    const cabangBulanan = _state.cabang.map((cb) => ({ ...cb, motor: map[String(cb.id)] || 0 }))
      .sort((a, b) => b.motor - a.motor).slice(0, 3);
    if (cabangBulanan.length === 0) return `<div class="empty-state">Belum ada cabang</div>`;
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

  async function initDashboard(user) {
    const u = user || getUser();
    if (!u) return;
    _state.user = u;
    renderKerangka();
    try {
      const [cabang, users, rekapHarian, rekapUserHarian, pengeluaran] = await Promise.all([
        loadCabang(true), loadUsers(true), loadRekapHarian(), loadRekapUserHarian(), loadPengeluaranRaw()
      ]);
      _state.cabang = cabang;
      _state.users = users;
      _state.rekapHarian = rekapHarian;
      _state.rekapUserHarian = rekapUserHarian;
      _state.pengeluaran = pengeluaran;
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
