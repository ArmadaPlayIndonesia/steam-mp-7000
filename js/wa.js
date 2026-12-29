/* ============================================================
 * js/wa.js — Form Pengaduan ke Owner via WhatsApp
 * Steam MP 7000
 * ============================================================ */
a
(function () {
  "use strict";

  const WA = {};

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

  function setModal(flag) {
    if (window.Auth && typeof Auth.setModalTerbuka === "function") Auth.setModalTerbuka(flag);
  }

  function toast(msg, tipe) {
    if (window.Core && typeof Core.showToast === "function") Core.showToast(msg, tipe || "info");
    else alert(msg);
  }

  function getActiveTabName() {
    const active = document.querySelector(".tab-btn.active");
    if (!active) return "-";
    return active.getAttribute("data-tab") || active.textContent.trim() || "-";
  }

  function getPerangkat() {
    const ua = navigator.userAgent || "";
    let browser = "Browser";
    if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browser = "Chrome";
    else if (/Edg\//.test(ua)) browser = "Edge";
    else if (/Firefox\//.test(ua)) browser = "Firefox";
    else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = "Safari";
    let os = navigator.platform || "Perangkat";
    if (/Android/i.test(ua)) os = "Android";
    else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
    else if (/Windows/i.test(ua)) os = "Windows";
    else if (/Mac/i.test(ua)) os = "Mac";
    return `${os} - ${browser}`;
  }

  function getCabangNama(user) {
    if (!user) return "-";
    if (user.cabang_nama) return user.cabang_nama;
    if (window.Core && typeof Core.getCabangName === "function" && user.cabang_id) {
      const nama = Core.getCabangName(user.cabang_id);
      if (nama) return nama;
    }
    return user.cabang_id ? `Cabang ${user.cabang_id}` : "-";
  }

  function formatWaktu() {
    const d = new Date();
    const tgl = (window.Core && typeof Core.formatTanggalIndo === "function")
      ? Core.formatTanggalIndo(Core.tanggalLokalISO(d))
      : d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
    const jam = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    return `${tgl} ${jam}`;
  }

  // ---------- Floating Button ----------
  function pastikanTombolWA() {
    let btn = document.getElementById("btn-wa-float");
    if (btn) return btn;
    btn = document.createElement("button");
    btn.id = "btn-wa-float";
    btn.type = "button";
    btn.className = "btn-wa-float";
    btn.setAttribute("aria-label", "Ajukan pertanyaan ke Owner");
    btn.innerHTML = `<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
      <path fill="currentColor" d="M16 3C9.4 3 4 8.4 4 15c0 2.1.5 4.1 1.6 5.9L4 29l8.3-1.6c1.7.9 3.6 1.4 5.7 1.4 6.6 0 12-5.4 12-12S22.6 3 16 3zm0 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-4.9.9.9-4.8-.3-.4A9.7 9.7 0 016.2 15c0-5.4 4.4-9.8 9.8-9.8s9.8 4.4 9.8 9.8-4.4 9.8-9.8 9.8zm5.4-7.3c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.5-.3z"/>
    </svg>`;
    btn.addEventListener("click", openFormWA);
    document.body.appendChild(btn);
    return btn;
  }

  // ---------- Modal ----------
  function modalHTML() {
    return `
      <div class="modal-overlay" id="wa-modal-overlay" role="dialog" aria-modal="true">
        <div class="modal-card" id="wa-modal-card">
          <div class="modal-header">
            <h3>Ajukan Pertanyaan / Laporan ke Owner</h3>
            <p class="login-sub">Isi form ini agar Owner bisa bantu dengan cepat &amp; tepat.</p>
          </div>
          <div class="modal-body" id="wa-modal-body">
            ${formHTML()}
          </div>
          <div class="modal-footer" id="wa-modal-footer">
            <button type="button" class="btn btn-secondary" id="wa-btn-batal">Batal</button>
            <button type="button" class="btn btn-primary" id="wa-btn-kirim" disabled>Kirim ke WhatsApp Owner</button>
          </div>
        </div>
      </div>`;
  }

  function formHTML() {
    return `
      <div class="field">
        <label for="wa-kategori">Kategori <span style="color:#B71C1C">*</span></label>
        <select id="wa-kategori" class="input">
          <option value="">-- Pilih kategori --</option>
          <option value="Kendala Slip Gaji">Kendala Slip Gaji</option>
          <option value="Aplikasi Error">Aplikasi Error</option>
          <option value="Data Tidak Sesuai">Data Tidak Sesuai</option>
          <option value="Akses / Login">Akses / Login</option>
          <option value="Lainnya">Lainnya</option>
        </select>
        <div id="wa-kategori-desc" style="font-size:13px;color:#616161;margin-top:4px;"></div>
        <div class="error-inline" id="wa-err-kategori" style="color:#B71C1C;font-size:13px;display:none;">Kategori wajib dipilih.</div>
      </div>

      <div class="field">
        <label for="wa-detail">Detail Kendala <span style="color:#B71C1C">*</span></label>
        <textarea id="wa-detail" class="input" rows="4" maxlength="1000"
          placeholder="Jelaskan kendala Anda sedetail mungkin: apa yang terjadi, di halaman/tab mana, sejak kapan, dan dampaknya. Contoh: Di tab Gaji, total gaji BAYU tanggal 21 Des tidak sesuai, seharusnya Rp154.000 tapi tertulis Rp150.000."></textarea>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:#616161;margin-top:4px;">
          <span id="wa-err-detail" style="color:#B71C1C;display:none;">Detail minimal 10 karakter.</span>
          <span><span id="wa-detail-count">0</span>/1000</span>
        </div>
      </div>

      <div class="field">
        <label>Info Otomatis (dikirim ke Owner)</label>
        <div class="info-box" id="wa-info-box" style="background:#FAFAFA;border:1px solid #E0E0E0;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.6;"></div>
      </div>`;
  }

  function isiInfoOtomatis() {
    const u = getUser();
    const box = document.getElementById("wa-info-box");
    if (!box) return;
    const nama = u?.nama || "-";
    const uid = u?.user_id || "-";
    const role = u?.role || "-";
    const jab = u?.jabatan || "";
    const roleLabel = jab ? `${role} (${jab})` : role;
    const cabang = getCabangNama(u);
    const waktu = formatWaktu();
    const halaman = getActiveTabName();
    const perangkat = getPerangkat();

    box.innerHTML = `
      <div><b>Nama:</b> ${esc(nama)}</div>
      <div><b>ID:</b> ${esc(uid)}</div>
      <div><b>Role:</b> ${esc(roleLabel)}</div>
      <div><b>Cabang:</b> ${esc(cabang)}</div>
      <div><b>Waktu:</b> ${esc(waktu)}</div>
      <div><b>Halaman:</b> ${esc(halaman)}</div>
      <div><b>Perangkat:</b> ${esc(perangkat)}</div>`;
  }

  function kategoriDesc(k) {
    switch (k) {
      case "Kendala Slip Gaji": return "Hitungan gaji tidak sesuai, gaji kurang, slip tidak muncul, dll.";
      case "Aplikasi Error": return "Tidak bisa input, data tidak tersimpan, halaman blank, loading terus, dll.";
      case "Data Tidak Sesuai": return "Laporan salah, target salah, user/cabang salah, mutasi salah, dll.";
      case "Akses / Login": return "Tidak bisa login, password lupa, akun terkunci, iklan tidak muncul, dll.";
      case "Lainnya": return "Tulis sendiri kendala Anda di kolom detail.";
      default: return "";
    }
  }

  function openFormWA() {
    // hapus modal lama kalau ada
    const lama = document.getElementById("wa-modal-overlay");
    if (lama) lama.remove();

    const wrap = document.createElement("div");
    wrap.innerHTML = modalHTML();
    document.body.appendChild(wrap.firstElementChild);

    const overlay = document.getElementById("wa-modal-overlay");
    const card = document.getElementById("wa-modal-card");

    // klik luar modal menutup
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeFormWA();
    });

    document.getElementById("wa-btn-batal").addEventListener("click", closeFormWA);

    const selKategori = document.getElementById("wa-kategori");
    const txtDetail = document.getElementById("wa-detail");
    const btnKirim = document.getElementById("wa-btn-kirim");
    const desc = document.getElementById("wa-kategori-desc");
    const errKat = document.getElementById("wa-err-kategori");
    const errDet = document.getElementById("wa-err-detail");
    const count = document.getElementById("wa-detail-count");

    isiInfoOtomatis();

    function validasi() {
      const kat = selKategori.value.trim();
      const det = txtDetail.value.trim();
      const ok = kat !== "" && det.length >= 10;
      btnKirim.disabled = !ok;
      errKat.style.display = kat ? "none" : (selKategori.dataset.touched ? "block" : "none");
      errDet.style.display = (det.length >= 10 || !txtDetail.dataset.touched) ? "none" : "block";
      return ok;
    }

    selKategori.addEventListener("change", () => {
      selKategori.dataset.touched = "1";
      desc.textContent = kategoriDesc(selKategori.value);
      validasi();
    });

    txtDetail.addEventListener("input", () => {
      txtDetail.dataset.touched = "1";
      count.textContent = String(txtDetail.value.length);
      validasi();
    });

    btnKirim.addEventListener("click", () => {
      if (!validasi()) return;
      const u = getUser();
      const kat = selKategori.value.trim();
      const det = txtDetail.value.trim();
      const pesan = [
        "Halo Owner, saya ingin melaporkan kendala:",
        `Kategori : ${kat}`,
        `Detail   : ${det}`,
        `Nama     : ${u?.nama || "-"}`,
        `ID       : ${u?.user_id || "-"}`,
        `Role     : ${u?.jabatan ? u.role + " (" + u.jabatan + ")" : (u?.role || "-")}`,
        `Cabang   : ${getCabangNama(u)}`,
        `Waktu    : ${formatWaktu()}`,
        `Halaman  : ${getActiveTabName()}`,
        `Perangkat: ${getPerangkat()}`,
        "Mohon dibantu. Terima kasih."
      ].join("\n");

      tampilkanPreview(pesan);
    });

    setModal(true);
  }

  function tampilkanPreview(pesan) {
    const body = document.getElementById("wa-modal-body");
    const footer = document.getElementById("wa-modal-footer");
    const headerTitle = document.querySelector("#wa-modal-card .modal-header h3");
    if (headerTitle) headerTitle.textContent = "Preview Pesan";
    const headerSub = document.querySelector("#wa-modal-card .modal-header .login-sub");
    if (headerSub) headerSub.textContent = "Periksa pesan sebelum dikirim ke Owner.";

    body.innerHTML = `
      <div class="field">
        <label>Pesan yang akan dikirim:</label>
        <textarea id="wa-preview-text" class="input" rows="10" readonly></textarea>
      </div>`;
    document.getElementById("wa-preview-text").value = pesan;

    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" id="wa-btn-kembali">Kembali</button>
      <button type="button" class="btn btn-secondary" id="wa-btn-salin">Salin Pesan</button>
      <button type="button" class="btn btn-primary" id="wa-btn-buka">Buka WhatsApp</button>`;

    document.getElementById("wa-btn-kembali").addEventListener("click", () => {
      const body2 = document.getElementById("wa-modal-body");
      const footer2 = document.getElementById("wa-modal-footer");
      if (headerTitle) headerTitle.textContent = "Ajukan Pertanyaan / Laporan ke Owner";
      if (headerSub) headerSub.textContent = "Isi form ini agar Owner bisa bantu dengan cepat & tepat.";
      body2.innerHTML = formHTML();
      footer2.innerHTML = `
        <button type="button" class="btn btn-secondary" id="wa-btn-batal">Batal</button>
        <button type="button" class="btn btn-primary" id="wa-btn-kirim">Kirim ke WhatsApp Owner</button>`;
      // re-bind form
      document.getElementById("wa-btn-batal").addEventListener("click", closeFormWA);
      rebindForm();
    });

    document.getElementById("wa-btn-salin").addEventListener("click", () => {
      salinPesan(pesan);
    });

    document.getElementById("wa-btn-buka").addEventListener("click", () => {
      bukaWhatsApp(pesan);
      closeFormWA();
    });
  }

  // Rebind form setelah kembali dari preview
  function rebindForm() {
    const selKategori = document.getElementById("wa-kategori");
    const txtDetail = document.getElementById("wa-detail");
    const btnKirim = document.getElementById("wa-btn-kirim");
    const desc = document.getElementById("wa-kategori-desc");
    const errKat = document.getElementById("wa-err-kategori");
    const errDet = document.getElementById("wa-err-detail");
    const count = document.getElementById("wa-detail-count");
    isiInfoOtomatis();

    function validasi() {
      const kat = selKategori.value.trim();
      const det = txtDetail.value.trim();
      const ok = kat !== "" && det.length >= 10;
      btnKirim.disabled = !ok;
      errKat.style.display = kat ? "none" : (selKategori.dataset.touched ? "block" : "none");
      errDet.style.display = (det.length >= 10 || !txtDetail.dataset.touched) ? "none" : "block";
      return ok;
    }

    selKategori.addEventListener("change", () => {
      selKategori.dataset.touched = "1";
      desc.textContent = kategoriDesc(selKategori.value);
      validasi();
    });
    txtDetail.addEventListener("input", () => {
      txtDetail.dataset.touched = "1";
      count.textContent = String(txtDetail.value.length);
      validasi();
    });
    btnKirim.addEventListener("click", () => {
      if (!validasi()) return;
      const u = getUser();
      const kat = selKategori.value.trim();
      const det = txtDetail.value.trim();
      const pesan = [
        "Halo Owner, saya ingin melaporkan kendala:",
        `Kategori : ${kat}`,
        `Detail   : ${det}`,
        `Nama     : ${u?.nama || "-"}`,
        `ID       : ${u?.user_id || "-"}`,
        `Role     : ${u?.jabatan ? u.role + " (" + u.jabatan + ")" : (u?.role || "-")}`,
        `Cabang   : ${getCabangNama(u)}`,
        `Waktu    : ${formatWaktu()}`,
        `Halaman  : ${getActiveTabName()}`,
        `Perangkat: ${getPerangkat()}`,
        "Mohon dibantu. Terima kasih."
      ].join("\n");
      tampilkanPreview(pesan);
    });
  }

  function closeFormWA() {
    const overlay = document.getElementById("wa-modal-overlay");
    if (overlay) overlay.remove();
    setModal(false);
  }

  function bukaWhatsApp(pesan) {
    const nomor = (window.APP_CONFIG && APP_CONFIG.WA_OWNER_NUMBER) || "6281525742110";
    const url = `https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}`;
    window.open(url, "_blank");
  }

  function salinPesan(pesan) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(pesan)
        .then(() => toast("Pesan disalin.", "sukses"))
        .catch(() => toast("Gagal menyalin pesan.", "error"));
    } else {
      const ta = document.createElement("textarea");
      ta.value = pesan;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); toast("Pesan disalin.", "sukses"); }
      catch { toast("Gagal menyalin pesan.", "error"); }
      ta.remove();
    }
  }

  function initWA(user) {
    pastikanTombolWA();
  }

  WA.initWA = initWA;
  WA.openFormWA = openFormWA;
  WA.closeFormWA = closeFormWA;
  WA.bukaWhatsApp = bukaWhatsApp;
  WA.salinPesan = salinPesan;

  window.WA = WA;
})();
