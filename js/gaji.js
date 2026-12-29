/* ============================================================
 * js/gaji.js — Tab Gaji (khusus OWNER & ADMIN) + Slip Gaji
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Gaji = {};
  let _state = {
    user: null,
    cabang: [],
    users: [],
    laporan: [],
    logReset: [],
    periodeMode: "bulan", // "hari" | "bulan" | "tanggal"
    tanggal: "",
    bulan: "",
    tampilPerCabang: {}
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
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function tglISO(d) {
    if (window.Core && typeof Core.tanggalLokalISO === "function") return Core.tanggalLokalISO(d || new Date());
    const x = d || new Date();
    const y = x.getFullYear();
    const m = String(x.getMonth() + 1).padStart(2, "0");
    const dd = String(x.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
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

  async function confirm(pesan, judul) {
    if (window.Core && typeof Core.showConfirm === "function") return await Core.showConfirm(pesan, judul || "Konfirmasi");
    return window.confirm(pesan);
  }

  function setModal(flag) {
    if (window.Auth && typeof Auth.setModalTerbuka === "function") Auth.setModalTerbuka(flag);
  }

  function uidBaru(prefix) {
    return (prefix || "id") + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }

  function isOwnerOrAdmin(u) {
    const r = (u?.role || "").toUpperCase();
    return r === "OWNER" || r === "ADMIN";
  }

  async function catatLog(aksi, detail, statusWarna) {
    try {
      const u = getUser();
      await Core.apiInsert("log_aktivitas", {
        id: uidBaru("log"),
        timestamp: new Date().toISOString(),
        user_id: u?.id || "",
        aksi, detail,
        status_warna: statusWarna || "KUNING",
        is_anomali: false
      });
    } catch (e) { console.warn("Gagal log:", e); }
  }

  // ---------- Data ----------
  async function loadCabang(force) {
    if (window.Core && typeof Core.getCabang === "function") return await Core.getCabang(force === true);
    const res = await Core.apiRead("cabang");
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  async function loadUsers(force) {
    if (window.Core && typeof Core.getUsers === "function") return await Core.getUsers(force === true);
    const res = await Core.apiRead("users");
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  async function loadLaporanRaw() {
    const res = await Core.apiRead("laporan_harian");
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  async function loadLogReset() {
    try {
      const res = await Core.apiRead("log_aktivitas");
      const arr = Array.isArray(res) ? res : (res && res.data) || [];
      return arr.filter((r) => String(r.aksi).toUpperCase() === "RESET_GAJI");
    } catch { return []; }
  }

  function namaCabangById(id) {
    const c = _state.cabang.find((x) => String(x.id) === String(id));
    return c ? c.nama : "-";
  }

  function periodeFilter() {
    if (_state.periodeMode === "hari") {
      return { dari: _state.tanggal, sampai: _state.tanggal, label: fmtTglIndo(_state.tanggal) };
    }
    if (_state.periodeMode === "bulan") {
      const b = _state.bulan || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
      const [y, m] = b.split("-");
      const dari = `${y}-${m}-01`;
      const akhir = new Date(Number(y), Number(m), 0).getDate();
      const sampai = `${y}-${m}-${String(akhir).padStart(2, "0")}`;
      return { dari, sampai, label: b };
    }
    return { dari: _state.tanggal, sampai: _state.tanggal, label: fmtTglIndo(_state.tanggal) };
  }

  function dalamPeriode(tgl, p) {
    if (!tgl) return false;
    return tgl >= p.dari && tgl <= p.sampai;
  }

  // Cari timestamp reset terakhir untuk user
  function resetTerakhirUser(userId) {
    const list = _state.logReset
      .filter((r) => String(r.detail || "").includes(String(userId)) || String(r.detail || "").includes(String(userId)))
      .map((r) => {
        // coba ambil tanggal reset dari timestamp
        let d = r.timestamp;
        if (typeof d === "string") d = new Date(d);
        else if (!(d instanceof Date)) d = new Date(Number(d));
        return isNaN(d.getTime()) ? null : d;
      })
      .filter(Boolean)
      .sort((a, b) => b.getTime() - a.getTime());
    return list[0] || null;
  }

  // ---------- Perhitungan gaji per user ----------
  function hitungGajiUser(user, laporanUser, p) {
    const resetTerakhir = resetTerakhirUser(user.user_id);
    const resetIso = resetTerakhir ? tglISO(resetTerakhir) : "";

    let motor = 0, unitMobil = 0, tips = 0, bonus = 0, kasbon = 0, wifi = 0, porsiMobil = 0;
    const rincian = [];

    laporanUser.forEach((r) => {
      const tgl = normTgl(r.tanggal);
      if (!dalamPeriode(tgl, p)) return;
      if (resetIso && tgl < resetIso) return;

      const m = Number(r.motor_dicuci) || 0;
      const um = Number(r.unit_mobil) || 0;
      const t = Number(r.tips) || 0;
      const b = Number(r.bonus) || 0;
      const k = Number(r.kasbon) || 0;
      const w = Number(r.wifi) || 0;
      const pm = Number(r.porsi_mobil) || 0;

      motor += m;
      unitMobil += um;
      tips += t;
      bonus += b;
      kasbon += k;
      wifi += w;
      porsiMobil += pm;

      const gajiBaris = (m * 3000) + t + pm + b - k - w;
      rincian.push({
        tanggal: tgl,
        cabang: namaCabangById(r.cabang_id),
        motor: m,
        unitMobil: um,
        tips: t,
        bonus: b,
        kasbon: k,
        wifi: w,
        porsiMobil: pm,
        total: gajiBaris,
        catatan: r.catatan || ""
      });
    });

    const total = (motor * 3000) + tips + porsiMobil + bonus - kasbon - wifi;
    return { motor, unitMobil, tips, bonus, kasbon, wifi, porsiMobil, total, rincian, resetTerakhir: resetIso };
  }

  // ---------- Render Kerangka ----------
  function renderKerangka() {
    const c = document.getElementById("tab-gaji");
    if (!c) return;
    const now = new Date();
    if (!_state.bulan) _state.bulan = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    if (!_state.tanggal) _state.tanggal = tglISO();

    c.innerHTML = `
      <div class="page">
        <div class="card">
          <div class="card-title">Rekap Gaji Karyawan</div>
          <div class="form-row">
            <div class="field">
              <label for="gj-periode-mode">Periode</label>
              <select id="gj-periode-mode" class="input">
                <option value="bulan" ${_state.periodeMode === "bulan" ? "selected" : ""}>Bulan Ini</option>
                <option value="hari" ${_state.periodeMode === "hari" ? "selected" : ""}>Tanggal Tertentu</option>
              </select>
            </div>
            <div class="field" id="gj-bulan-wrap" style="${_state.periodeMode === "bulan" ? "" : "display:none;"}">
              <label for="gj-bulan">Bulan</label>
              <input type="month" id="gj-bulan" class="input" value="${esc(_state.bulan)}">
            </div>
            <div class="field" id="gj-tanggal-wrap" style="${_state.periodeMode === "hari" ? "" : "display:none;"}">
              <label for="gj-tanggal">Tanggal</label>
              <input type="date" id="gj-tanggal" class="input" value="${esc(_state.tanggal)}">
            </div>
          </div>
          <div style="font-size:13px;color:#616161;margin-top:6px;">
            Tips manual, wifi wajib Rp1.000 (mutasi hanya 1× di cabang tujuan), unit mobil Rp20.000 (porsi pekerja Rp8.000).
          </div>
        </div>

        <div class="card" style="margin-top:12px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div class="card-title" style="margin:0;">Daftar Karyawan</div>
            <button type="button" class="btn btn-danger btn-sm" id="gj-btn-reset">Reset Gaji Terpilih</button>
          </div>
          <div id="gj-info" style="margin-top:8px;font-size:13px;color:#616161;"></div>
          <div id="gj-list" style="margin-top:10px;"></div>
        </div>
      </div>`;

    document.getElementById("gj-periode-mode").addEventListener("change", (e) => {
      _state.periodeMode = e.target.value;
      document.getElementById("gj-bulan-wrap").style.display = _state.periodeMode === "bulan" ? "" : "none";
      document.getElementById("gj-tanggal-wrap").style.display = _state.periodeMode === "hari" ? "" : "none";
      renderList();
    });
    document.getElementById("gj-bulan").addEventListener("change", (e) => {
      _state.bulan = e.target.value;
      renderList();
    });
    document.getElementById("gj-tanggal").addEventListener("change", (e) => {
      _state.tanggal = e.target.value;
      renderList();
    });
    document.getElementById("gj-btn-reset").addEventListener("click", resetGajiTerpilih);
  }

  // ---------- Render daftar ----------
  function renderList() {
    const list = document.getElementById("gj-list");
    const info = document.getElementById("gj-info");
    if (!list) return;

    const p = periodeFilter();
    const usersAktif = _state.users.filter((u) => String(u.aktif).toLowerCase() !== "false");
    const karyawan = usersAktif.filter((u) => {
      const r = String(u.role).toUpperCase();
      return r === "KARYAWAN" || r === "KEPALA_TOKO";
    });

    if (karyawan.length === 0) {
      list.innerHTML = `<div class="empty-state">Belum ada karyawan</div>`;
      info.textContent = `Periode ${p.label} — 0 karyawan`;
      return;
    }

    // Kelompok per cabang
    const byCabang = {};
    karyawan.forEach((u) => {
      const cid = String(u.cabang_id || "tanpa");
      if (!byCabang[cid]) byCabang[cid] = [];
      byCabang[cid].push(u);
    });

    info.textContent = `Periode ${p.label}`;

    let html = "";
    Object.keys(byCabang).forEach((cid) => {
      const cabNama = cid === "tanpa" ? "Tanpa Cabang" : namaCabangById(cid);
      html += `<div class="card" style="margin-bottom:10px;">
        <div class="card-title" style="margin-bottom:8px;">${esc(cabNama)}</div>`;
      byCabang[cid].forEach((u) => {
        const lapUser = _state.laporan.filter((r) => String(r.user_id) === String(u.id));
        const g = hitungGajiUser(u, lapUser, p);
        const resetLbl = g.resetTerakhir ? ` <span class="badge badge-yellow">Reset ${esc(fmtTglIndo(g.resetTerakhir))}</span>` : "";
        html += `
          <div class="card" style="margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
              <div>
                <input type="checkbox" class="gj-check" data-gj-check="${esc(u.id)}" style="margin-right:6px;">
                <b>${esc(u.nama)}</b> ${esc(u.jabatan || u.role)} ${resetLbl}
                <div style="font-size:12px;color:#616161;">Motor: ${g.motor} • Mobil: ${g.unitMobil} • Tips: ${fmtRp(g.tips)} • Bonus: ${fmtRp(g.bonus)} • Kasbon: ${fmtRp(g.kasbon)} • Wifi: ${fmtRp(g.wifi)}</div>
              </div>
              <div style="text-align:right;">
                <div style="font-size:18px;font-weight:700;color:#B71C1C;">${fmtRp(g.total)}</div>
                <button type="button" class="btn btn-secondary btn-sm" data-gj-slip="${esc(u.id)}">Lihat Slip</button>
              </div>
            </div>
          </div>`;
      });
      html += `</div>`;
    });
    list.innerHTML = html;

    list.querySelectorAll("[data-gj-slip]").forEach((b) => {
      b.addEventListener("click", () => {
        const uid = b.getAttribute("data-gj-slip");
        const u = _state.users.find((x) => String(x.id) === String(uid));
        if (u) bukaSlip(u);
      });
    });
  }

  // ---------- Slip Gaji ----------
  function bukaSlip(userObj) {
    const p = periodeFilter();
    const lapUser = _state.laporan.filter((r) => String(r.user_id) === String(userObj.id));
    const g = hitungGajiUser(userObj, lapUser, p);

    const rows = g.rincian.map((r) => `
      <tr>
        <td>${esc(fmtTglIndo(r.tanggal))}</td>
        <td>${esc(r.cabang)}</td>
        <td style="text-align:right;">${r.motor}</td>
        <td style="text-align:right;">${r.unitMobil}</td>
        <td style="text-align:right;">${fmtRp(r.tips)}</td>
        <td style="text-align:right;">${fmtRp(r.porsiMobil)}</td>
        <td style="text-align:right;">${fmtRp(r.bonus)}</td>
        <td style="text-align:right;">${fmtRp(r.kasbon)}</td>
        <td style="text-align:right;">${fmtRp(r.wifi)}</td>
        <td style="text-align:right;"><b>${fmtRp(r.total)}</b></td>
      </tr>`).join("");

    const html = `
      <div class="modal-overlay" id="gj-slip-overlay">
        <div class="modal-card" style="max-width:100%;">
          <div class="modal-header">
            <h3>Slip Gaji — ${esc(userObj.nama)}</h3>
            <div style="font-size:13px;color:#616161;">${esc(userObj.jabatan || userObj.role)} • ${esc(namaCabangById(userObj.cabang_id))} • Periode ${esc(p.label)}</div>
          </div>
          <div class="modal-body">
            <div class="table-wrap" style="overflow-x:auto;">
              <table style="width:100%;border-collapse:collapse;font-size:12px;">
                <thead>
                  <tr>
                    <th>Tanggal</th><th>Cabang</th><th>Motor</th><th>Mobil</th>
                    <th>Tips</th><th>Porsi Mobil</th><th>Bonus</th><th>Kasbon</th><th>Wifi</th><th>Total</th>
                  </tr>
                </thead>
                <tbody>${rows || `<tr><td colspan="10" style="text-align:center;padding:10px;">Belum ada laporan di periode ini.</td></tr>`}</tbody>
              </table>
            </div>
            <div style="margin-top:10px;font-size:14px;">
              <b>Total Gaji Bersih: ${fmtRp(g.total)}</b>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="gj-slip-tutup">Tutup</button>
          </div>
        </div>
      </div>`;

    const lama = document.getElementById("gj-slip-overlay");
    if (lama) lama.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = html;
    document.body.appendChild(wrap.firstElementChild);

    document.getElementById("gj-slip-tutup").addEventListener("click", () => {
      const o = document.getElementById("gj-slip-overlay");
      if (o) o.remove();
      setModal(false);
    });
    setModal(true);
  }

  // ---------- Reset Gaji Terpilih ----------
  async function resetGajiTerpilih() {
    const checks = Array.from(document.querySelectorAll(".gj-check:checked"));
    if (checks.length === 0) {
      toast("Pilih minimal 1 karyawan untuk di-reset.", "error");
      return;
    }
    const ids = checks.map((c) => c.getAttribute("data-gj-check"));
    const targetUsers = _state.users.filter((u) => ids.includes(String(u.id)));
    const namaList = targetUsers.map((u) => u.nama).join(", ");

    const ok = await confirm(`Yakin reset gaji untuk ${targetUsers.length} karyawan terpilih?\n(${namaList})\nHitungan gaji mereka akan dimulai dari 0.`, "Reset Gaji");
    if (!ok) return;

    try {
      const now = new Date().toISOString();
      for (const u of targetUsers) {
        await Core.apiInsert("log_aktivitas", {
          id: uidBaru("log"),
          timestamp: now,
          user_id: _state.user?.id || "",
          aksi: "RESET_GAJI",
          detail: `Reset gaji untuk ${u.nama} (${u.user_id})`,
          status_warna: "KUNING",
          is_anomali: false
        });
      }
      _state.logReset = await loadLogReset();
      toast("Gaji terpilih berhasil di-reset.", "sukses");
      renderList();
    } catch (err) {
      toast("Gagal reset: " + (err.message || err), "error");
    }
  }

  // ---------- Init ----------
  async function initGaji(user) {
    const u = user || getUser();
    if (!u) return;
    _state.user = u;
    if (!isOwnerOrAdmin(u)) {
      const c = document.getElementById("tab-gaji");
      if (c) c.innerHTML = `<div class="empty-state">Tab Gaji hanya untuk Owner & Admin.</div>`;
      return;
    }
    const now = new Date();
    _state.bulan = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    _state.tanggal = tglISO();
    _state.cabang = await loadCabang(true);
    _state.users = await loadUsers(true);
    _state.laporan = await loadLaporanRaw();
    _state.logReset = await loadLogReset();
    renderKerangka();
    renderList();
  }

  Gaji.initGaji = initGaji;
  Gaji.bukaSlip = bukaSlip;
  Gaji.renderList = renderList;

  window.Gaji = Gaji;
})();
