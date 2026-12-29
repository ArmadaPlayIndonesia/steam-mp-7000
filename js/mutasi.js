/* ============================================================
 * js/mutasi.js — Menu Mutasi (pengajuan, penerimaan, penyelesaian)
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Mutasi = {};
  let _state = {
    user: null,
    data: [],
    cabang: [],
    users: [],
    filterStatus: "",
    tanggalDari: "",
    tanggalSampai: "",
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

  async function loadMutasiRaw(filter) {
    const res = await Core.apiRead("mutasi", filter || {});
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  function namaCabangById(id) {
    const c = _state.cabang.find((x) => String(x.id) === String(id));
    return c ? c.nama : "-";
  }

  function namaUserById(id) {
    const u = _state.users.find((x) => String(x.id) === String(id));
    return u ? u.nama : (id ? String(id) : "-");
  }

  function ktCabang(cabangId) {
    return _state.users.find((u) =>
      String(u.cabang_id) === String(cabangId) &&
      (String(u.role).toUpperCase() === "KEPALA_TOKO" || String(u.jabatan).toUpperCase() === "KEPALA_TOKO")
    );
  }

  function labelJenis(j) {
    const s = String(j || "").toUpperCase();
    return s === "MENETAP" ? "Menetap" : s === "SEMENTARA" ? "Sementara" : (j || "-");
  }

  function badgeStatus(status) {
    const s = String(status || "").toUpperCase();
    const map = {
      MENUNGGU: "badge badge-yellow",
      AKTIF: "badge badge-gold",
      SELESAI: "badge badge-green",
      BATAL: "badge badge-red"
    };
    return map[s] || "badge";
  }

  // ---------- Kerangka ----------
  function renderKerangka() {
    const c = document.getElementById("tab-mutasi");
    if (!c) return;
    const u = _state.user;
    const bisaAjukan = isOwnerOrAdmin(u) || isKT(u);

    c.innerHTML = `
      <div class="page">
        <div class="card">
          <div class="card-title">Menu Mutasi</div>
          <div style="font-size:13px;color:#616161;margin-bottom:10px;">
            Mutasi karyawan antar cabang. Diajukan oleh Kepala Toko asal, diterima Kepala Toko tujuan.
            Mutasi menetap otomatis memindahkan karyawan ke cabang tujuan.
          </div>
          ${bisaAjukan ? `<button type="button" class="btn btn-primary" id="mt-btn-ajukan">+ Ajukan Mutasi</button>` : ""}
          <div class="form-row" style="margin-top:10px;">
            <div class="field">
              <label for="mt-filter-status">Filter Status</label>
              <select id="mt-filter-status" class="input">
                <option value="">Semua</option>
                <option value="MENUNGGU">Menunggu</option>
                <option value="AKTIF">Aktif</option>
                <option value="SELESAI">Selesai</option>
                <option value="BATAL">Batal</option>
              </select>
            </div>
            <div class="field">
              <label for="mt-filter-dari">Dari Tanggal</label>
              <input type="date" id="mt-filter-dari" class="input" value="${esc(_state.tanggalDari)}">
            </div>
            <div class="field">
              <label for="mt-filter-sampai">Sampai Tanggal</label>
              <input type="date" id="mt-filter-sampai" class="input" value="${esc(_state.tanggalSampai)}">
            </div>
          </div>
          <div id="mt-info" style="margin-top:8px;font-size:13px;color:#616161;"></div>
        </div>

        <div id="mt-list" style="margin-top:12px;"></div>
        <div id="mt-more-wrap" style="margin-top:12px;text-align:center;display:none;">
          <button type="button" class="btn btn-secondary" id="mt-btn-more">Muat Lebih Banyak</button>
        </div>
      </div>`;

    const btnAjukan = document.getElementById("mt-btn-ajukan");
    if (btnAjukan) btnAjukan.addEventListener("click", bukaFormAjukan);

    document.getElementById("mt-filter-status").addEventListener("change", (e) => {
      _state.filterStatus = e.target.value;
      muatDaftar();
    });
    document.getElementById("mt-filter-dari").addEventListener("change", (e) => {
      _state.tanggalDari = e.target.value;
      muatDaftar();
    });
    document.getElementById("mt-filter-sampai").addEventListener("change", (e) => {
      _state.tanggalSampai = e.target.value;
      muatDaftar();
    });
    document.getElementById("mt-btn-more").addEventListener("click", () => {
      _state.tampil += _state.perHalaman;
      renderList();
    });
  }

  // ---------- Daftar ----------
  function statusPerluDiselesaikan(row) {
    if (String(row.status).toUpperCase() !== "AKTIF") return false;
    if (String(row.jenis).toUpperCase() !== "SEMENTARA") return false;
    const selesai = normTgl(row.tanggal_selesai);
    if (!selesai) return false;
    return tglISO() > selesai;
  }

  function bolehTerima(row, u) {
    if (String(row.status).toUpperCase() !== "MENUNGGU") return false;
    if (isOwnerOrAdmin(u)) return true;
    if (isKT(u) && String(row.cabang_tujuan_id) === String(u.cabang_id)) return true;
    return false;
  }

  function bolehSelesaikan(row, u) {
    if (String(row.status).toUpperCase() !== "AKTIF") return false;
    if (isOwnerOrAdmin(u)) return true;
    if (isKT(u) && String(row.cabang_asal_id) === String(u.cabang_id)) return true;
    return false;
  }

  function bolehBatalkan(row, u) {
    if (!isOwnerOrAdmin(u)) return false;
    const s = String(row.status).toUpperCase();
    return s === "MENUNGGU" || s === "AKTIF";
  }

  function renderList() {
    const list = document.getElementById("mt-list");
    const info = document.getElementById("mt-info");
    const moreWrap = document.getElementById("mt-more-wrap");
    if (!list) return;

    const u = _state.user;
    const total = _state.data.length;
    const tampil = Math.min(_state.tampil, total);
    const potong = _state.data.slice(0, tampil);

    if (total === 0) {
      list.innerHTML = `<div class="empty-state">Belum ada mutasi</div>`;
      if (info) info.textContent = "0 data mutasi";
      moreWrap.style.display = "none";
      return;
    }

    if (info) info.textContent = `Menampilkan ${total} data mutasi`;

    list.innerHTML = potong.map((r) => {
      const asal = namaCabangById(r.cabang_asal_id);
      const tujuan = namaCabangById(r.cabang_tujuan_id);
      const karyawan = namaUserById(r.user_id);
      const perluSelesai = statusPerluDiselesaikan(r);
      const btnTerima = bolehTerima(r, u) ? `<button type="button" class="btn btn-primary btn-sm" data-mt-terima="${esc(r.id)}">Terima</button>` : "";
      const btnSelesai = bolehSelesaikan(r, u) ? `<button type="button" class="btn btn-primary btn-sm" data-mt-selesai="${esc(r.id)}">Selesaikan</button>` : "";
      const btnBatal = bolehBatalkan(r, u) ? `<button type="button" class="btn btn-danger btn-sm" data-mt-batal="${esc(r.id)}">Batalkan</button>` : "";

      return `
        <div class="card" style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div>
              <b>${esc(karyawan)}</b>
              <div style="font-size:13px;color:#616161;">
                ${esc(asal)} → ${esc(tujuan)} • ${esc(labelJenis(r.jenis))}
              </div>
            </div>
            <span class="${badgeStatus(r.status)}">${esc(String(r.status).toUpperCase())}</span>
          </div>
          <div style="font-size:13px;color:#616161;margin-top:6px;">
            Ajuan: ${esc(fmtTglIndo(normTgl(r.tanggal_ajuan)))}<br>
            Mulai: ${esc(fmtTglIndo(normTgl(r.tanggal_mulai)))}${r.tanggal_selesai ? ` • Selesai: ${esc(fmtTglIndo(normTgl(r.tanggal_selesai)))}` : ""}<br>
            Diajukan: ${esc(namaUserById(r.diajukan_oleh))}${r.diterima_oleh ? ` • Diterima: ${esc(namaUserById(r.diterima_oleh))}` : ""}
          </div>
          ${r.catatan ? `<div style="margin-top:6px;">Catatan: ${esc(r.catatan)}</div>` : ""}
          ${perluSelesai ? `<div style="margin-top:6px;"><span class="badge badge-red">Perlu Diselesaikan</span></div>` : ""}
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
            ${btnTerima}${btnSelesai}${btnBatal}
          </div>
        </div>`;
    }).join("");

    list.querySelectorAll("[data-mt-terima]").forEach((b) => {
      b.addEventListener("click", () => terimaMutasi(b.getAttribute("data-mt-terima")));
    });
    list.querySelectorAll("[data-mt-selesai]").forEach((b) => {
      b.addEventListener("click", () => selesaikanMutasi(b.getAttribute("data-mt-selesai")));
    });
    list.querySelectorAll("[data-mt-batal]").forEach((b) => {
      b.addEventListener("click", () => batalkanMutasi(b.getAttribute("data-mt-batal")));
    });

    moreWrap.style.display = total > tampil ? "block" : "none";
  }

  // ---------- Filter data sesuai role ----------
  function filterUntukRole(data, u) {
    if (isOwnerOrAdmin(u)) return data;
    if (isKT(u)) {
      return data.filter((r) =>
        String(r.cabang_asal_id) === String(u.cabang_id) ||
        String(r.cabang_tujuan_id) === String(u.cabang_id)
      );
    }
    if (isKaryawan(u)) {
      return data.filter((r) => String(r.user_id) === String(u.id));
    }
    return [];
  }

  function applyFilter(data) {
    let out = data;
    if (_state.filterStatus) {
      out = out.filter((r) => String(r.status).toUpperCase() === _state.filterStatus.toUpperCase());
    }
    if (_state.tanggalDari) {
      out = out.filter((r) => normTgl(r.tanggal_ajuan) >= _state.tanggalDari);
    }
    if (_state.tanggalSampai) {
      out = out.filter((r) => normTgl(r.tanggal_ajuan) <= _state.tanggalSampai);
    }
    out.sort((a, b) => {
      const ta = new Date(a.tanggal_ajuan || 0).getTime();
      const tb = new Date(b.tanggal_ajuan || 0).getTime();
      return tb - ta;
    });
    return out;
  }

  async function muatDaftar() {
    const list = document.getElementById("mt-list");
    if (list) list.innerHTML = `<div class="loading-inline">Memuat mutasi...</div>`;
    try {
      let data = await loadMutasiRaw();
      data = filterUntukRole(data, _state.user);
      data = applyFilter(data);
      _state.data = data;
      _state.tampil = _state.perHalaman;
      renderList();
    } catch (err) {
      if (list) list.innerHTML = `<div class="empty-state">Gagal memuat: ${esc(err.message || err)}</div>`;
    }
  }

  // ---------- Form Ajukan ----------
  function modalAjukanHTML() {
    const u = _state.user;
    let kandidatUsers = [];
    if (isKT(u)) {
      kandidatUsers = _state.users.filter((x) =>
        String(x.cabang_id) === String(u.cabang_id) &&
        String(x.aktif).toLowerCase() !== "false" &&
        (String(x.role).toUpperCase() === "KARYAWAN" || String(x.role).toUpperCase() === "KEPALA_TOKO")
      );
    } else {
      kandidatUsers = _state.users.filter((x) =>
        String(x.aktif).toLowerCase() !== "false" &&
        (String(x.role).toUpperCase() === "KARYAWAN" || String(x.role).toUpperCase() === "KEPALA_TOKO")
      );
    }

    const userOpt = kandidatUsers.map((x) =>
      `<option value="${esc(x.id)}" data-cabang="${esc(x.cabang_id || "")}">${esc(x.nama)} (${esc(x.role)}${x.cabang_id ? " - " + esc(namaCabangById(x.cabang_id)) : ""})</option>`
    ).join("");

    const cabangOpt = _state.cabang.map((c) =>
      `<option value="${esc(c.id)}">${esc(c.nama)}</option>`
    ).join("");

    return `
      <div class="modal-overlay" id="mt-modal-overlay">
        <div class="modal-card">
          <div class="modal-header">
            <h3>Ajukan Mutasi</h3>
          </div>
          <div class="modal-body">
            <div class="field">
              <label for="mt-f-user">Pilih Karyawan</label>
              <select id="mt-f-user" class="input">
                <option value="">-- Pilih --</option>
                ${userOpt}
              </select>
            </div>
            <div class="field">
              <label for="mt-f-cabang-tujuan">Cabang Tujuan</label>
              <select id="mt-f-cabang-tujuan" class="input">
                <option value="">-- Pilih --</option>
                ${cabangOpt}
              </select>
              <div id="mt-f-kt-tujuan" style="font-size:13px;color:#616161;margin-top:4px;"></div>
            </div>
            <div class="field">
              <label for="mt-f-jenis">Jenis Mutasi</label>
              <select id="mt-f-jenis" class="input">
                <option value="SEMENTARA">Sementara</option>
                <option value="MENETAP">Menetap</option>
              </select>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="mt-f-mulai">Tanggal Mulai</label>
                <input type="date" id="mt-f-mulai" class="input" value="${esc(tglISO())}">
              </div>
              <div class="field" id="mt-f-selesai-wrap">
                <label for="mt-f-selesai">Tanggal Selesai (wajib untuk Sementara)</label>
                <input type="date" id="mt-f-selesai" class="input">
              </div>
            </div>
            <div class="field">
              <label for="mt-f-catatan">Catatan / Alasan (opsional)</label>
              <textarea id="mt-f-catatan" class="input" rows="3"></textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="mt-f-batal">Batal</button>
            <button type="button" class="btn btn-primary" id="mt-f-simpan">Ajukan</button>
          </div>
        </div>
      </div>`;
  }

  function bukaFormAjukan() {
    const lama = document.getElementById("mt-modal-overlay");
    if (lama) lama.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = modalAjukanHTML();
    document.body.appendChild(wrap.firstElementChild);

    const overlay = document.getElementById("mt-modal-overlay");
    overlay.addEventListener("click", (e) => { if (e.target === overlay) tutupModalAjukan(); });
    document.getElementById("mt-f-batal").addEventListener("click", tutupModalAjukan);
    document.getElementById("mt-f-simpan").addEventListener("click", ajukanMutasi);

    const selJenis = document.getElementById("mt-f-jenis");
    const wrapSelesai = document.getElementById("mt-f-selesai-wrap");
    function cekJenis() {
      const sementara = selJenis.value === "SEMENTARA";
      wrapSelesai.style.display = sementara ? "block" : "none";
    }
    selJenis.addEventListener("change", cekJenis);
    cekJenis();

    const selCabangTujuan = document.getElementById("mt-f-cabang-tujuan");
    const infoKT = document.getElementById("mt-f-kt-tujuan");
    selCabangTujuan.addEventListener("change", () => {
      const kt = ktCabang(selCabangTujuan.value);
      infoKT.textContent = kt ? `Kepala Toko tujuan: ${kt.nama}` : "";
    });

    setModal(true);
  }

  function tutupModalAjukan() {
    const o = document.getElementById("mt-modal-overlay");
    if (o) o.remove();
    setModal(false);
  }

  async function ajukanMutasi() {
    const u = _state.user;
    const userId = document.getElementById("mt-f-user").value;
    const cabangTujuanId = document.getElementById("mt-f-cabang-tujuan").value;
    const jenis = document.getElementById("mt-f-jenis").value;
    const mulai = document.getElementById("mt-f-mulai").value;
    const selesai = document.getElementById("mt-f-selesai").value;
    const catatan = document.getElementById("mt-f-catatan").value.trim();

    if (!userId) { toast("Karyawan wajib dipilih.", "error"); return; }
    if (!cabangTujuanId) { toast("Cabang tujuan wajib dipilih.", "error"); return; }
    if (!mulai) { toast("Tanggal mulai wajib diisi.", "error"); return; }
    if (jenis === "SEMENTARA" && !selesai) { toast("Tanggal selesai wajib untuk mutasi sementara.", "error"); return; }
    if (selesai && selesai < mulai) { toast("Tanggal selesai harus >= tanggal mulai.", "error"); return; }

    const target = _state.users.find((x) => String(x.id) === String(userId));
    if (!target) { toast("Karyawan tidak ditemukan.", "error"); return; }

    const cabangAsalId = String(target.cabang_id || "");
    if (!cabangAsalId) { toast("Karyawan belum punya cabang asal.", "error"); return; }
    if (String(cabangAsalId) === String(cabangTujuanId)) { toast("Cabang tujuan tidak boleh sama dengan cabang asal.", "error"); return; }

    // anti double: cek mutasi MENUNGGU/AKTIF untuk user ini
    try {
      const semua = await loadMutasiRaw();
      const bentrok = semua.find((r) =>
        String(r.user_id) === String(userId) &&
        ["MENUNGGU", "AKTIF"].includes(String(r.status).toUpperCase())
      );
      if (bentrok) {
        toast("Karyawan masih punya mutasi MENUNGGU/AKTIF. Selesaikan dulu.", "error");
        return;
      }

      const row = {
        id: uidBaru("mt"),
        tanggal_ajuan: new Date().toISOString(),
        user_id: userId,
        cabang_asal_id: cabangAsalId,
        cabang_tujuan_id: cabangTujuanId,
        jenis,
        tanggal_mulai: mulai,
        tanggal_selesai: jenis === "SEMENTARA" ? selesai : (selesai || ""),
        status: "MENUNGGU",
        diajukan_oleh: u.id || "",
        diterima_oleh: "",
        catatan,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      await Core.apiInsert("mutasi", row);
      await catatLog("MUTASI_AJUAN", `Ajukan mutasi ${target.nama}: ${namaCabangById(cabangAsalId)} → ${namaCabangById(cabangTujuanId)} (${jenis})`, "KUNING");

      tutupModalAjukan();
      toast("Mutasi diajukan.", "sukses");
      await muatDaftar();
    } catch (err) {
      toast("Gagal ajukan: " + (err.message || err), "error");
    }
  }

  // ---------- Aksi ----------
  async function terimaMutasi(id) {
    const row = _state.data.find((x) => String(x.id) === String(id));
    if (!row) return;
    const u = _state.user;
    const ok = await confirm(`Terima mutasi ${namaUserById(row.user_id)} ke ${namaCabangById(row.cabang_tujuan_id)}?`, "Terima Mutasi");
    if (!ok) return;

    try {
      const nowIso = new Date().toISOString();
      let statusBaru = "AKTIF";
      let pindahSekarang = false;

      // MENETAP: auto pindah cabang saat mulai sudah tiba/sudah lewat
      if (String(row.jenis).toUpperCase() === "MENETAP") {
        const mulai = normTgl(row.tanggal_mulai);
        if (mulai && tglISO() >= mulai) {
          pindahSekarang = true;
          statusBaru = "SELESAI";
        }
      }

      await Core.apiUpdate("mutasi", id, {
        status: statusBaru,
        diterima_oleh: u.id || "",
        updated_at: nowIso
      });

      if (pindahSekarang) {
        await Core.apiUpdate("users", row.user_id, { cabang_id: row.cabang_tujuan_id });
        if (window.Core && typeof Core.clearCache === "function") Core.clearCache();
        if (typeof Freelance !== "undefined" && Freelance.clearFreelanceCache) Freelance.clearFreelanceCache();
        _state.users = await loadUsers(true);
        await catatLog("MUTASI_SELESAI", `Mutasi menetap selesai & pindah cabang: ${namaUserById(row.user_id)} → ${namaCabangById(row.cabang_tujuan_id)}`, "HIJAU");
      } else {
        await catatLog("MUTASI_TERIMA", `Terima mutasi ${namaUserById(row.user_id)}: ${namaCabangById(row.cabang_asal_id)} → ${namaCabangById(row.cabang_tujuan_id)}`, "KUNING");
      }

      toast("Mutasi diterima.", "sukses");
      await muatDaftar();
    } catch (err) {
      toast("Gagal terima: " + (err.message || err), "error");
    }
  }

  async function selesaikanMutasi(id) {
    const row = _state.data.find((x) => String(x.id) === String(id));
    if (!row) return;
    const u = _state.user;
    const ok = await confirm(`Selesaikan mutasi ${namaUserById(row.user_id)}? Karyawan kembali normal di cabang asal (jika sementara) atau pindah (jika menetap).`, "Selesaikan Mutasi");
    if (!ok) return;

    try {
      const nowIso = new Date().toISOString();
      await Core.apiUpdate("mutasi", id, { status: "SELESAI", updated_at: nowIso });

      if (String(row.jenis).toUpperCase() === "MENETAP") {
        await Core.apiUpdate("users", row.user_id, { cabang_id: row.cabang_tujuan_id });
        if (window.Core && typeof Core.clearCache === "function") Core.clearCache();
        _state.users = await loadUsers(true);
        await catatLog("MUTASI_SELESAI", `Mutasi menetap selesai & pindah cabang: ${namaUserById(row.user_id)} → ${namaCabangById(row.cabang_tujuan_id)}`, "HIJAU");
      } else {
        await catatLog("MUTASI_SELESAI", `Mutasi sementara selesai: ${namaUserById(row.user_id)} kembali ke ${namaCabangById(row.cabang_asal_id)}`, "HIJAU");
      }

      toast("Mutasi diselesaikan.", "sukses");
      await muatDaftar();
    } catch (err) {
      toast("Gagal selesaikan: " + (err.message || err), "error");
    }
  }

  async function batalkanMutasi(id) {
    const row = _state.data.find((x) => String(x.id) === String(id));
    if (!row) return;
    const ok = await confirm(`Batalkan mutasi ${namaUserById(row.user_id)}?`, "Batalkan Mutasi");
    if (!ok) return;
    try {
      const nowIso = new Date().toISOString();
      await Core.apiUpdate("mutasi", id, { status: "BATAL", updated_at: nowIso });
      await catatLog("MUTASI_BATAL", `Batalkan mutasi ${namaUserById(row.user_id)}`, "MERAH");
      toast("Mutasi dibatalkan.", "sukses");
      await muatDaftar();
    } catch (err) {
      toast("Gagal batalkan: " + (err.message || err), "error");
    }
  }

  // ---------- Init ----------
  async function initMutasi(user) {
    const u = user || getUser();
    if (!u) return;
    _state.user = u;
    if (!_state.tanggalDari) {
      const d = new Date();
      _state.tanggalDari = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
    }
    if (!_state.tanggalSampai) _state.tanggalSampai = tglISO();

    _state.cabang = await loadCabang(true);
    _state.users = await loadUsers(true);
    renderKerangka();
    await muatDaftar();
  }

  Mutasi.initMutasi = initMutasi;
  Mutasi.muatDaftar = muatDaftar;

  window.Mutasi = Mutasi;
})();
