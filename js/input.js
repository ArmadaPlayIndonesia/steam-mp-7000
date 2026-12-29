/* ============================================================
 * js/input.js — Input Harian (unit mobil 1 box per cabang)
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Input = {};
  let _state = {
    user: null,
    tanggal: "",
    cabang: [],
    users: [],
    laporanHariIni: [],
    mutasiAktif: [],
    existingKeys: new Set()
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

  function parseAngka(val) {
    if (window.Core && typeof Core.parseAngkaRibuan === "function") return Core.parseAngkaRibuan(val);
    return Number(String(val || "0").replace(/[^\d-]/g, "")) || 0;
  }

  function toast(msg, tipe) {
    if (window.Core && typeof Core.showToast === "function") Core.showToast(msg, tipe || "info");
    else alert(msg);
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
        status_warna: statusWarna || "HIJAU",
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

  async function loadMutasiRaw() {
    const res = await Core.apiRead("mutasi");
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  function cabangById(id) {
    return _state.cabang.find((c) => String(c.id) === String(id));
  }

  function targetCabang(cabangId) {
    const c = cabangById(cabangId);
    return c ? Number(c.target_harian) || 0 : 0;
  }

  function bonusKT(cabangId) {
    const c = cabangById(cabangId);
    return c ? Number(c.bonus_kepala_toko) || 10000 : 10000;
  }
  function bonusKaryawan(cabangId) {
    const c = cabangById(cabangId);
    return c ? Number(c.bonus_karyawan) || 5000 : 5000;
  }

  function cabangIdUser(u) {
    return String(u?.cabang_id || "");
  }

  function kunciDobel(cabangId, userId, tanggal, jenisPorsi) {
    return `${cabangId}|${userId}|${tanggal}|${jenisPorsi || "NORMAL"}`;
  }

  // ---------- Render Kerangka ----------
  function renderKerangka() {
    const c = document.getElementById("tab-input");
    if (!c) return;
    const u = _state.user;
    const adminOwner = isOwnerOrAdmin(u);

    let cabSelect = "";
    if (adminOwner) {
      const opts = _state.cabang.map((cb) =>
        `<option value="${esc(cb.id)}">${esc(cb.nama)}</option>`
      ).join("");
      cabSelect = `
        <div class="field">
          <label for="in-cabang-select">Pilih Cabang (Admin/Owner)</label>
          <select id="in-cabang-select" class="input">${opts}</select>
        </div>`;
    }

    c.innerHTML = `
      <div class="page">
        <div class="card card-elevated">
          <div class="card-title">Input Harian</div>
          <div style="font-size:13px;color:#616161;margin-bottom:8px;">
            Tanggal: <b>${esc(fmtTglIndo(_state.tanggal))}</b> • Wifi wajib Rp1.000 (tanpa checkbox).
            Bonus tembus target: KT Rp10.000 / Karyawan Rp5.000.
          </div>
          ${cabSelect}
          <div style="margin-top:10px;">
            <button type="button" class="btn btn-primary" id="in-btn-buka">+ Input Hari Ini</button>
          </div>
          <div id="in-status" style="margin-top:10px;font-size:14px;"></div>
        </div>
      </div>`;

    document.getElementById("in-btn-buka").addEventListener("click", bukaModalInput);
    const selCab = document.getElementById("in-cabang-select");
    if (selCab) selCab.addEventListener("change", renderStatusHarian);

    renderStatusHarian();
  }

  function renderStatusHarian() {
    const el = document.getElementById("in-status");
    if (!el) return;
    const u = _state.user;
    const cid = isOwnerOrAdmin(u) ? (document.getElementById("in-cabang-select")?.value || "") : cabangIdUser(u);
    const cab = cabangById(cid);
    if (!cab) { el.textContent = "Pilih cabang."; return; }

    const laporanCab = _state.laporanHariIni.filter((r) =>
      String(r.cabang_id) === String(cid) && normTgl(r.tanggal) === _state.tanggal
    );
    const totalMotor = laporanCab.reduce((s, r) => s + (Number(r.motor_dicuci) || 0), 0);
    const target = targetCabang(cid);
    const tembus = target > 0 && totalMotor >= target;

    el.innerHTML = `
      <div>Cabang: <b>${esc(cab.nama)}</b> • Target harian: <b>${target}</b></div>
      <div>Total motor hari ini: <b>${totalMotor}</b> ${tembus ? `<span class="badge badge-gold">TEMBUS TARGET</span>` : (target > 0 ? `(kurang ${target - totalMotor})` : "")}</div>
      <div>Jumlah baris laporan hari ini: <b>${laporanCab.length}</b></div>`;
  }

  async function muatDataHarian() {
    const u = _state.user;
    const cid = isOwnerOrAdmin(u) ? (document.getElementById("in-cabang-select")?.value || "") : cabangIdUser(u);

    _state.laporanHariIni = await loadLaporanRaw();
    _state.laporanHariIni = _state.laporanHariIni.map((r) => ({ ...r, _tanggal: normTgl(r.tanggal) }));

    const mut = await loadMutasiRaw();
    _state.mutasiAktif = mut.filter((m) =>
      String(m.status).toUpperCase() === "AKTIF" &&
      (String(m.cabang_asal_id) === String(cid) || String(m.cabang_tujuan_id) === String(cid))
    );

    const keys = new Set();
    _state.laporanHariIni
      .filter((r) => r._tanggal === _state.tanggal)
      .forEach((r) => {
        const cat = String(r.catatan || "").toUpperCase();
        let jenis = "NORMAL";
        if (cat.includes("MUTASI_ASAL")) jenis = "MUTASI_ASAL";
        else if (cat.includes("MUTASI_TUJUAN")) jenis = "MUTASI_TUJUAN";
        keys.add(kunciDobel(r.cabang_id, r.user_id, _state.tanggal, jenis));
      });
    _state.existingKeys = keys;
  }

  // ---------- Modal Input ----------
  function modalInputHTML() {
    const u = _state.user;
    const adminOwner = isOwnerOrAdmin(u);
    const cid = adminOwner ? (document.getElementById("in-cabang-select")?.value || "") : cabangIdUser(u);
    const cab = cabangById(cid);

    if (!cab) return `<div class="modal-overlay" id="in-modal-overlay"><div class="modal-card"><div class="modal-body">Cabang belum dipilih.</div><div class="modal-footer"><button class="btn btn-secondary" id="in-m-batal">Tutup</button></div></div></div>`;

    const usersCabang = _state.users.filter((x) =>
      String(x.cabang_id) === String(cid) &&
      String(x.aktif).toLowerCase() !== "false" &&
      ["KARYAWAN", "KEPALA_TOKO"].includes(String(x.role).toUpperCase())
    );

    const mutasiTujuan = _state.mutasiAktif.filter((m) => String(m.cabang_tujuan_id) === String(cid));
    const mutasiAsal = _state.mutasiAktif.filter((m) => String(m.cabang_asal_id) === String(cid));

    // Semua orang yang hadir (untuk checkbox mobil)
    let html = `
      <div class="modal-overlay" id="in-modal-overlay">
        <div class="modal-card">
          <div class="modal-header">
            <h3>Input Harian — ${esc(cab.nama)}</h3>
            <div style="font-size:13px;color:#616161;">Tanggal ${esc(fmtTglIndo(_state.tanggal))} • Target ${targetCabang(cid)} motor</div>
          </div>
          <div class="modal-body">
            <div id="in-m-rule" class="info-box" style="margin-bottom:10px;">
              Isi motor dicuci, tips manual, kasbon, dan hadir. Wifi Rp1.000 otomatis & wajib.
              Bonus tembus target dihitung otomatis. Unit mobil diisi 1 box per cabang di bawah.
            </div>

            <div class="card-title" style="font-size:15px;">Karyawan Cabang</div>
            <div id="in-m-karyawan">`;

    usersCabang.forEach((usr) => {
      const isKTUser = String(usr.role).toUpperCase() === "KEPALA_TOKO";
      html += barisKaryawanHTML(usr, isKTUser, false);
    });
    if (usersCabang.length === 0) html += `<div class="empty-state">Belum ada karyawan di cabang ini.</div>`;
    html += `</div>`;

    if (mutasiTujuan.length > 0) {
      html += `<div class="card-title" style="font-size:15px;margin-top:12px;">Mutasi — Porsi Cabang Tujuan</div>
               <div id="in-m-mutasi-tujuan">`;
      mutasiTujuan.forEach((m) => {
        const usr = _state.users.find((x) => String(x.id) === String(m.user_id));
        if (!usr) return;
        html += barisKaryawanHTML(usr, String(usr.role).toUpperCase() === "KEPALA_TOKO", true, "MUTASI_TUJUAN");
      });
      html += `</div>`;
    }

    if (mutasiAsal.length > 0) {
      html += `<div class="card-title" style="font-size:15px;margin-top:12px;">Mutasi — Porsi Cabang Asal</div>
               <div id="in-m-mutasi-asal">`;
      mutasiAsal.forEach((m) => {
        const usr = _state.users.find((x) => String(x.id) === String(m.user_id));
        if (!usr) return;
        html += barisKaryawanHTML(usr, String(usr.role).toUpperCase() === "KEPALA_TOKO", true, "MUTASI_ASAL");
      });
      html += `</div>`;
    }

    // === UNIT MOBIL — 1 BOX PER CABANG ===
    html += `
            <div class="card-title" style="font-size:15px;margin-top:14px;">Unit Mobil (Opsional)</div>
            <div class="card" style="background:#FFF9E6;border:1px solid #E6C86A;margin-bottom:10px;">
              <div class="field">
                <label for="in-m-mobil-total">Jumlah Unit Mobil hari ini</label>
                <input type="number" id="in-m-mobil-total" class="input" min="0" value="0" placeholder="0">
                <div style="font-size:12px;color:#616161;margin-top:4px;">
                  Harga Rp20.000/mobil → Owner Rp12.000, pekerja Rp8.000 (dibagi ke yang dicentang di bawah).
                </div>
              </div>
              <div style="font-size:13px;font-weight:600;margin-top:8px;margin-bottom:6px;">
                Yang ikut nyuci mobil hari ini (centang):
              </div>
              <div id="in-m-mobil-checks">
                ${usersCabang.map((usr) =>
                  `<label style="display:block;font-size:14px;margin-bottom:4px;">
                    <input type="checkbox" class="in-mobil-check" value="${esc(usr.id)}"> ${esc(usr.nama)}
                  </label>`
                ).join("")}
              </div>
              <div id="in-m-mobil-freelance-checks" style="margin-top:6px;"></div>
            </div>`;

    // === FREELANCE ===
    html += `
            <div class="card-title" style="font-size:15px;margin-top:12px;">Freelance (Opsional)</div>
            <div id="in-m-freelance"></div>
            <div style="margin-top:8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="in-m-tambah-freelance">+ Tambah Freelance</button>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="in-m-batal">Batal</button>
            <button type="button" class="btn btn-primary" id="in-m-simpan">Simpan</button>
          </div>
        </div>
      </div>`;

    return html;
  }

  function barisKaryawanHTML(usr, isKTUser, isMutasi, porsiMutasi) {
    const idKey = isMutasi ? `${usr.id}__${porsiMutasi}` : usr.id;
    const disabelWifi = porsiMutasi === "MUTASI_ASAL";
    return `
      <div class="card" style="margin-bottom:8px;" data-in-row="${esc(idKey)}" data-in-user="${esc(usr.id)}" data-in-porsi="${esc(porsiMutasi || "NORMAL")}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div><b>${esc(usr.nama)}</b> <span style="font-size:12px;color:#616161;">(${esc(usr.role)}${isMutasi ? " • MUTASI" : ""})</span></div>
          <label style="font-size:13px;"><input type="checkbox" class="in-hadir" checked> Hadir</label>
        </div>
        <div class="form-row" style="margin-top:6px;">
          <div class="field"><label>Motor Dicuci</label><input type="number" class="input in-motor" min="0" value="0"></div>
          <div class="field"><label>Tips Manual (Rp)</label><input type="text" class="input in-tips" inputmode="numeric" value="0"></div>
          <div class="field"><label>Kasbon (Rp, maks 20.000)</label><input type="text" class="input in-kasbon" inputmode="numeric" value="0"></div>
        </div>
        <div style="font-size:12px;color:#616161;margin-top:4px;">
          Wifi: ${disabelWifi ? "Rp 0 (dipotong di cabang tujuan)" : "Rp 1.000 (wajib)"} • Bonus otomatis saat tembus target.
        </div>
      </div>`;
  }

  function barisFreelanceHTML(nama, modeBaru) {
    const idKey = "FL__" + Math.random().toString(36).slice(2, 6);
    const isBaru = modeBaru === true;
    return `
      <div class="card" style="margin-bottom:8px;" data-in-freelance="${esc(idKey)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="flex:1;min-width:160px;">
            <label style="font-size:13px;">Nama Freelance</label>
            <select class="input in-fl-select" style="display:${isBaru ? "none" : "block"};"></select>
            <input type="text" class="input in-fl-nama" placeholder="Nama freelance" style="display:${isBaru ? "block" : "none"};">
          </div>
          <label style="font-size:13px;"><input type="checkbox" class="in-fl-hadir" checked> Hadir</label>
        </div>
        <div class="form-row" style="margin-top:6px;">
          <div class="field"><label>Motor Dicuci</label><input type="number" class="input in-fl-motor" min="0" value="0"></div>
          <div class="field"><label>Tips Manual (Rp)</label><input type="text" class="input in-fl-tips" inputmode="numeric" value="0"></div>
          <div class="field"><label>Kasbon (Rp)</label><input type="text" class="input in-fl-kasbon" inputmode="numeric" value="0"></div>
        </div>
        <div style="margin-top:6px;">
          <label style="font-size:13px;color:#B71C1C;">
            <input type="checkbox" class="in-fl-penuh"> Kerja penuh (buka–tutup) — berhak bonus tembus target
          </label>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <span style="font-size:12px;color:#616161;">Wifi Rp1.000 wajib • Bonus Rp0 jika tidak kerja penuh</span>
          <button type="button" class="btn btn-danger btn-sm in-fl-hapus">Hapus</button>
        </div>
      </div>`;
  }

  async function bukaModalInput() {
    const u = _state.user;
    const cid = isOwnerOrAdmin(u) ? (document.getElementById("in-cabang-select")?.value || "") : cabangIdUser(u);
    if (!cid) { toast("Pilih cabang dulu.", "error"); return; }

    await muatDataHarian();

    const usersCabang = _state.users.filter((x) =>
      String(x.cabang_id) === String(cid) &&
      String(x.aktif).toLowerCase() !== "false" &&
      ["KARYAWAN", "KEPALA_TOKO"].includes(String(x.role).toUpperCase())
    );

    const semuaSudah = usersCabang.length > 0 && usersCabang.every((usr) =>
      _state.existingKeys.has(kunciDobel(cid, usr.id, _state.tanggal, "NORMAL"))
    );

    if (semuaSudah && _state.mutasiAktif.length === 0) {
      toast("Semua laporan hari ini sudah dikirim. Gunakan tab Riwayat untuk Edit.", "warning");
      return;
    }

    const lama = document.getElementById("in-modal-overlay");
    if (lama) lama.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = modalInputHTML();
    document.body.appendChild(wrap.firstElementChild);

    const overlay = document.getElementById("in-modal-overlay");
    overlay.addEventListener("click", (e) => { if (e.target === overlay) tutupModal(); });
    document.getElementById("in-m-batal").addEventListener("click", tutupModal);
    document.getElementById("in-m-simpan").addEventListener("click", simpanInput);

    _state.existingKeys.forEach((key) => {
      const parts = key.split("|");
      const cidK = parts[0], uidK = parts[1], tglK = parts[2], porsiK = parts[3];
      if (tglK !== _state.tanggal || cidK !== String(cid)) return;
      const selectorId = porsiK === "NORMAL" ? uidK : `${uidK}__${porsiK}`;
      const rowEl = document.querySelector(`[data-in-row="${CSS.escape(selectorId)}"]`);
      if (!rowEl) return;
      rowEl.style.opacity = "0.55";
      rowEl.querySelectorAll("input").forEach((inp) => inp.disabled = true);
      const info = document.createElement("div");
      info.style.cssText = "font-size:12px;color:#B71C1C;margin-top:4px;";
      info.textContent = "Sudah dikirim hari ini. Gunakan Edit di tab Riwayat.";
      rowEl.appendChild(info);
    });

    document.getElementById("in-m-tambah-freelance").addEventListener("click", async () => {
      await tambahBarisFreelance(false);
    });

    setModal(true);
  }

  async function tambahBarisFreelance(modeBaru) {
    const container = document.getElementById("in-m-freelance");
    if (!container) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = barisFreelanceHTML("", modeBaru);
    const cardEl = tmp.firstElementChild;
    container.appendChild(cardEl);

    const sel = cardEl.querySelector(".in-fl-select");
    const inpNama = cardEl.querySelector(".in-fl-nama");
    const btnHapus = cardEl.querySelector(".in-fl-hapus");

    if (window.Freelance && typeof Freelance.renderDropdownFreelance === "function") {
      await Freelance.renderDropdownFreelance(sel, "", { baruLabel: "-- Daftarkan Nama Baru --", baruValue: "__BARU__" });
    } else {
      sel.innerHTML = `<option value="__BARU__">-- Daftarkan Nama Baru --</option>`;
    }

    function toggleNama() {
      if (sel.value === "__BARU__") { inpNama.style.display = "block"; }
      else { inpNama.style.display = "none"; }
    }
    sel.addEventListener("change", toggleNama);
    toggleNama();
    if (modeBaru) { sel.value = "__BARU__"; toggleNama(); }

    // Tambahkan checkbox freelance ke daftar "yang ikut nyuci mobil"
    const flId = cardEl.getAttribute("data-in-freelance");
    const wrapFlCheck = document.getElementById("in-m-mobil-freelance-checks");
    if (wrapFlCheck) {
      const lbl = document.createElement("label");
      lbl.style.cssText = "display:block;font-size:14px;margin-bottom:4px;";
      lbl.innerHTML = `<input type="checkbox" class="in-mobil-check" value="FL:${esc(flId)}" disabled> <span class="in-fl-mobil-label">(freelance baru)</span>`;
      wrapFlCheck.appendChild(lbl);
      const inp = inpNama;
      const s = sel;
      function updateLabel() {
        const nama = s.value && s.value !== "__BARU__" ? s.value : inp.value;
        lbl.querySelector(".in-fl-mobil-label").textContent = nama || "(freelance baru)";
      }
      inp.addEventListener("input", updateLabel);
      sel.addEventListener("change", updateLabel);
    }

    btnHapus.addEventListener("click", () => {
      const lbl = wrapFlCheck?.querySelector(`input[value="FL:${flId}"]`)?.parentElement;
      if (lbl) lbl.remove();
      cardEl.remove();
    });
  }

  function tutupModal() {
    const o = document.getElementById("in-modal-overlay");
    if (o) o.remove();
    setModal(false);
  }

  // ---------- Simpan ----------
  async function simpanInput() {
    const u = _state.user;
    const adminOwner = isOwnerOrAdmin(u);
    const cid = adminOwner ? (document.getElementById("in-cabang-select")?.value || "") : cabangIdUser(u);
    const cab = cabangById(cid);
    if (!cab) { toast("Cabang tidak ditemukan.", "error"); return; }

    const tanggal = _state.tanggal;
    const unitMobil = Number(document.getElementById("in-m-mobil-total")?.value) || 0;

    // Checkbox pembagian mobil
    const checkedMobil = Array.from(document.querySelectorAll(".in-mobil-check:checked"))
      .map((c) => c.value)
      .filter((v) => v);

    const rowsKaryawan = Array.from(document.querySelectorAll("#in-modal-overlay [data-in-row]"));
    const barisKaryawanData = [];
    rowsKaryawan.forEach((rowEl) => {
      if (rowEl.style.opacity === "0.55") return;
      const usrId = rowEl.getAttribute("data-in-user");
      const porsi = rowEl.getAttribute("data-in-porsi") || "NORMAL";
      const usr = _state.users.find((x) => String(x.id) === String(usrId));
      if (!usr) return;
      const hadir = rowEl.querySelector(".in-hadir").checked;
      const motor = Number(rowEl.querySelector(".in-motor").value) || 0;
      const tips = parseAngka(rowEl.querySelector(".in-tips").value);
      const kasbon = parseAngka(rowEl.querySelector(".in-kasbon").value);
      barisKaryawanData.push({ user: usr, porsi, hadir, motor, tips, kasbon, isFreelance: false });
    });

    const rowsFL = Array.from(document.querySelectorAll("#in-modal-overlay [data-in-freelance]"));
    const barisFreelanceData = [];
    for (const cardEl of rowsFL) {
      const sel = cardEl.querySelector(".in-fl-select");
      const inpNama = cardEl.querySelector(".in-fl-nama");
      const flId = cardEl.getAttribute("data-in-freelance");
      let nama = "";
      if (sel && sel.value && sel.value !== "__BARU__") nama = sel.value;
      else if (inpNama && inpNama.value.trim()) nama = inpNama.value.trim();
      if (!nama) continue;
      const hadir = cardEl.querySelector(".in-fl-hadir").checked;
      const penuh = cardEl.querySelector(".in-fl-penuh").checked;
      const motor = Number(cardEl.querySelector(".in-fl-motor").value) || 0;
      const tips = parseAngka(cardEl.querySelector(".in-fl-tips").value);
      const kasbon = parseAngka(cardEl.querySelector(".in-fl-kasbon").value);
      barisFreelanceData.push({ nama, hadir, penuh, motor, tips, kasbon, flId });
    }

    const semuaBaris = [...barisKaryawanData, ...barisFreelanceData];
    const adaIsi = semuaBaris.some((r) =>
      (Number(r.motor) || 0) > 0 || (Number(r.tips) || 0) > 0 || (Number(r.kasbon) || 0) > 0
    ) || unitMobil > 0;

    if (!adaIsi) { toast("Tidak ada data yang diisi. Minimal isi motor atau data lain.", "error"); return; }
    for (const r of semuaBaris) {
      if ((Number(r.kasbon) || 0) > 20000) { toast(`Kasbon ${r.user?.nama || r.nama || ""} melebihi 20.000.`, "error"); return; }
    }
    for (const r of barisKaryawanData) {
      if (_state.existingKeys.has(kunciDobel(cid, r.user.id, tanggal, r.porsi))) {
        toast(`Laporan ${r.user.nama} sudah dikirim hari ini. Gunakan Edit di Riwayat.`, "error"); return;
      }
    }
    for (const r of barisFreelanceData) {
      if (_state.existingKeys.has(kunciDobel(cid, "FREELANCE:" + r.nama, tanggal, "NORMAL"))) {
        toast(`Laporan freelance ${r.nama} sudah dikirim hari ini.`, "error"); return;
      }
    }
    if (unitMobil > 0 && checkedMobil.length === 0) {
      toast("Pilih minimal 1 orang yang ikut nyuci mobil (atau isi unit mobil 0).", "error"); return;
    }

    // Hitung total motor cabang hari ini
    const existingMotor = _state.laporanHariIni
      .filter((r) => normTgl(r.tanggal) === tanggal && String(r.cabang_id) === String(cid))
      .reduce((s, r) => s + (Number(r.motor_dicuci) || 0), 0);
    const baruMotor = barisKaryawanData.reduce((s, r) => s + (r.motor || 0), 0)
      + barisFreelanceData.reduce((s, r) => s + (r.motor || 0), 0);
    const totalMotorHariIni = existingMotor + baruMotor;
    const target = targetCabang(cid);
    const tembusTarget = target > 0 && totalMotorHariIni >= target;

    const bKT = bonusKT(cid);
    const bKry = bonusKaryawan(cid);

    // Hitung pembagian porsi mobil (Rp8.000 per mobil, dibagi rata ke yang dicentang)
    // Hitung berapa banyak karyawan + freelance yang dicentang
    const jumlahPenerimaMobil = checkedMobil.length;
    const totalPorsiPekerjaMobil = unitMobil * 8000;
    let porsiPerOrang = 0;
    let sisaPorsi = 0;
    if (jumlahPenerimaMobil > 0) {
      porsiPerOrang = Math.floor(totalPorsiPekerjaMobil / jumlahPenerimaMobil);
      sisaPorsi = totalPorsiPekerjaMobil - (porsiPerOrang * jumlahPenerimaMobil);
    }

    // Tentukan siapa yang dapat sisa (KT lebih dulu; kalau tidak ada, penerima pertama)
    let penerimaSisa = null;
    if (sisaPorsi > 0) {
      // cari KT di antara checkedMobil (bukan freelance)
      const ktId = checkedMobil.find((id) => {
        const usr = _state.users.find((x) => String(x.id) === String(id));
        return usr && String(usr.role).toUpperCase() === "KEPALA_TOKO";
      });
      penerimaSisa = ktId || checkedMobil[0];
    }

    try {
      const nowIso = new Date().toISOString();

      // ===== Insert karyawan =====
      for (const r of barisKaryawanData) {
        const isKT = String(r.user.role).toUpperCase() === "KEPALA_TOKO";
        let bonus = 0;
        if (tembusTarget && r.hadir) {
          if (r.porsi === "MUTASI_ASAL") bonus = 0;
          else bonus = isKT ? bKT : bKry;
        }
        const wifi = r.porsi === "MUTASI_ASAL" ? 0 : 1000;

        // porsi mobil untuk user ini
        let porsiMobil = 0;
        if (String(r.porsi) === "NORMAL" && checkedMobil.includes(String(r.user.id))) {
          porsiMobil = porsiPerOrang;
          if (penerimaSisa && String(r.user.id) === String(penerimaSisa)) porsiMobil += sisaPorsi;
        }

        const catatan = r.porsi !== "NORMAL" ? r.porsi : "";

        await Core.apiInsert("laporan_harian", {
          id: uidBaru("lap"),
          tanggal, cabang_id: cid, user_id: r.user.id,
          motor_dicuci: r.motor, tips: r.tips, bonus,
          kasbon: r.kasbon, wifi,
          hadir: r.hadir ? "TRUE" : "FALSE",
          tembus_target: tembusTarget ? "TRUE" : "FALSE",
          created_at: nowIso, updated_at: nowIso,
          unit_mobil: 0, mobil_mode: unitMobil > 0 ? "CABANG" : "",
          porsi_mobil: porsiMobil,
          catatan, mutasi_porsi: r.porsi !== "NORMAL" ? r.porsi : ""
        });
      }

      // ===== Insert freelance =====
      for (const r of barisFreelanceData) {
        if (window.Freelance && typeof Freelance.cariDiMaster === "function") {
          const master = await Freelance.getMasterFreelance(true);
          if (!Freelance.cariDiMaster(r.nama, master)) {
            try { await Freelance.tambahFreelance(r.nama, { log: false }); } catch (e) { console.warn(e); }
          }
        }
        const userFreelanceId = "FREELANCE:" + r.nama;
        const wifi = 1000;
        // Bonus freelance: hanya jika kerja penuh (buka-tutup)
        let bonus = 0;
        if (tembusTarget && r.hadir && r.penuh) bonus = bKry;

        // porsi mobil freelance
        let porsiMobil = 0;
        if (checkedMobil.includes("FL:" + r.flId)) {
          porsiMobil = porsiPerOrang;
          if (penerimaSisa && String(penerimaSisa) === "FL:" + r.flId) porsiMobil += sisaPorsi;
        }

        await Core.apiInsert("laporan_harian", {
          id: uidBaru("lap"),
          tanggal, cabang_id: cid, user_id: userFreelanceId,
          motor_dicuci: r.motor, tips: r.tips, bonus,
          kasbon: r.kasbon, wifi,
          hadir: r.hadir ? "TRUE" : "FALSE",
          tembus_target: tembusTarget ? "TRUE" : "FALSE",
          created_at: nowIso, updated_at: nowIso,
          unit_mobil: 0, mobil_mode: unitMobil > 0 ? "CABANG" : "",
          porsi_mobil: porsiMobil,
          catatan: "FREELANCE" + (r.penuh ? "|PENUH" : ""), mutasi_porsi: ""
        });
      }

      await catatLog("INPUT_HARIAN", `Input harian ${cab.nama} tanggal ${tanggal}: ${totalMotorHariIni} motor total, ${unitMobil} mobil`, "HIJAU");
      tutupModal();
      toast("Laporan berhasil dikirim.", "sukses");
      await muatDataHarian();
      renderStatusHarian();
    } catch (err) {
      toast("Gagal simpan: " + (err.message || err), "error");
    }
  }

  // ---------- Init ----------
  async function initInput(user) {
    const u = user || getUser();
    if (!u) return;
    _state.user = u;
    if (!_state.tanggal) _state.tanggal = tglISO();
    _state.cabang = await loadCabang(true);
    _state.users = await loadUsers(true);
    renderKerangka();
    await muatDataHarian();
    renderStatusHarian();
  }

  Input.initInput = initInput;
  Input.bukaModalInput = bukaModalInput;

  window.Input = Input;
})();
