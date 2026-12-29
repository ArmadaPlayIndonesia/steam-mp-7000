/* ============================================================
 * js/manajemen.js — Tab Manajemen (khusus OWNER & ADMIN)
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Manajemen = {};
  let _user = null;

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

  function setModal(flag) {
    if (window.Auth && typeof Auth.setModalTerbuka === "function") Auth.setModalTerbuka(flag);
  }

  function clearCache() {
    if (window.Core && typeof Core.clearCache === "function") Core.clearCache();
  }

  function isOwner(u) { return (u?.role || "").toUpperCase() === "OWNER"; }
  function isAdmin(u) { return (u?.role || "").toUpperCase() === "ADMIN"; }
  function isOwnerOrAdmin(u) { return isOwner(u) || isAdmin(u); }

  function uidBaru(prefix) {
    return (prefix || "id") + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }

  // ---------- Log aktivitas ----------
  async function catatLog(aksi, detail, statusWarna) {
    try {
      const u = getUser();
      await Core.apiInsert("log_aktivitas", {
        id: uidBaru("log"),
        timestamp: new Date().toISOString(),
        user_id: u?.id || "",
        aksi,
        detail,
        status_warna: statusWarna || "HIJAU",
        is_anomali: false
      });
    } catch (e) {
      console.warn("Gagal catat log:", e);
    }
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

  function namaCabangById(cabangList, id) {
    if (id === undefined || id === null || id === "") return "-";
    const c = (cabangList || []).find((x) => String(x.id) === String(id));
    return c ? c.nama : "-";
  }

  // ---------- Render utama ----------
  function renderKerangka() {
    const c = document.getElementById("tab-manajemen");
    if (!c) return;
    c.innerHTML = `
      <div class="page">
        <div class="card" id="mg-cabang-card">
          <div class="card-title">Manajemen Cabang</div>
          <div id="mg-cabang-list"><div class="loading-inline">Memuat cabang...</div></div>
          <div style="margin-top:12px;">
            <button type="button" class="btn btn-primary" id="mg-btn-tambah-cabang">+ Tambah Cabang</button>
          </div>
        </div>

        <div class="card" id="mg-user-card" style="margin-top:12px;">
          <div class="card-title">Manajemen User</div>
          <div id="mg-user-list"><div class="loading-inline">Memuat user...</div></div>
          <div style="margin-top:12px;">
            <button type="button" class="btn btn-primary" id="mg-btn-tambah-user">+ Tambah User</button>
          </div>
        </div>

        <div class="card" id="mg-freelance-card" style="margin-top:12px;">
          <div class="card-title">Kelola Freelance</div>
          <div id="mg-freelance-list"><div class="loading-inline">Memuat freelance...</div></div>
        </div>
      </div>`;

    document.getElementById("mg-btn-tambah-cabang").addEventListener("click", () => bukaFormCabang(null));
    document.getElementById("mg-btn-tambah-user").addEventListener("click", () => bukaFormUser(null));
  }

  // ---------- CABANG ----------
  function renderCabangList(cabang) {
    const wrap = document.getElementById("mg-cabang-list");
    if (!wrap) return;
    if (!cabang || cabang.length === 0) {
      wrap.innerHTML = `<div class="empty-state">Belum ada cabang</div>`;
      return;
    }
    wrap.innerHTML = cabang.map((c) => `
      <div class="card" style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
          <div>
            <b>${esc(c.nama)}</b>
            <div style="font-size:13px;color:#616161;">
              Target: ${esc(c.target_harian)} motor/hari • Bonus KT: ${Core.formatRupiah(c.bonus_kepala_toko)} • Karyawan: ${Core.formatRupiah(c.bonus_karyawan)}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-cabang-edit="${esc(c.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-cabang-hapus="${esc(c.id)}">Hapus</button>
          </div>
        </div>
      </div>`).join("");

    wrap.querySelectorAll("[data-cabang-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-cabang-edit");
        const row = cabang.find((x) => String(x.id) === String(id));
        if (row) bukaFormCabang(row);
      });
    });
    wrap.querySelectorAll("[data-cabang-hapus]").forEach((btn) => {
      btn.addEventListener("click", () => hapusCabang(btn.getAttribute("data-cabang-hapus"), cabang));
    });
  }

  function modalCabangHTML(row) {
    const isEdit = !!row;
    return `
      <div class="modal-overlay" id="mg-cabang-overlay">
        <div class="modal-card">
          <div class="modal-header">
            <h3>${isEdit ? "Edit Cabang" : "Tambah Cabang"}</h3>
          </div>
          <div class="modal-body">
            <div class="field">
              <label for="mg-cabang-nama">Nama Cabang</label>
              <input type="text" id="mg-cabang-nama" class="input" value="${esc(row?.nama || "")}" placeholder="Contoh: GROBOGAN">
            </div>
            <div class="field">
              <label for="mg-cabang-target">Target Harian (motor)</label>
              <input type="number" id="mg-cabang-target" class="input" min="0" value="${esc(row?.target_harian ?? 0)}">
            </div>
            <div class="field">
              <label for="mg-cabang-bkt">Bonus Tembus Target — Kepala Toko (Rp)</label>
              <input type="text" id="mg-cabang-bkt" class="input" inputmode="numeric" value="${esc(row?.bonus_kepala_toko ?? 10000)}">
            </div>
            <div class="field">
              <label for="mg-cabang-bk">Bonus Tembus Target — Karyawan (Rp)</label>
              <input type="text" id="mg-cabang-bk" class="input" inputmode="numeric" value="${esc(row?.bonus_karyawan ?? 5000)}">
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="mg-cabang-batal">Batal</button>
            <button type="button" class="btn btn-primary" id="mg-cabang-simpan">Simpan</button>
          </div>
        </div>
      </div>`;
  }

  function bukaFormCabang(row) {
    const lama = document.getElementById("mg-cabang-overlay");
    if (lama) lama.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = modalCabangHTML(row);
    document.body.appendChild(wrap.firstElementChild);
    const overlay = document.getElementById("mg-cabang-overlay");
    overlay.addEventListener("click", (e) => { if (e.target === overlay) tutupModalCabang(); });
    document.getElementById("mg-cabang-batal").addEventListener("click", tutupModalCabang);
    document.getElementById("mg-cabang-simpan").addEventListener("click", () => simpanCabang(row));
    setModal(true);
  }

  function tutupModalCabang() {
    const o = document.getElementById("mg-cabang-overlay");
    if (o) o.remove();
    setModal(false);
  }

  async function simpanCabang(row) {
    const nama = document.getElementById("mg-cabang-nama").value.trim();
    const target = parseInt(document.getElementById("mg-cabang-target").value || "0", 10);
    const bkt = Core.parseAngkaRibuan(document.getElementById("mg-cabang-bkt").value);
    const bk = Core.parseAngkaRibuan(document.getElementById("mg-cabang-bk").value);

    if (!nama) { toast("Nama cabang wajib diisi.", "error"); return; }
    if (isNaN(target) || target < 0) { toast("Target harian tidak valid.", "error"); return; }

    try {
      if (row) {
        await Core.apiUpdate("cabang", row.id, {
          nama, target_harian: target,
          bonus_kepala_toko: bkt, bonus_karyawan: bk,
          updated_at: new Date().toISOString()
        });
        await catatLog("EDIT_CABANG", `Edit cabang ${nama}`, "KUNING");
      } else {
        await Core.apiInsert("cabang", {
          id: uidBaru("cab"),
          nama, target_harian: target,
          bonus_kepala_toko: bkt, bonus_karyawan: bk
        });
        await catatLog("TAMBAH_CABANG", `Tambah cabang ${nama}`, "HIJAU");
      }
      clearCache();
      tutupModalCabang();
      toast("Cabang tersimpan.", "sukses");
      await refreshCabang();
    } catch (err) {
      toast("Gagal simpan cabang: " + (err.message || err), "error");
    }
  }

  async function hapusCabang(id, cabang) {
    const row = (cabang || []).find((x) => String(x.id) === String(id));
    if (!row) return;
    const ok = await confirm(`Yakin hapus cabang ${row.nama}? Pastikan tidak ada user & laporan terkait.`, "Hapus Cabang");
    if (!ok) return;
    try {
      const users = await loadUsers(true);
      const adaUser = users.some((u) => String(u.cabang_id) === String(id));
      if (adaUser) {
        toast("Tidak bisa hapus: masih ada user di cabang ini. Pindahkan dulu.", "error");
        return;
      }
      await Core.apiDelete("cabang", id);
      await catatLog("HAPUS_CABANG", `Hapus cabang ${row.nama}`, "MERAH");
      clearCache();
      toast("Cabang dihapus.", "sukses");
      await refreshCabang();
    } catch (err) {
      toast("Gagal hapus cabang: " + (err.message || err), "error");
    }
  }

  async function refreshCabang() {
    const cabang = await loadCabang(true);
    renderCabangList(cabang);
  }

  // ---------- USER ----------
  function renderUserList(users, cabang) {
    const wrap = document.getElementById("mg-user-list");
    if (!wrap) return;
    if (!users || users.length === 0) {
      wrap.innerHTML = `<div class="empty-state">Belum ada user</div>`;
      return;
    }
    const sorted = [...users].sort((a, b) => {
      const ra = (a.role || "").toUpperCase(), rb = (b.role || "").toUpperCase();
      const order = { OWNER: 0, ADMIN: 1, KEPALA_TOKO: 2, KARYAWAN: 3, FREELANCE: 4 };
      return (order[ra] ?? 9) - (order[rb] ?? 9);
    });

    wrap.innerHTML = sorted.map((u) => {
      const cab = u.cabang_id ? namaCabangById(cabang, u.cabang_id) : "-";
      const aktif = String(u.aktif).toLowerCase() !== "false";
      return `
        <div class="card" style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div>
              <b>${esc(u.nama)}</b>
              <div style="font-size:13px;color:#616161;">
                ID: <code>${esc(u.user_id)}</code> • ${esc(u.role)}${u.jabatan ? " (" + esc(u.jabatan) + ")" : ""} • Cabang: ${esc(cab)} • ${aktif ? "Aktif" : "Nonaktif"}
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" data-user-edit="${esc(u.id)}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm" data-user-hapus="${esc(u.id)}">Hapus</button>
            </div>
          </div>
        </div>`;
    }).join("");

    wrap.querySelectorAll("[data-user-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-user-edit");
        const row = users.find((x) => String(x.id) === String(id));
        if (row) bukaFormUser(row, cabang);
      });
    });
    wrap.querySelectorAll("[data-user-hapus]").forEach((btn) => {
      btn.addEventListener("click", () => hapusUser(btn.getAttribute("data-user-hapus"), users));
    });
  }

  function modalUserHTML(row, cabang) {
    const isEdit = !!row;
    const me = getUser();
    const ownerMe = isOwner(me);
    const cabOptions = (cabang || []).map((c) =>
      `<option value="${esc(c.id)}" ${String(row?.cabang_id) === String(c.id) ? "selected" : ""}>${esc(c.nama)}</option>`
    ).join("");

    return `
      <div class="modal-overlay" id="mg-user-overlay">
        <div class="modal-card">
          <div class="modal-header">
            <h3>${isEdit ? "Edit User" : "Tambah User"}</h3>
          </div>
          <div class="modal-body">
            <div class="field">
              <label for="mg-user-nama">Nama</label>
              <input type="text" id="mg-user-nama" class="input" value="${esc(row?.nama || "")}">
            </div>
            <div class="field">
              <label for="mg-user-userid">ID / Username Login</label>
              <input type="text" id="mg-user-userid" class="input" value="${esc(row?.user_id || "")}" placeholder="huruf/angka/underscore, min 3">
            </div>
            <div class="field">
              <label for="mg-user-pass">Password ${isEdit ? "(biarkan kosong jika tidak diubah)" : ""}</label>
              <div class="password-wrap" style="display:flex;gap:6px;align-items:center;">
                <input type="password" id="mg-user-pass" class="input" value="">
                <button type="button" class="btn-eye btn btn-secondary btn-sm" id="mg-user-eye" aria-label="Lihat Sandi">👁</button>
              </div>
            </div>
            <div class="field">
              <label for="mg-user-role">Role</label>
              <select id="mg-user-role" class="input">
                <option value="OWNER" ${row?.role === "OWNER" ? "selected" : ""}>OWNER</option>
                <option value="ADMIN" ${row?.role === "ADMIN" ? "selected" : ""}>ADMIN</option>
                <option value="KEPALA_TOKO" ${row?.role === "KEPALA_TOKO" ? "selected" : ""}>KEPALA TOKO</option>
                <option value="KARYAWAN" ${row?.role === "KARYAWAN" ? "selected" : ""}>KARYAWAN</option>
              </select>
            </div>
            <div class="field">
              <label for="mg-user-cabang">Cabang (untuk KT/Karyawan)</label>
              <select id="mg-user-cabang" class="input">
                <option value="">-- Tidak ada --</option>
                ${cabOptions}
              </select>
            </div>
            <div class="field">
              <label for="mg-user-jabatan">Jabatan</label>
              <select id="mg-user-jabatan" class="input">
                <option value="" ${!row?.jabatan ? "selected" : ""}>-- Tidak ada --</option>
                <option value="KEPALA_TOKO" ${row?.jabatan === "KEPALA_TOKO" ? "selected" : ""}>KEPALA TOKO</option>
                <option value="KARYAWAN" ${row?.jabatan === "KARYAWAN" ? "selected" : ""}>KARYAWAN</option>
              </select>
            </div>
            <div class="field">
              <label><input type="checkbox" id="mg-user-aktif" ${String(row?.aktif).toLowerCase() !== "false" ? "checked" : ""}> Aktif</label>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="mg-user-batal">Batal</button>
            <button type="button" class="btn btn-primary" id="mg-user-simpan">Simpan</button>
          </div>
        </div>
      </div>`;
  }

  function bukaFormUser(row, cabang) {
    const lama = document.getElementById("mg-user-overlay");
    if (lama) lama.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = modalUserHTML(row, cabang);
    document.body.appendChild(wrap.firstElementChild);
    const overlay = document.getElementById("mg-user-overlay");
    overlay.addEventListener("click", (e) => { if (e.target === overlay) tutupModalUser(); });
    document.getElementById("mg-user-batal").addEventListener("click", tutupModalUser);
    document.getElementById("mg-user-simpan").addEventListener("click", () => simpanUser(row));

    const eye = document.getElementById("mg-user-eye");
    const pass = document.getElementById("mg-user-pass");
    if (eye && pass) {
      eye.addEventListener("click", () => {
        pass.type = pass.type === "password" ? "text" : "password";
      });
    }
    setModal(true);
  }

  function tutupModalUser() {
    const o = document.getElementById("mg-user-overlay");
    if (o) o.remove();
    setModal(false);
  }

  async function simpanUser(row) {
    const me = getUser();
    const ownerMe = isOwner(me);

    const nama = document.getElementById("mg-user-nama").value.trim();
    const userId = document.getElementById("mg-user-userid").value.trim();
    const pass = document.getElementById("mg-user-pass").value;
    const role = document.getElementById("mg-user-role").value;
    const cabangId = document.getElementById("mg-user-cabang").value;
    const jabatan = document.getElementById("mg-user-jabatan").value;
    const aktif = document.getElementById("mg-user-aktif").checked;

    if (!nama) { toast("Nama wajib diisi.", "error"); return; }
    if (!/^[a-zA-Z0-9_]{3,}$/.test(userId)) {
      toast("ID minimal 3 karakter, hanya huruf/angka/underscore.", "error"); return;
    }
    if (!row && !pass) { toast("Password wajib diisi untuk user baru.", "error"); return; }

    try {
      const users = await loadUsers(true);
      const dupe = users.find((u) => String(u.user_id).toLowerCase() === userId.toLowerCase() && String(u.id) !== String(row?.id));
      if (dupe) { toast("ID sudah dipakai user lain.", "error"); return; }

      // Aturan: Admin tidak bisa edit ID Owner / sesama Admin
      if (row && !ownerMe) {
        const targetRole = (row.role || "").toUpperCase();
        if (targetRole === "OWNER" || targetRole === "ADMIN") {
          if (String(row.user_id) !== userId) {
            toast("Admin tidak boleh mengubah ID Owner / sesama Admin.", "error"); return;
          }
        }
      }

      const payload = {
        nama, user_id: userId, role,
        cabang_id: cabangId || "",
        jabatan: jabatan || "",
        aktif: aktif ? "TRUE" : "FALSE"
      };
      if (pass) payload.password = pass;

      if (row) {
        const idLama = String(row.user_id);
        await Core.apiUpdate("users", row.id, payload);
        if (idLama !== userId) {
          await catatLog("UBAH_ID", `ID ${idLama} → ${userId} oleh ${me?.nama || "-"}`, "KUNING");
        } else {
          await catatLog("EDIT_USER", `Edit user ${nama}`, "KUNING");
        }
        if (pass) {
          await catatLog("RESET_PASSWORD", `Reset password untuk ${nama} (${userId})`, "KUNING");
        }
      } else {
        await Core.apiInsert("users", { id: uidBaru("usr"), ...payload });
        await catatLog("TAMBAH_USER", `Tambah user ${nama} (${userId})`, "HIJAU");
      }

      clearCache();
      tutupModalUser();
      toast("User tersimpan.", "sukses");
      await refreshUser();
    } catch (err) {
      toast("Gagal simpan user: " + (err.message || err), "error");
    }
  }

  async function hapusUser(id, users) {
    const row = (users || []).find((x) => String(x.id) === String(id));
    if (!row) return;
    const me = getUser();
    if (!isOwner(me) && (row.role || "").toUpperCase() === "OWNER") {
      toast("Admin tidak boleh menghapus Owner.", "error"); return;
    }
    const ok = await confirm(`Nonaktifkan user ${row.nama} (${row.user_id})? Laporan lama tetap utuh.`, "Hapus User");
    if (!ok) return;
    try {
      await Core.apiUpdate("users", id, { aktif: "FALSE" });
      await catatLog("HAPUS_USER", `Nonaktifkan user ${row.nama} (${row.user_id})`, "MERAH");
      clearCache();
      toast("User dinonaktifkan.", "sukses");
      await refreshUser();
    } catch (err) {
      toast("Gagal hapus user: " + (err.message || err), "error");
    }
  }

  async function refreshUser() {
    const users = await loadUsers(true);
    const cabang = await loadCabang(true);
    renderUserList(users, cabang);
  }

  // ---------- FREELANCE ----------
  function renderFreelanceArea() {
    const wrap = document.getElementById("mg-freelance-list");
    if (!wrap) return;
    if (window.Freelance && typeof Freelance.initMasterFreelance === "function") {
      try {
        Freelance.initMasterFreelance(wrap);
        return;
      } catch (e) {
        console.warn("Freelance init gagal:", e);
      }
    }
    wrap.innerHTML = `<div class="empty-state">Fitur freelance belum tersedia.</div>`;
  }

  // ---------- INIT ----------
  async function initManajemen(user) {
    const u = user || getUser();
    if (!u) return;
    if (!isOwnerOrAdmin(u)) {
      const c = document.getElementById("tab-manajemen");
      if (c) c.innerHTML = `<div class="empty-state">Tab Manajemen hanya untuk Owner & Admin.</div>`;
      return;
    }
    _user = u;
    renderKerangka();

    try {
      const [cabang, users] = await Promise.all([loadCabang(true), loadUsers(true)]);
      renderCabangList(cabang);
      renderUserList(users, cabang);
    } catch (err) {
      const wrap = document.getElementById("mg-cabang-list");
      if (wrap) wrap.innerHTML = `<div class="empty-state">Gagal memuat: ${esc(err.message || err)}</div>`;
    }
    renderFreelanceArea();
  }

  Manajemen.initManajemen = initManajemen;
  Manajemen.bukaFormCabang = bukaFormCabang;
  Manajemen.bukaFormUser = bukaFormUser;

  window.Manajemen = Manajemen;
})();
