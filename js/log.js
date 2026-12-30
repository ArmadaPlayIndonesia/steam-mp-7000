/* ============================================================
 * js/log.js — Tab Log Aktivitas (OWNER & ADMIN)
 * ============================================================ */

(function () {
  "use strict";
  const Log = {};
  let _state = { tanggal: "", data: [], tampil: 0, perHalaman: 20 };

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
  function tglKemarin() {
    if (window.Core && typeof Core.tanggalKemarin === "function") return Core.tanggalKemarin();
    const d = new Date(); d.setDate(d.getDate() - 1); return tglISO(d);
  }
  function normTgl(v) {
    if (window.Core && typeof Core.normalisasiTanggal === "function") return Core.normalisasiTanggal(v);
    if (!v) return "";
    if (v instanceof Date) return tglISO(v);
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    if (!isNaN(d.getTime())) return tglISO(d);
    return "";
  }
  function pilihTanggal(row) {
    const iso = String(row.tanggal_iso || "").trim();
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    return normTgl(row.timestamp);
  }
  function fmtTanggalIndo(iso) {
    if (window.Core && typeof Core.formatTanggalIndo === "function") return Core.formatTanggalIndo(iso);
    return iso || "-";
  }
  function getNamaUser(userId) {
    if (window.Core && typeof Core.getNamaUser === "function") {
      const n = Core.getNamaUser(userId); if (n) return n;
    }
    return userId || "-";
  }
  function unwrapArray(res) { return Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []); }
  function waktuLokal(ts) {
    if (!ts) return "-";
    let d = typeof ts === "string" ? new Date(ts) : ts instanceof Date ? ts : new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    const tgl = fmtTanggalIndo(tglISO(d));
    const jam = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    return `${tgl} ${jam}`;
  }
  function warnaClass(statusWarna, isAnomali) {
    const s = String(statusWarna || "").toUpperCase();
    if (isAnomali) return "badge badge-red";
    if (s === "MERAH") return "badge badge-red";
    if (s === "KUNING") return "badge badge-yellow";
    if (s === "HIJAU") return "badge badge-green";
    return "badge badge-gold";
  }
  function labelAksi(aksi) {
    const map = {
      INPUT_HARIAN: "Input Harian", EDIT_LAPORAN: "Edit Laporan", HAPUS_LAPORAN: "Hapus Laporan",
      RESET_GAJI: "Reset Gaji", UBAH_ID: "Ubah ID", RESET_PASSWORD: "Reset Password",
      TAMBAH_CABANG: "Tambah Cabang", EDIT_CABANG: "Edit Cabang", HAPUS_CABANG: "Hapus Cabang",
      TAMBAH_USER: "Tambah User", EDIT_USER: "Edit User", HAPUS_USER: "Hapus User",
      TAMBAH_FREELANCE: "Tambah Freelance", HAPUS_FREELANCE: "Hapus Freelance",
      MUTASI_AJUAN: "Mutasi Diajukan", MUTASI_TERIMA: "Mutasi Diterima",
      MUTASI_SELESAI: "Mutasi Selesai", MUTASI_BATAL: "Mutasi Dibatalkan",
      TAMBAH_PENGELUARAN: "Tambah Pengeluaran", EDIT_PENGELUARAN: "Edit Pengeluaran",
      HAPUS_PENGELUARAN: "Hapus Pengeluaran"
    };
    return map[aksi] || aksi || "-";
  }

  function container() { return document.getElementById("tab-log"); }

  function renderKerangka() {
    const c = container();
    if (!c) return;
    c.innerHTML = `
      <div class="page">
        <div class="card card-elevated">
          <div class="card-title">Log Aktivitas</div>
          <div class="form-row">
            <div class="field">
              <label for="log-filter-tanggal">Filter Tanggal</label>
              <input type="date" id="log-filter-tanggal" class="input" value="${esc(_state.tanggal)}">
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="log-btn-hariini">Hari Ini</button>
            <button type="button" class="btn btn-secondary btn-sm" id="log-btn-kemarin">Kemarin</button>
          </div>
          <div id="log-info" style="margin-top:10px;font-size:14px;color:#616161;"></div>
        </div>
        <div id="log-list" style="margin-top:12px;"></div>
        <div id="log-more-wrap" style="margin-top:12px;text-align:center;display:none;">
          <button type="button" class="btn btn-secondary" id="log-btn-more">Muat Lebih Banyak</button>
        </div>
      </div>`;
    document.getElementById("log-filter-tanggal").addEventListener("change", (e) => {
      _state.tanggal = e.target.value || tglISO(); muatLog();
    });
    document.getElementById("log-btn-hariini").addEventListener("click", () => {
      _state.tanggal = tglISO();
      document.getElementById("log-filter-tanggal").value = _state.tanggal;
      muatLog();
    });
    document.getElementById("log-btn-kemarin").addEventListener("click", () => {
      _state.tanggal = tglKemarin();
      document.getElementById("log-filter-tanggal").value = _state.tanggal;
      muatLog();
    });
    document.getElementById("log-btn-more").addEventListener("click", () => {
      _state.tampil += _state.perHalaman; renderList();
    });
  }

  function renderList() {
    const list = document.getElementById("log-list");
    const info = document.getElementById("log-info");
    const moreWrap = document.getElementById("log-more-wrap");
    if (!list) return;
    const total = _state.data.length;
    const tampil = Math.min(_state.tampil, total);
    const potong = _state.data.slice(0, tampil);
    if (total === 0) {
      list.innerHTML = `<div class="empty-state">Belum ada aktivitas pada tanggal ini</div>`;
      info.textContent = `Menampilkan log tanggal ${fmtTanggalIndo(_state.tanggal)} — 0 aktivitas`;
      moreWrap.style.display = "none";
      return;
    }
    info.textContent = `Menampilkan log tanggal ${fmtTanggalIndo(_state.tanggal)} — ${total} aktivitas`;
    list.innerHTML = potong.map((r) => {
      const cls = warnaClass(r.status_warna, r.is_anomali === true || String(r.is_anomali).toLowerCase() === "true");
      const nama = getNamaUser(r.user_id);
      const waktu = waktuLokal(r.timestamp);
      return `
        <div class="card" style="margin-bottom:10px;${cls.includes("red") ? "border-left:4px solid #B71C1C;" : cls.includes("yellow") ? "border-left:4px solid #C9A227;" : "border-left:4px solid #2E7D32;"}">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div><b>${esc(nama)}</b></div>
            <span class="${cls}">${esc(labelAksi(r.aksi))}</span>
          </div>
          <div style="font-size:13px;color:#616161;margin-top:4px;">${esc(waktu)}</div>
          <div style="margin-top:6px;">${esc(r.detail || "-")}</div>
        </div>`;
    }).join("");
    moreWrap.style.display = total > tampil ? "block" : "none";
  }

  async function muatLog() {
    const list = document.getElementById("log-list");
    if (list) list.innerHTML = `<div class="loading-inline">Memuat log...</div>`;
    try {
      let data = unwrapArray(await Core.apiRead("log_aktivitas"));
      data = data.map((r) => ({ ...r, _tanggal: pilihTanggal(r) }));
      if (_state.tanggal) data = data.filter((r) => r._tanggal === _state.tanggal);
      data.sort((a, b) => {
        const ta = new Date(a.timestamp).getTime(), tb = new Date(b.timestamp).getTime();
        if (isNaN(ta) || isNaN(tb)) return 0;
        return tb - ta;
      });
      _state.data = data;
      _state.tampil = _state.perHalaman;
      renderList();
    } catch (err) {
      console.error("Gagal muat log:", err);
      if (list) list.innerHTML = `<div class="empty-state">Gagal memuat log: ${esc(err.message || err)}</div>`;
    }
  }

  function initLog(user) {
    const u = user || getUser();
    if (!u) return;
    const role = (u.role || "").toUpperCase();
    if (role !== "OWNER" && role !== "ADMIN") {
      const c = container();
      if (c) c.innerHTML = `<div class="empty-state">Tab Log hanya untuk Owner & Admin.</div>`;
      return;
    }
    if (!_state.tanggal) _state.tanggal = tglISO();
    renderKerangka();
    muatLog();
  }

  Log.initLog = initLog;
  Log.muatLog = muatLog;
  Log.renderList = renderList;
  window.Log = Log;
})();
