/* ============================================================
 * js/riwayat.js — Tab Riwayat Laporan
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Riwayat = {};
  let _state = {
    user: null,
    tanggal: "",
    cabangFilter: "",
    data: [],
    cabang: [],
    users: [],
    tampil: 0,
    perHalaman: 20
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

  function roleOf(u) { return (u?.role || "").toUpperCase(); }
  function isOwner(u) { return roleOf(u) === "OWNER"; }
  function isAdmin(u) { return roleOf(u) === "ADMIN"; }
  function isKT(u) { return roleOf(u) === "KEPALA_TOKO"; }
  function isKaryawan(u) { return roleOf(u) === "KARYAWAN"; }
  function isOwnerOrAdmin(u) { return isOwner(u) || isAdmin(u); }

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

  async function loadLaporanRaw(filter) {
    const res = await Core.apiRead("laporan_harian", filter || {});
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  function namaCabangById(id) {
    const c = _state.cabang.find((x) => String(x.id) === String(id));
    return c ? c.nama : "-";
  }

  function namaUserById(id) {
    const u = _state.users.find((x) => String(x.id) === String(id));
    if (u) return u.nama;
    const s = String(id || "");
    if (s.toUpperCase().startsWith("FREELANCE:")) return s.slice("FREELANCE:".length).trim();
    return id || "-";
  }

  function isFreelanceRow(row) {
    return String(row.user_id || "").toUpperCase().startsWith("FREELANCE:");
  }

  function badgeMutasi(row) {
    const cat = String(row.catatan || "").toUpperCase();
    if (cat.includes("MUTASI_ASAL")) return `<span class="badge badge-orange">MUTASI ASAL</span>`;
    if (cat.includes("MUTASI_TUJUAN")) return `<span class="badge badge-orange">MUTASI TUJUAN</span>`;
    if (row.mutasi_porsi && String(row.mutasi_porsi).toUpperCase().includes("ASAL")) {
      return `<span class="badge badge-orange">MUTASI ASAL</span>`;
    }
    if (row.mutasi_porsi && String(row.mutasi_porsi).toUpperCase().includes("TUJUAN")) {
      return `<span class="badge badge-orange">MUTASI TUJUAN</span>`;
    }
    return "";
  }

  // ---------- Render Kerangka ----------
  function renderKerangka() {
    const c = document.getElementById("tab-riwayat");
    if (!c) return;
    const u = _state.user;
    const bolehFilterCabang = isOwnerOrAdmin(u);
    const cabOpt = _state.cabang.map((x) =>
      `<option value="${esc(x.id)}" ${String(_state.cabangFilter) === String(x.id) ? "selected" : ""}>${esc(x.nama)}</option>`
    ).join("");

    c.innerHTML = `
      <div class="page">
        <div class="card">
          <div class="card-title">Riwayat Laporan</div>
          <div class="form-row">
            <div class="field">
              <label for="rw-filter-tanggal">Filter Tanggal</label>
              <input type="date" id="rw-filter-tanggal" class="input" value="${esc(_state.tanggal)}">
            </div>
            ${bolehFilterCabang ? `
            <div class="field">
              <label for="rw-filter-cabang">Filter Cabang</label>
              <select id="rw-filter-cabang" class="input">
                <option value="">Semua Cabang</option>
                ${cabOpt}
              </select>
            </div>` : ""}
          </div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="rw-btn-hariini">Hari Ini</button>
            <button type="button" class="btn btn-secondary btn-sm" id="rw-btn-kemarin">Kemarin</button>
          </div>
          <div id="rw-info" style="margin-top:10px;font-size:14px;color:#616161;"></div>
        </div>
        <div id="rw-list" style="margin-top:12px;"></div>
        <div id="rw-more-wrap" style="margin-top:12px;text-align:center;display:none;">
          <button type="button" class="btn btn-secondary" id="rw-btn-more">Muat Lebih Banyak</button>
        </div>
      </div>`;

    document.getElementById("rw-filter-tanggal").addEventListener("change", (e) => {
      _state.tanggal = e.target.value || tglISO();
      muatDaftar();
    });
    const selCab = document.getElementById("rw-filter-cabang");
    if (selCab) selCab.addEventListener("change", (e) => {
      _state.cabangFilter = e.target.value;
      muatDaftar();
    });
    document.getElementById("rw-btn-hariini").addEventListener("click", () => {
      _state.tanggal = tglISO();
      document.getElementById("rw-filter-tanggal").value = _state.tanggal;
      muatDaftar();
    });
    document.getElementById("rw-btn-kemarin").addEventListener("click", () => {
      _state.tanggal = tglKemarin();
      document.getElementById("rw-filter-tanggal").value = _state.tanggal;
      muatDaftar();
    });
    document.getElementById("rw-btn-more").addEventListener("click", () => {
      _state.tampil += _state.perHalaman;
      renderList();
    });
  }

  // ---------- Render daftar ----------
  function renderList() {
    const list = document.getElementById("rw-list");
    const info = document.getElementById("rw-info");
    const moreWrap = document.getElementById("rw-more-wrap");
    if (!list) return;

    const u = _state.user;
    const total = _state.data.length;
    const tampil = Math.min(_state.tampil, total);
    const potong = _state.data.slice(0, tampil);

    if (total === 0) {
      list.innerHTML = `<div class="empty-state">Tidak ada laporan pada tanggal ini</div>`;
      info.textContent = `Menampilkan laporan tanggal ${fmtTglIndo(_state.tanggal)} — 0 data`;
      moreWrap.style.display = "none";
      return;
    }

    info.textContent = `Menampilkan laporan tanggal ${fmtTglIndo(_state.tanggal)} — ${total} data`;

    list.innerHTML = potong.map((r) => {
      const motor = Number(r.motor_dicuci) || 0;
      const um = Number(r.unit_mobil) || 0;
      const tips = Number(r.tips) || 0;
      const bonus = Number(r.bonus) || 0;
      const kasbon = Number(r.kasbon) || 0;
      const wifi = Number(r.wifi) || 0;
      const porsiMobil = Number(r.porsi_mobil) || 0;
      const totalGaji = (motor * 3000) + tips + porsiMobil + bonus - kasbon - wifi;
      const hadir = String(r.hadir).toLowerCase() !== "false";
      const tembus = String(r.tembus_target).toLowerCase() === "true";
      const freelance = isFreelanceRow(r);
      const nama = namaUserById(r.user_id);

      const badgeFreelance = freelance ? `<span class="badge badge-yellow">FREELANCE</span>` : "";
      const badgeTembus = tembus ? `<span class="badge badge-gold">TEMBUS TARGET</span>` : "";
      const badgeMut = badgeMutasi(r);

      const bolehEdit = isOwnerOrAdmin(u) || (isKT(u) && String(r.cabang_id) === String(u.cabang_id));
      const bolehHapus = isOwnerOrAdmin(u);

      return `
        <div class="card" style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div>
              <b>${esc(nama)}</b> ${badgeFreelance} ${badgeMut} ${badgeTembus}
              <div style="font-size:13px;color:#616161;">
                ${esc(fmtTglIndo(normTgl(r.tanggal)))} • ${esc(namaCabangById(r.cabang_id))} • ${hadir ? "Hadir" : "Tidak Hadir"}
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:18px;font-weight:700;color:#B71C1C;">${fmtRp(totalGaji)}</div>
              <div style="font-size:12px;color:#616161;">total gaji</div>
            </div>
          </div>
          <div style="margin-top:8px;font-size:14px;">
            <div style="display:flex;justify-content:space-between;"><span>Motor dicuci</span><span>${motor} motor</span></div>
            ${um > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Unit mobil</span><span>${um} mobil</span></div>` : ""}
            <div style="display:flex;justify-content:space-between;"><span>Tips</span><span>${fmtRp(tips)}</span></div>
            ${porsiMobil > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Porsi mobil</span><span>${fmtRp(porsiMobil)}</span></div>` : ""}
            <div style="display:flex;justify-content:space-between;"><span>Bonus</span><span>${fmtRp(bonus)}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Kasbon</span><span>${fmtRp(kasbon)}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Wifi</span><span>${fmtRp(wifi)}</span></div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
            ${bolehEdit ? `<button type="button" class="btn btn-secondary btn-sm" data-rw-edit="${esc(r.id)}">Edit</button>` : ""}
            ${bolehHapus ? `<button type="button" class="btn btn-danger btn-sm" data-rw-hapus="${esc(r.id)}">Hapus</button>` : ""}
          </div>
        </div>`;
    }).join("");

    list.querySelectorAll("[data-rw-edit]").forEach((b) => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-rw-edit");
        const row = _state.data.find((x) => String(x.id) === String(id));
        if (row) bukaFormEdit(row);
      });
    });
    list.querySelectorAll("[data-rw-hapus]").forEach((b) => {
      b.addEventListener("click", () => hapusLaporan(b.getAttribute("data-rw-hapus")));
    });

    moreWrap.style.display = total > tampil ? "block" : "none";
  }

  // ---------- Muat data sesuai role ----------
  async function muatDaftar() {
    const list = document.getElementById("rw-list");
    if (list) list.innerHTML = `<div class="loading-inline">Memuat laporan...</div>`;

    const u = _state.user;
    try {
      let data = await loadLaporanRaw(_state.tanggal ? { tanggal: _state.tanggal } : {});
      // normalisasi tanggal & fallback filter di frontend
      data = data.map((r) => ({ ...r, _tanggal: normTgl(r.tanggal) }));

      if (_state.tanggal) {
        let filtered = data.filter((r) => r._tanggal === _state.tanggal);
        if (filtered.length === 0 && data.length > 0) {
          const semua = await loadLaporanRaw();
          data = semua.map((r) => ({ ...r, _tanggal: normTgl(r.tanggal) }));
          filtered = data.filter((r) => r._tanggal === _state.tanggal);
        }
        data = filtered;
      }

      // Filter role
      if (isKT(u)) {
        data = data.filter((r) => String(r.cabang_id) === String(u.cabang_id));
      } else if (isKaryawan(u)) {
        data = data.filter((r) => String(r.user_id) === String(u.id));
      }

      // Filter cabang (Owner/Admin)
      if (_state.cabangFilter) {
        data = data.filter((r) => String(r.cabang_id) === String(_state.cabangFilter));
      }

      // Urutkan
      data.sort((a, b) => {
        const ta = String(a.tanggal || "");
        const tb = String(b.tanggal || "");
        if (ta !== tb) return tb.localeCompare(ta);
        return String(a.user_id || "").localeCompare(String(b.user_id || ""));
      });

      _state.data = data;
      _state.tampil = _state.perHalaman;
      renderList();
    } catch (err) {
      if (list) list.innerHTML = `<div class="empty-state">Gagal memuat: ${esc(err.message || err)}</div>`;
    }
  }

  // ---------- Form Edit ----------
  function modalEditHTML(row) {
    return `
      <div class="modal-overlay" id="rw-edit-overlay">
        <div class="modal-card">
          <div class="modal-header">
            <h3>Edit Laporan</h3>
            <div style="font-size:13px;color:#616161;">${esc(namaUserById(row.user_id))} • ${esc(namaCabangById(row.cabang_id))} • ${esc(fmtTglIndo(normTgl(row.tanggal)))}</div>
          </div>
          <div class="modal-body">
            <div class="form-row">
              <div class="field">
                <label for="rw-e-motor">Motor Dicuci</label>
                <input type="number" id="rw-e-motor" class="input" min="0" value="${esc(row.motor_dicuci ?? 0)}">
              </div>
              <div class="field">
                <label for="rw-e-mobil">Unit Mobil</label>
                <input type="number" id="rw-e-mobil" class="input" min="0" value="${esc(row.unit_mobil ?? 0)}">
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="rw-e-tips">Tips (Rp)</label>
                <input type="text" id="rw-e-tips" class="input" inputmode="numeric" value="${esc(row.tips ?? 0)}">
              </div>
              <div class="field">
                <label for="rw-e-bonus">Bonus (Rp)</label>
                <input type="text" id="rw-e-bonus" class="input" inputmode="numeric" value="${esc(row.bonus ?? 0)}">
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="rw-e-kasbon">Kasbon (Rp) — maks 20.000</label>
                <input type="text" id="rw-e-kasbon" class="input" inputmode="numeric" value="${esc(row.kasbon ?? 0)}">
              </div>
              <div class="field">
                <label>Wifi (wajib)</label>
                <input type="text" class="input" value="Rp 1.000" readonly>
              </div>
            </div>
            <div class="field">
              <label for="rw-e-hadir">Hadir</label>
              <select id="rw-e-hadir" class="input">
                <option value="TRUE" ${String(row.hadir).toLowerCase() !== "false" ? "selected" : ""}>Hadir</option>
                <option value="FALSE" ${String(row.hadir).toLowerCase() === "false" ? "selected" : ""}>Tidak Hadir</option>
              </select>
            </div>
            <div class="field">
              <label for="rw-e-catatan">Catatan (opsional)</label>
              <input type="text" id="rw-e-catatan" class="input" value="${esc(row.catatan || "")}">
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="rw-e-batal">Batal</button>
            <button type="button" class="btn btn-primary" id="rw-e-simpan">Simpan</button>
          </div>
        </div>
      </div>`;
  }

  function bukaFormEdit(row) {
    const lama = document.getElementById("rw-edit-overlay");
    if (lama) lama.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = modalEditHTML(row);
    document.body.appendChild(wrap.firstElementChild);
    const overlay = document.getElementById("rw-edit-overlay");
    overlay.addEventListener("click", (e) => { if (e.target === overlay) tutupFormEdit(); });
    document.getElementById("rw-e-batal").addEventListener("click", tutupFormEdit);
    document.getElementById("rw-e-simpan").addEventListener("click", () => simpanEdit(row));
    setModal(true);
  }

  function tutupFormEdit() {
    const o = document.getElementById("rw-edit-overlay");
    if (o) o.remove();
    setModal(false);
  }

  async function simpanEdit(row) {
    const motor = Number(document.getElementById("rw-e-motor").value) || 0;
    const unitMobil = Number(document.getElementById("rw-e-mobil").value) || 0;
    const tips = Core.parseAngkaRibuan(document.getElementById("rw-e-tips").value);
    const bonus = Core.parseAngkaRibuan(document.getElementById("rw-e-bonus").value);
    const kasbon = Core.parseAngkaRibuan(document.getElementById("rw-e-kasbon").value);
    const hadir = document.getElementById("rw-e-hadir").value;
    const catatan = document.getElementById("rw-e-catatan").value.trim();

    if (motor < 0 || unitMobil < 0) { toast("Motor/mobil tidak boleh negatif.", "error"); return; }
    if (kasbon > 20000) { toast("Kasbon maksimal 20.000.", "error"); return; }

    const wifi = 1000;
    const porsiMobil = Number(row.porsi_mobil) || 0;

    try {
      const changes = [];
      if (Number(row.motor_dicuci) !== motor) changes.push(`motor ${row.motor_dicuci} → ${motor}`);
      if (Number(row.unit_mobil) !== unitMobil) changes.push(`mobil ${row.unit_mobil} → ${unitMobil}`);
      if (Number(row.tips) !== tips) changes.push(`tips ${row.tips} → ${tips}`);
      if (Number(row.bonus) !== bonus) changes.push(`bonus ${row.bonus} → ${bonus}`);
      if (Number(row.kasbon) !== kasbon) changes.push(`kasbon ${row.kasbon} → ${kasbon}`);
      if (String(row.hadir).toUpperCase() !== hadir) changes.push(`hadir ${row.hadir} → ${hadir}`);

      await Core.apiUpdate("laporan_harian", row.id, {
        motor_dicuci: motor,
        unit_mobil: unitMobil,
        tips, bonus, kasbon,
        wifi,
        hadir,
        catatan,
        updated_at: new Date().toISOString()
      });

      await catatLog("EDIT_LAPORAN", `Edit laporan ${namaUserById(row.user_id)} tanggal ${fmtTglIndo(normTgl(row.tanggal))}: ${changes.join(", ") || "tanpa perubahan"}`, "KUNING");

      tutupFormEdit();
      toast("Laporan tersimpan.", "sukses");
      await muatDaftar();
    } catch (err) {
      toast("Gagal simpan: " + (err.message || err), "error");
    }
  }

  // ---------- Hapus ----------
  async function hapusLaporan(id) {
    const row = _state.data.find((x) => String(x.id) === String(id));
    if (!row) return;
    const ok = await confirm(`Yakin hapus laporan ${namaUserById(row.user_id)} tanggal ${fmtTglIndo(normTgl(row.tanggal))}?`, "Hapus Laporan");
    if (!ok) return;
    try {
      await Core.apiDelete("laporan_harian", id);
      await catatLog("HAPUS_LAPORAN", `Hapus laporan ${namaUserById(row.user_id)} tanggal ${fmtTglIndo(normTgl(row.tanggal))}`, "MERAH");
      toast("Laporan dihapus.", "sukses");
      await muatDaftar();
    } catch (err) {
      toast("Gagal hapus: " + (err.message || err), "error");
    }
  }

  // ---------- Init ----------
  async function initRiwayat(user) {
    const u = user || getUser();
    if (!u) return;
    _state.user = u;
    if (!_state.tanggal) _state.tanggal = tglISO();
    _state.cabang = await loadCabang(true);
    _state.users = await loadUsers(true);
    renderKerangka();
    await muatDaftar();
  }

  Riwayat.initRiwayat = initRiwayat;
  Riwayat.muatDaftar = muatDaftar;

  window.Riwayat = Riwayat;
})();
