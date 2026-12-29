/* ============================================================
 * js/core.js — Fungsi Inti (API, Cache, Tanggal, Rupiah, Modal, Toast)
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Core = {};

  // ---------- Cache ----------
  const _cache = {
    cabang: null,
    users: null,
    lastFetch: { cabang: 0, users: 0 }
  };

  function clearCache() {
    _cache.cabang = null;
    _cache.users = null;
    _cache.lastFetch = { cabang: 0, users: 0 };
  }

  // ---------- API ----------
  async function api(action, data) {
    const url = (window.APP_CONFIG && APP_CONFIG.GAS_URL) || "";
    if (!url) throw new Error("GAS_URL belum diset di config.js");
    const payload = { action: action, data: data || {} };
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
    const data = { sheet: sheet };
    if (filter && Object.keys(filter).length > 0) data.filter = filter;
    const res = await api("read", data);
    return (res && res.data) ? res.data : [];
  }

  async function apiInsert(sheet, row) {
    const res = await api("insert", { sheet: sheet, row: row || {} });
    return res && res.data;
  }

  async function apiUpdate(sheet, id, row) {
    const res = await api("update", { sheet: sheet, id: id, row: row || {} });
    return res && res.data;
  }

  async function apiDelete(sheet, id) {
    const res = await api("delete", { sheet: sheet, id: id });
    return res && res.data;
  }

  // ---------- Cache cabang/users ----------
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

  // ---------- Session ----------
  function getUserSession() {
    try { return JSON.parse(localStorage.getItem("user") || "null"); }
    catch { return null; }
  }

  // ---------- Tanggal ----------
  function tanggalLokalISO(date) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  }

  function tanggalKemarin() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return tanggalLokalISO(d);
  }

  function normalisasiTanggal(val) {
    if (val === undefined || val === null || val === "") return "";
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return "";
      return tanggalLokalISO(val);
    }
    const s = String(val).trim();
    if (!s) return "";

    // ISO YYYY-MM-DD...
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;

    // DD/MM/YYYY
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;

    // DD-MM-YYYY
    m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;

    // Coba Date parse
    const d = new Date(s);
    if (!isNaN(d.getTime())) return tanggalLokalISO(d);

    return "";
  }

  const NAMA_BULAN = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
  ];

  function formatTanggalIndo(iso) {
    const t = normalisasiTanggal(iso);
    if (!t) return iso || "-";
    const [y, m, d] = t.split("-");
    const idx = Number(m) - 1;
    const bln = NAMA_BULAN[idx] || m;
    return `${Number(d)} ${bln} ${y}`;
  }

  function bulanBerjalan() {
    const d = new Date();
    return {
      tahun: d.getFullYear(),
      bulan: d.getMonth() + 1,
      prefix: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    };
  }

  // ---------- Angka & Rupiah ----------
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
      const num = Number(digits);
      el.value = (neg ? "-" : "") + num.toLocaleString("id-ID");
    });
  }

  // ---------- Escape ----------
  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  // ---------- Toast ----------
  function pastikanToastRoot() {
    let root = document.getElementById("toast-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "toast-root";
      root.style.cssText = "position:fixed;left:0;right:0;bottom:80px;z-index:99998;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;padding:0 16px;";
      document.body.appendChild(root);
    }
    return root;
  }

  function showToast(msg, tipe, duration) {
    const root = pastikanToastRoot();
    const el = document.createElement("div");
    const cls = tipe === "sukses" ? "toast toast-sukses"
      : tipe === "error" ? "toast toast-error"
      : tipe === "warning" ? "toast toast-warning"
      : "toast";
    el.className = cls;
    el.textContent = String(msg || "");
    el.style.cssText += "pointer-events:auto;";
    root.appendChild(el);
    setTimeout(() => { el.remove(); }, duration || 2500);
  }

  // ---------- Confirm ----------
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
      function tutup(val) {
        overlay.remove();
        resolve(val);
      }
      overlay.querySelector("[data-cc-tidak]").addEventListener("click", () => tutup(false));
      overlay.querySelector("[data-cc-ya]").addEventListener("click", () => tutup(true));
      overlay.addEventListener("click", (e) => { if (e.target === overlay) tutup(false); });
    });
  }

  // ---------- Modal generik ----------
  function showModal(html, opsi) {
    closeModal();
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.id = "core-modal-overlay";
    overlay.innerHTML = `<div class="modal-card">${html}</div>`;
    document.body.appendChild(overlay);
    if (opsi && opsi.closable) {
      overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
    }
    return overlay;
  }

  function closeModal() {
    const o = document.getElementById("core-modal-overlay");
    if (o) o.remove();
  }

  // ---------- Lookup ----------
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

  // ---------- Expose ----------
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
