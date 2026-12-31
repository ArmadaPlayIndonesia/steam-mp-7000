/* ============================================================
 * js/core.js — Fungsi Inti (API, Cache, Tanggal, Rupiah, Modal, Toast)
 * Steam MP 7000 — final (normalisasiTanggal diperkuat)
 * ============================================================ */

(function () {
  "use strict";
  const Core = {};
  const _cache = { cabang: null, users: null, lastFetch: { cabang: 0, users: 0 } };

  function clearCache() {
    _cache.cabang = null; _cache.users = null;
    _cache.lastFetch = { cabang: 0, users: 0 };
  }

  async function api(action, data) {
    const url = (window.APP_CONFIG && APP_CONFIG.GAS_URL) || "";
    if (!url) throw new Error("GAS_URL belum diset di config.js");
    const payload = { action, data: data || {} };
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const json = await res.json();
    if (json && json.error) throw new Error(json.error);
    return json;
  }
  async function apiRead(sheet, filter) {
    const data = { sheet };
    if (filter && Object.keys(filter).length > 0) data.filter = filter;
    const res = await api("read", data);
    return (res && res.data) ? res.data : [];
  }
  async function apiInsert(sheet, row) {
    const res = await api("insert", { sheet, row: row || {} });
    return res && res.data;
  }
  async function apiUpdate(sheet, id, row) {
    const res = await api("update", { sheet, id, row: row || {} });
    return res && res.data;
  }
  async function apiDelete(sheet, id) {
    const res = await api("delete", { sheet, id });
    return res && res.data;
  }

  async function getCabang(force) {
    if (!force && _cache.cabang) return _cache.cabang;
    const data = await apiRead("cabang");
    _cache.cabang = Array.isArray(data) ? data : [];
    _cache.lastFetch.cabang = Date.now();
    return _cache.cabang;
  }
  async function getUsers(force) {
    if (!force && _cache.users) return _cache.users;
    const data = await apiRead("users");
    _cache.users = Array.isArray(data) ? data : [];
    _cache.lastFetch.users = Date.now();
    return _cache.users;
  }

  function getUserSession() {
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; }
  }

  function tanggalLokalISO(date) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  }
  function tanggalKemarin() {
    const d = new Date(); d.setDate(d.getDate() - 1); return tanggalLokalISO(d);
  }
  function bulanBerjalan() {
    const d = new Date();
    return { tahun: d.getFullYear(), bulan: d.getMonth() + 1, prefix: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` };
  }

  // Peta nama bulan Indonesia + Inggris → angka
  const BULAN_MAP = {
    jan: 1, januari: 1, january: 1,
    feb: 2, februari: 2, february: 2,
    mar: 3, maret: 3, march: 3,
    apr: 4, april: 4,
    mei: 5, may: 5,
    jun: 6, juni: 6, june: 6,
    jul: 7, juli: 7, july: 7,
    agu: 8, ags: 8, agt: 8, agustus: 8, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    okt: 10, oktober: 10, oct: 10, october: 10,
    nov: 11, nop: 11, november: 11,
    des: 12, desember: 12, dec: 12, december: 12
  };

  // Nama hari Inggris diabaikan
  const HARI_MAP = ["sun","mon","tue","wed","thu","fri","sat"];

  function normalisasiTanggal(val) {
    if (val === undefined || val === null || val === "") return "";

    // Date object
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return "";
      return tanggalLokalISO(val);
    }

    // Serial number Google Sheets
    if (typeof val === "number" && isFinite(val)) {
      if (val > 20000 && val < 60000) {
        const d = new Date(Date.UTC(1899, 11, 30) + val * 86400000);
        return tanggalLokalISO(d);
      }
    }

    const s = String(val).trim();
    if (!s) return "";

    // 1) ISO: YYYY-MM-DD atau YYYY-MM-DDTHH:mm:ss...
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;

    // 2) DD/MM/YYYY atau D/M/YYYY
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;

    // 3) DD-MM-YYYY
    m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
    if (m) return `${m[3]}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;

    // 4) "21 Des 2026" / "21 Desember 2026" (Indonesia)
    m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    if (m) {
      const bln = BULAN_MAP[m[2].toLowerCase()];
      if (bln) return `${m[3]}-${String(bln).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
    }

    // 5) "Wed Dec 23 2026" / "Mon Dec 30 2026 00:00:00 GMT+0700 ..." (Inggris)
    m = s.match(/^([A-Za-z]{3,})\s+([A-Za-z]{3,})\s+(\d{1,2})\s+(\d{4})/);
    if (m) {
      const bln = BULAN_MAP[m[2].toLowerCase()];
      if (bln) return `${m[4]}-${String(bln).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
    }

    // 6) "Dec 23 2026" (tanpa nama hari)
    m = s.match(/^([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})/);
    if (m) {
      const bln = BULAN_MAP[m[1].toLowerCase()];
      if (bln) return `${m[3]}-${String(bln).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
    }

    // 7) Fallback Date.parse
    const d = new Date(s);
    if (!isNaN(d.getTime())) return tanggalLokalISO(d);

    return "";
  }

  const NAMA_BULAN = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
  function formatTanggalIndo(iso) {
    const t = normalisasiTanggal(iso);
    if (!t) return iso || "-";
    const [y, m, d] = t.split("-");
    const bln = NAMA_BULAN[Number(m) - 1] || m;
    return `${Number(d)} ${bln} ${y}`;
  }

  function formatRupiah(n) {
    const num = Number(n) || 0;
    const s = Math.abs(num).toLocaleString("id-ID");
    return (num < 0 ? "-Rp " : "Rp ") + s;
  }
  function parseAngkaRibuan(str) {
    if (str === undefined || str === null) return 0;
    if (typeof str === "number") return str;
    let s = String(str).trim();
    const neg = s.startsWith("-");
    s = s.replace(/[^\d]/g, "");
    const n = Number(s) || 0;
    return neg ? -n : n;
  }
  function formatAngkaInput(el) {
    if (!el) return;
    el.addEventListener("input", () => {
      const neg = String(el.value).startsWith("-");
      const digits = String(el.value).replace(/[^\d]/g, "");
      if (!digits) { el.value = ""; return; }
      el.value = (neg ? "-" : "") + Number(digits).toLocaleString("id-ID");
    });
  }

  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function pastikanToastRoot() {
    let root = document.getElementById("toast-root");
    if (!root) { root = document.createElement("div"); root.id = "toast-root"; document.body.appendChild(root); }
    return root;
  }
  function showToast(msg, tipe, duration) {
    const root = pastikanToastRoot();
    const el = document.createElement("div");
    el.className = tipe === "sukses" ? "toast toast-sukses" : tipe === "error" ? "toast toast-error" : tipe === "warning" ? "toast toast-warning" : "toast";
    el.textContent = String(msg || "");
    root.appendChild(el);
    setTimeout(() => el.remove(), duration || 2500);
  }

  function showConfirm(pesan, judul) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "modal-overlay";
      overlay.style.zIndex = "99997";
      overlay.innerHTML = `
        <div class="modal-card" style="max-width:340px;">
          <div class="modal-header"><h3>${escapeHtml(judul || "Konfirmasi")}</h3></div>
          <div class="modal-body"><div style="font-size:14px;white-space:pre-line;">${escapeHtml(pesan || "")}</div></div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-cc-tidak>Batal</button>
            <button type="button" class="btn btn-primary" data-cc-ya>Ya</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      const tutup = (val) => { overlay.remove(); resolve(val); };
      overlay.querySelector("[data-cc-tidak]").addEventListener("click", () => tutup(false));
      overlay.querySelector("[data-cc-ya]").addEventListener("click", () => tutup(true));
      overlay.addEventListener("click", (e) => { if (e.target === overlay) tutup(false); });
    });
  }

  function showModal(html, opsi) {
    closeModal();
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.id = "core-modal-overlay";
    overlay.innerHTML = `<div class="modal-card">${html}</div>`;
    document.body.appendChild(overlay);
    if (opsi && opsi.closable) overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
    return overlay;
  }
  function closeModal() {
    const o = document.getElementById("core-modal-overlay");
    if (o) o.remove();
  }

  function getCabangName(cabangId) {
    if (!cabangId) return "-";
    const list = _cache.cabang || [];
    const c = list.find((x) => String(x.id) === String(cabangId));
    return c ? c.nama : "-";
  }
  function getNamaUser(userId) {
    if (!userId) return "-";
    const list = _cache.users || [];
    const u = list.find((x) => String(x.id) === String(userId) || String(x.user_id) === String(userId));
    if (u) return u.nama;
    const s = String(userId);
    if (s.toUpperCase().startsWith("FREELANCE:")) return s.slice("FREELANCE:".length).trim();
    return s;
  }
  function isRole(roleList) {
    const u = getUserSession();
    if (!u) return false;
    const r = String(u.role || "").toUpperCase();
    return (roleList || []).map((x) => String(x).toUpperCase()).includes(r);
  }
  function debounce(fn, delay) {
    let t = null;
    return function (...args) {
      if (t) clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), delay || 300);
    };
  }

  Core.api = api;
  Core.apiRead = apiRead;
  Core.apiInsert = apiInsert;
  Core.apiUpdate = apiUpdate;
  Core.apiDelete = apiDelete;
  Core.getCabang = getCabang;
  Core.getUsers = getUsers;
  Core.clearCache = clearCache;
  Core.getUserSession = getUserSession;
  Core.tanggalLokalISO = tanggalLokalISO;
  Core.tanggalKemarin = tanggalKemarin;
  Core.normalisasiTanggal = normalisasiTanggal;
  Core.formatTanggalIndo = formatTanggalIndo;
  Core.bulanBerjalan = bulanBerjalan;
  Core.formatRupiah = formatRupiah;
  Core.parseAngkaRibuan = parseAngkaRibuan;
  Core.formatAngkaInput = formatAngkaInput;
  Core.escapeHtml = escapeHtml;
  Core.showToast = showToast;
  Core.showConfirm = showConfirm;
  Core.showModal = showModal;
  Core.closeModal = closeModal;
  Core.getCabangName = getCabangName;
  Core.getNamaUser = getNamaUser;
  Core.isRole = isRole;
  Core.debounce = debounce;

  window.Core = Core;
})();
