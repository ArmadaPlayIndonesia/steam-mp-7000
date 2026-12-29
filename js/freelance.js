/* ============================================================
 * js/freelance.js — Master Data Freelance (lintas cabang)
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Freelance = {};
  let _cache = null;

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

  function toast(msg, tipe) {
    if (window.Core && typeof Core.showToast === "function") Core.showToast(msg, tipe || "info");
    else alert(msg);
  }

  async function confirm(pesan, judul) {
    if (window.Core && typeof Core.showConfirm === "function") return await Core.showConfirm(pesan, judul || "Konfirmasi");
    return window.confirm(pesan);
  }

  function uidBaru(prefix) {
    return (prefix || "id") + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }

  function isOwnerOrAdmin(u) {
    const r = (u?.role || "").toUpperCase();
    return r === "OWNER" || r === "ADMIN";
  }

  function namaFreelanceDariUser(u) {
    // user_id = "FREELANCE:<nama>"
    const uid = String(u?.user_id || "");
    if (uid.toUpperCase().startsWith("FREELANCE:")) return uid.slice("FREELANCE:".length).trim();
    return u?.nama || uid;
  }

  function userFreelanceId(nama) {
    return "FREELANCE:" + String(nama || "").trim();
  }

  async function catatLog(aksi, detail, statusWarna) {
    try {
      const u = getUser();
      await Core.apiInsert("log_aktivitas", {
        id: uidBaru("log"),
        timestamp: new Date().toISOString(),
        user_id: u?.id || "",
        aksi, detail,
        status_warna: statusWarna || "HIJAU",
        is_anomali: false
      });
    } catch (e) { console.warn("Gagal log:", e); }
  }

  // ---------- Data ----------
  async function loadUsersRaw(force) {
    if (window.Core && typeof Core.getUsers === "function") {
      const res = await Core.getUsers(force === true);
      return Array.isArray(res) ? res : [];
    }
    const res = await Core.apiRead("users");
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  /**
   * Ambil master freelance (role FREELANCE & aktif true).
   * Return array of { id, user_id, nama }.
   */
  async function getMasterFreelance(force) {
    if (!force && _cache) return _cache;
    const users = await loadUsersRaw(force === true);
    const list = users
      .filter((u) => String(u.role).toUpperCase() === "FREELANCE")
      .filter((u) => String(u.aktif).toLowerCase() !== "false")
      .map((u) => ({ id: u.id, user_id: u.user_id, nama: namaFreelanceDariUser(u) }))
      .sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    _cache = list;
    return list;
  }

  function clearFreelanceCache() {
    _cache = null;
    if (window.Core && typeof Core.clearCache === "function") Core.clearCache();
  }

  function cariDiMaster(nama, list) {
    const key = String(nama || "").trim().toLowerCase();
    return (list || []).find((x) => String(x.nama).trim().toLowerCase() === key);
  }

  /**
   * Tambah freelance baru ke master (sheet users, role FREELANCE, cabang_id kosong).
   * Jika nama sudah ada (case-insensitive), return yang lama (tidak dobel).
   */
  async function tambahFreelance(nama, opsi) {
    const bersih = String(nama || "").trim();
    if (!bersih) throw new Error("Nama freelance wajib diisi.");

    const list = await getMasterFreelance(true);
    const ada = cariDiMaster(bersih, list);
    if (ada) return ada;

    const row = {
      id: uidBaru("fl"),
      user_id: userFreelanceId(bersih),
      password: "-",
      nama: bersih,
      role: "FREELANCE",
      cabang_id: "",
      jabatan: "FREELANCE",
      aktif: "TRUE"
    };
    await Core.apiInsert("users", row);

    if (!opsi || opsi.log !== false) {
      await catatLog("TAMBAH_FREELANCE", `Tambah freelance ${bersih}`, "HIJAU");
    }

    clearFreelanceCache();
    return { id: row.id, user_id: row.user_id, nama: bersih };
  }

  /**
   * Hapus (nonaktifkan) freelance dari master.
   * Laporan lama tetap utuh.
   */
  async function hapusFreelance(userIdAtauId) {
    const list = await getMasterFreelance(true);
    const target = list.find(
      (x) => String(x.id) === String(userIdAtauId) || String(x.user_id) === String(userIdAtauId)
    );
    if (!target) {
      // coba cari langsung di users (mungkin sudah nonaktif)
      const users = await loadUsersRaw(true);
      const u = users.find((x) => String(x.id) === String(userIdAtauId) || String(x.user_id) === String(userIdAtauId));
      if (!u) throw new Error("Freelance tidak ditemukan.");
      await Core.apiUpdate("users", u.id, { aktif: "FALSE" });
      await catatLog("HAPUS_FREELANCE", `Nonaktifkan freelance ${namaFreelanceDariUser(u)}`, "MERAH");
      clearFreelanceCache();
      return { ok: true, id: u.id };
    }

    await Core.apiUpdate("users", target.id, { aktif: "FALSE" });
    await catatLog("HAPUS_FREELANCE", `Nonaktifkan freelance ${target.nama}`, "MERAH");
    clearFreelanceCache();
    return { ok: true, id: target.id };
  }

  // ---------- UI: Kelola Freelance (di tab Manajemen) ----------
  function renderMasterFreelance(container, list) {
    if (!container) return;
    const rows = (list || []).map((f) => `
      <div class="card" style="margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
          <div>
            <b>${esc(f.nama)}</b>
            <div style="font-size:12px;color:#616161;">ID: ${esc(f.user_id)}</div>
          </div>
          <button type="button" class="btn btn-danger btn-sm" data-fl-hapus="${esc(f.id)}">Hapus</button>
        </div>
      </div>`).join("");

    container.innerHTML = `
      <div class="field">
        <label for="fl-input-nama">Tambah Nama Freelance Baru</label>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input type="text" id="fl-input-nama" class="input" placeholder="Nama freelance" style="flex:1;min-width:160px;">
          <button type="button" class="btn btn-primary btn-sm" id="fl-btn-tambah">+ Tambah</button>
        </div>
      </div>
      <div id="fl-list" style="margin-top:10px;">
        ${list && list.length ? rows : `<div class="empty-state">Belum ada freelance terdaftar.</div>`}
      </div>`;

    const btnTambah = container.querySelector("#fl-btn-tambah");
    const inpNama = container.querySelector("#fl-input-nama");
    if (btnTambah && inpNama) {
      btnTambah.addEventListener("click", async () => {
        const nama = inpNama.value.trim();
        if (!nama) { toast("Nama freelance wajib diisi.", "error"); return; }
        try {
          await tambahFreelance(nama);
          toast("Freelance ditambahkan.", "sukses");
          inpNama.value = "";
          await initMasterFreelance(container);
        } catch (err) {
          toast("Gagal tambah: " + (err.message || err), "error");
        }
      });
    }

    container.querySelectorAll("[data-fl-hapus]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-fl-hapus");
        const target = (list || []).find((x) => String(x.id) === String(id));
        if (!target) return;
        const ok = await confirm(`Nonaktifkan freelance ${target.nama}? Laporan lama tetap utuh.`, "Hapus Freelance");
        if (!ok) return;
        try {
          await hapusFreelance(id);
          toast("Freelance dinonaktifkan.", "sukses");
          await initMasterFreelance(container);
        } catch (err) {
          toast("Gagal hapus: " + (err.message || err), "error");
        }
      });
    });
  }

  async function initMasterFreelance(containerArg) {
    const u = getUser();
    const container = containerArg || document.getElementById("mg-freelance-list");
    if (!container) return;

    if (!isOwnerOrAdmin(u)) {
      container.innerHTML = `<div class="empty-state">Kelola Freelance hanya untuk Owner & Admin.</div>`;
      return;
    }

    container.innerHTML = `<div class="loading-inline">Memuat freelance...</div>`;
    try {
      const list = await getMasterFreelance(true);
      renderMasterFreelance(container, list);
    } catch (err) {
      container.innerHTML = `<div class="empty-state">Gagal memuat freelance: ${esc(err.message || err)}</div>`;
    }
  }

  // ---------- Dropdown untuk Input Harian ----------
  /**
   * Isi <select> dengan daftar freelance + opsi "Daftarkan Nama Baru".
   * @param {HTMLSelectElement} selectEl
   * @param {string} currentValue - nama freelance terpilih (opsional)
   * @param {object} opsi - { baruLabel: "-- Daftarkan Nama Baru --", baruValue: "__BARU__" }
   */
  async function renderDropdownFreelance(selectEl, currentValue, opsi) {
    if (!selectEl) return;
    const baruLabel = opsi?.baruLabel || "-- Daftarkan Nama Baru --";
    const baruValue = opsi?.baruValue || "__BARU__";

    selectEl.innerHTML = `<option value="">-- Pilih Freelance --</option>`;
    let list = [];
    try {
      list = await getMasterFreelance(true);
    } catch (e) {
      console.warn("Gagal load master freelance:", e);
    }

    list.forEach((f) => {
      const opt = document.createElement("option");
      opt.value = f.nama;
      opt.textContent = f.nama;
      if (currentValue && String(currentValue).toLowerCase() === String(f.nama).toLowerCase()) {
        opt.selected = true;
      }
      selectEl.appendChild(opt);
    });

    const optBaru = document.createElement("option");
    optBaru.value = baruValue;
    optBaru.textContent = baruLabel;
    selectEl.appendChild(optBaru);
  }

  Freelance.getMasterFreelance = getMasterFreelance;
  Freelance.tambahFreelance = tambahFreelance;
  Freelance.hapusFreelance = hapusFreelance;
  Freelance.initMasterFreelance = initMasterFreelance;
  Freelance.renderDropdownFreelance = renderDropdownFreelance;
  Freelance.cariDiMaster = cariDiMaster;
  Freelance.clearFreelanceCache = clearFreelanceCache;
  Freelance.userFreelanceId = userFreelanceId;
  Freelance.namaFreelanceDariUser = namaFreelanceDariUser;

  window.Freelance = Freelance;
})();
