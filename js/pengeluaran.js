/* ============================================================
 * js/pengeluaran.js — Menu Pengeluaran (khusus OWNER & ADMIN)
 * Steam MP 7000
 * ============================================================ */

(function () {
  "use strict";

  const Pengeluaran = {};
  let _state = {
    tanggal: "",
    cabangFilter: "",
    data: [],
    tampil: 0,
    perHalaman: 20,
    cabang: []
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
    return iso;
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

  function clearCache() {
    if (window.Core && typeof Core.clearCache === "function") Core.clearCache();
  }

  function uidBaru(prefix) {
    return (prefix || "id") + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }

  function kategoriList() {
    if (window.APP_CONFIG && Array.isArray(APP_CONFIG.KATEGORI_PENGELUARAN) && APP_CONFIG.KATEGORI_PENGELUARAN.length) {
      return APP_CONFIG.KATEGORI_PENGELUARAN;
    }
    return ["Beras", "Kopi", "Kanebo", "Lap", "Sikat", "Sabun", "Galon", "Pembayaran Wifi", "Lainnya"];
  }

  function satuanList() {
    if (window.APP_CONFIG && Array.isArray(APP_CONFIG.SATUAN_PENGELUARAN) && APP_CONFIG.SATUAN_PENGELUARAN.length) {
      return APP_CONFIG.SATUAN_PENGELUARAN;
    }
    return ["pcs", "kg", "liter", "botol", "pack", "lainnya"];
  }

  function namaCabangById(id) {
    const c = _state.cabang.find((x) => String(x.id) === String(id));
    return c ? c.nama : "-";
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

  async function loadPengeluaranRaw(filter) {
    const f = filter || {};
    const res = await Core.apiRead("pengeluaran", f);
    return Array.isArray(res) ? res : (res && res.data) || [];
  }

  // ---------- Render Kerangka ----------
  function renderKerangka() {
    const c = document.getElementById("tab-pengeluaran");
    if (!c) return;
    const cabOpt = _state.cabang.map((x) =>
      `<option value="${esc(x.id)}" ${String(_state.cabangFilter) === String(x.id) ? "selected" : ""}>${esc(x.nama)}</option>`
    ).join("");

    c.innerHTML = `
      <div class="page">
        <div class="card">
          <div class="card-title">Ringkasan Pengeluaran</div>
          <div class="grid-2">
            <div class="stat-card">
              <div class="stat-label">Pengeluaran Harian</div>
              <div class="stat-value" id="pg-stat-hari">Rp 0</div>
              <div style="font-size:12px;color:#616161;" id="pg-stat-hari-tgl">${esc(fmtTglIndo(_state.tanggal))}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Pengeluaran Bulan Ini</div>
              <div class="stat-value" id="pg-stat-bulan">Rp 0</div>
              <div style="font-size:12px;color:#616161;" id="pg-stat-bulan-label">-</div>
            </div>
          </div>
          <div style="margin-top:10px;">
            <div class="stat-label" style="margin-bottom:6px;">Total per Cabang (Bulan Ini)</div>
            <div id="pg-per-cabang"></div>
          </div>
        </div>

        <div class="card" style="margin-top:12px;">
          <div class="card-title">Daftar Pengeluaran</div>
          <div class="form-row">
            <div class="field">
              <label for="pg-filter-tanggal">Filter Tanggal</label>
              <input type="date" id="pg-filter-tanggal" class="input">
            </div>
            <div class="field">
              <label for="pg-filter-cabang">Filter Cabang</label>
              <select id="pg-filter-cabang" class="input">
                <option value="">Semua Cabang</option>
                ${cabOpt}
              </select>
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="pg-btn-hariini">Hari Ini</button>
            <button type="button" class="btn btn-secondary btn-sm" id="pg-btn-kemarin">Kemarin</button>
          </div>
          <div id="pg-info" style="margin-top:10px;font-size:14px;color:#616161;"></div>
          <div style="margin-top:10px;">
            <button type="button" class="btn btn-primary" id="pg-btn-tambah">+ Tambah Pengeluaran</button>
          </div>
        </div>

        <div id="pg-list" style="margin-top:12px;"></div>
        <div id="pg-more-wrap" style="margin-top:12px;text-align:center;display:none;">
          <button type="button" class="btn btn-secondary" id="pg-btn-more">Muat Lebih Banyak</button>
        </div>
      </div>`;

    const inputTgl = document.getElementById("pg-filter-tanggal");
    inputTgl.value = _state.tanggal;
    inputTgl.addEventListener("change", () => {
      _state.tanggal = inputTgl.value || tglISO();
      muatDaftar();
    });
    const selCab = document.getElementById("pg-filter-cabang");
    selCab.addEventListener("change", () => {
      _state.cabangFilter = selCab.value;
      muatDaftar();
    });
    document.getElementById("pg-btn-hariini").addEventListener("click", () => {
      _state.tanggal = tglISO(); inputTgl.value = _state.tanggal; muatDaftar();
    });
    document.getElementById("pg-btn-kemarin").addEventListener("click", () => {
      _state.tanggal = tglKemarin(); inputTgl.value = _state.tanggal; muatDaftar();
    });
    document.getElementById("pg-btn-tambah").addEventListener("click", () => bukaFormPengeluaran(null));
    document.getElementById("pg-btn-more").addEventListener("click", () => {
      _state.tampil += _state.perHalaman;
      renderList();
    });
  }

  // ---------- Render daftar ----------
  function renderList() {
    const list = document.getElementById("pg-list");
    const info = document.getElementById("pg-info");
    const moreWrap = document.getElementById("pg-more-wrap");
    if (!list) return;
    const total = _state.data.length;
    const tampil = Math.min(_state.tampil, total);
    const potong = _state.data.slice(0, tampil);

    if (total === 0) {
      list.innerHTML = `<div class="empty-state">Belum ada pengeluaran</div>`;
      info.textContent = `Menampilkan pengeluaran tanggal ${fmtTglIndo(_state.tanggal)} — 0 data`;
      moreWrap.style.display = "none";
      return;
    }

    const totalHariIni = _state.data.reduce((s, r) => s + (Number(r.total) || 0), 0);
    info.textContent = `Menampilkan pengeluaran tanggal ${fmtTglIndo(_state.tanggal)} — ${total} data • Total: ${fmtRp(totalHariIni)}`;

    list.innerHTML = potong.map((r) => `
      <div class="card" style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
          <div>
            <b>${esc(r.kategori || "-")}</b>${r.nama_item ? ` — ${esc(r.nama_item)}` : ""}
            <div style="font-size:13px;color:#616161;">
              ${esc(fmtTglIndo(normTgl(r.tanggal)))} • ${esc(namaCabangById(r.cabang_id))} • ${esc(r.jumlah)} ${esc(r.satuan || "")} × ${fmtRp(r.harga_satuan)} = <b>${fmtRp(r.total)}</b>
            </div>
            ${r.keterangan ? `<div style="font-size:13px;color:#616161;margin-top:4px;">${esc(r.keterangan)}</div>` : ""}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-pg-edit="${esc(r.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-pg-hapus="${esc(r.id)}">Hapus</button>
          </div>
        </div>
      </div>`).join("");

    list.querySelectorAll("[data-pg-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pg-edit");
        const row = _state.data.find((x) => String(x.id) === String(id));
        if (row) bukaFormPengeluaran(row);
      });
    });
    list.querySelectorAll("[data-pg-hapus]").forEach((btn) => {
      btn.addEventListener("click", () => hapusPengeluaran(btn.getAttribute("data-pg-hapus")));
    });

    moreWrap.style.display = total > tampil ? "block" : "none";
  }

  // ---------- Form ----------
  function modalHTML(row) {
    const isEdit = !!row;
    const cabOpt = _state.cabang.map((c) =>
      `<option value="${esc(c.id)}" ${String(row?.cabang_id) === String(c.id) ? "selected" : ""}>${esc(c.nama)}</option>`
    ).join("");
    const katOpt = kategoriList().map((k) =>
      `<option value="${esc(k)}" ${row?.kategori === k ? "selected" : ""}>${esc(k)}</option>`
    ).join("");
    const satOpt = satuanList().map((s) =>
      `<option value="${esc(s)}" ${row?.satuan === s ? "selected" : ""}>${esc(s)}</option>`
    ).join("");

    return `
      <div class="modal-overlay" id="pg-modal-overlay">
        <div class="modal-card">
          <div class="modal-header">
            <h3>${isEdit ? "Edit Pengeluaran" : "Tambah Pengeluaran"}</h3>
          </div>
          <div class="modal-body">
            <div class="field">
              <label for="pg-f-cabang">Cabang</label>
              <select id="pg-f-cabang" class="input">
                ${cabOpt}
              </select>
            </div>
            <div class="field">
              <label for="pg-f-tanggal">Tanggal</label>
              <input type="date" id="pg-f-tanggal" class="input" value="${esc(row?.tanggal ? normTgl(row.tanggal) : _state.tanggal)}">
            </div>
            <div class="field">
              <label for="pg-f-kategori">Kategori</label>
              <select id="pg-f-kategori" class="input">
                ${katOpt}
              </select>
            </div>
            <div class="field" id="pg-f-namaitem-wrap" style="display:none;">
              <label for="pg-f-namaitem">Nama Item (tulis manual untuk kategori Lainnya)</label>
              <input type="text" id="pg-f-namaitem" class="input" value="${esc(row?.nama_item || "")}">
            </div>
            <div class="form-row">
              <div class="field">
                <label for="pg-f-jumlah">Jumlah</label>
                <input type="number" id="pg-f-jumlah" class="input" min="0" value="${esc(row?.jumlah ?? 0)}">
              </div>
              <div class="field">
                <label for="pg-f-satuan">Satuan</label>
                <select id="pg-f-satuan" class="input">
                  ${satOpt}
                </select>
              </div>
            </div>
            <div class="field">
              <label for="pg-f-harga">Harga Satuan (Rp)</label>
              <input type="text" id="pg-f-harga" class="input" inputmode="numeric" value="${esc(row?.harga_satuan ?? 0)}">
            </div>
            <div class="field">
              <label>Total</label>
              <div id="pg-f-total" style="font-weight:700;color:#B71C1C;font-size:18px;">Rp 0</div>
            </div>
            <div class="field">
              <label for="pg-f-ket">Keterangan (opsional)</label>
              <input type="text" id="pg-f-ket" class="input" value="${esc(row?.keterangan || "")}">
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="pg-f-batal">Batal</button>
            <button type="button" class="btn btn-primary" id="pg-f-simpan">Simpan</button>
          </div>
        </div>
      </div>`;
  }

  function bukaFormPengeluaran(row) {
    const lama = document.getElementById("pg-modal-overlay");
    if (lama) lama.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = modalHTML(row);
    document.body.appendChild(wrap.firstElementChild);
    const overlay = document.getElementById("pg-modal-overlay");
    overlay.addEventListener("click", (e) => { if (e.target === overlay) tutupModal(); });
    document.getElementById("pg-f-batal").addEventListener("click", tutupModal);
    document.getElementById("pg-f-simpan").addEventListener("click", () => simpanPengeluaran(row));

    const selKat = document.getElementById("pg-f-kategori");
    const wrapNama = document.getElementById("pg-f-namaitem-wrap");
    const inpJumlah = document.getElementById("pg-f-jumlah");
    const inpHarga = document.getElementById("pg-f-harga");
    const divTotal = document.getElementById("pg-f-total");

    function cekKategori() {
      const isLain = selKat.value === "Lainnya";
      wrapNama.style.display = isLain ? "block" : "none";
    }
    function hitungTotal() {
      const j = Number(inpJumlah.value) || 0;
      const h = (window.Core && Core.parseAngkaRibuan) ? Core.parseAngkaRibuan(inpHarga.value) : Number(inpHarga.value) || 0;
      divTotal.textContent = fmtRp(j * h);
    }
    selKat.addEventListener("change", cekKategori);
    inpJumlah.addEventListener("input", hitungTotal);
    inpHarga.addEventListener("input", hitungTotal);
    cekKategori();
    hitungTotal();
    setModal(true);
  }

  function tutupModal() {
    const o = document.getElementById("pg-modal-overlay");
    if (o) o.remove();
    setModal(false);
  }

  async function simpanPengeluaran(row) {
    const cabangId = document.getElementById("pg-f-cabang").value;
    const tanggal = document.getElementById("pg-f-tanggal").value || _state.tanggal;
    const kategori = document.getElementById("pg-f-kategori").value;
    const namaItemInput = document.getElementById("pg-f-namaitem").value.trim();
    const jumlah = Number(document.getElementById("pg-f-jumlah").value) || 0;
    const satuan = document.getElementById("pg-f-satuan").value;
    const harga = (window.Core && Core.parseAngkaRibuan)
      ? Core.parseAngkaRibuan(document.getElementById("pg-f-harga").value)
      : Number(document.getElementById("pg-f-harga").value) || 0;
    const keterangan = document.getElementById("pg-f-ket").value.trim();

    if (!cabangId) { toast("Cabang wajib dipilih.", "error"); return; }
    if (!tanggal) { toast("Tanggal wajib diisi.", "error"); return; }
    if (!kategori) { toast("Kategori wajib dipilih.", "error"); return; }
    if (kategori === "Lainnya" && !namaItemInput) {
      toast("Nama item wajib diisi untuk kategori Lainnya.", "error"); return;
    }
    if (jumlah <= 0) { toast("Jumlah harus lebih dari 0.", "error"); return; }
    if (harga < 0) { toast("Harga satuan tidak valid.", "error"); return; }

    const namaItem = kategori === "Lainnya" ? namaItemInput : kategori;
    const total = jumlah * harga;

    try {
      const u = getUser();
      if (row) {
        await Core.apiUpdate("pengeluaran", row.id, {
          tanggal, cabang_id: cabangId, kategori, nama_item: namaItem,
          jumlah, satuan, harga_satuan: harga, total, keterangan,
          input_by: row.input_by || u?.id || "",
          updated_at: new Date().toISOString()
        });
        await catatLog("EDIT_PENGELUARAN", `Edit pengeluaran ${namaItem} (${namaCabangById(cabangId)}) ${fmtRp(total)}`, "KUNING");
      } else {
        await Core.apiInsert("pengeluaran", {
          id: uidBaru("pg"),
          tanggal, cabang_id: cabangId, kategori, nama_item: namaItem,
          jumlah, satuan, harga_satuan: harga, total, keterangan,
          input_by: u?.id || "",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
        await catatLog("TAMBAH_PENGELUARAN", `Tambah pengeluaran ${namaItem} (${namaCabangById(cabangId)}) ${fmtRp(total)}`, "HIJAU");
      }
      tutupModal();
      toast("Pengeluaran tersimpan.", "sukses");
      await muatRingkasan();
      await muatDaftar();
    } catch (err) {
      toast("Gagal simpan: " + (err.message || err), "error");
    }
  }

  async function hapusPengeluaran(id) {
    const row = _state.data.find((x) => String(x.id) === String(id));
    if (!row) return;
    const ok = await confirm(`Yakin hapus pengeluaran ${row.nama_item || row.kategori} (${fmtRp(row.total)})?`, "Hapus Pengeluaran");
    if (!ok) return;
    try {
      await Core.apiDelete("pengeluaran", id);
      await catatLog("HAPUS_PENGELUARAN", `Hapus pengeluaran ${row.nama_item || row.kategori} ${fmtRp(row.total)}`, "MERAH");
      toast("Pengeluaran dihapus.", "sukses");
      await muatRingkasan();
      await muatDaftar();
    } catch (err) {
      toast("Gagal hapus: " + (err.message || err), "error");
    }
  }

  // ---------- Ringkasan ----------
  function filterBulanAwal() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  }

  function totalByTanggal(data, iso) {
    return data
      .filter((r) => normTgl(r.tanggal) === iso)
      .reduce((s, r) => s + (Number(r.total) || 0), 0);
  }

  function totalBulanIni(data) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const prefix = `${y}-${m}`;
    return data
      .filter((r) => normTgl(r.tanggal).startsWith(prefix))
      .reduce((s, r) => s + (Number(r.total) || 0), 0);
  }

  function totalPerCabangBulanIni(data) {
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const map = {};
    data.forEach((r) => {
      const tgl = normTgl(r.tanggal);
      if (!tgl.startsWith(prefix)) return;
      const cid = String(r.cabang_id || "?");
      map[cid] = (map[cid] || 0) + (Number(r.total) || 0);
    });
    return map;
  }

  async function muatRingkasan() {
    try {
      const semua = await loadPengeluaranRaw();
      const elHari = document.getElementById("pg-stat-hari");
      const elBulan = document.getElementById("pg-stat-bulan");
      const elPerCab = document.getElementById("pg-per-cabang");
      const elBulanLbl = document.getElementById("pg-stat-bulan-label");
      if (elHari) elHari.textContent = fmtRp(totalByTanggal(semua, _state.tanggal));
      if (elBulan) elBulan.textContent = fmtRp(totalBulanIni(semua));
      if (elBulanLbl) {
        const d = new Date();
        elBulanLbl.textContent = d.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
      }

      const perCab = totalPerCabangBulanIni(semua);
      if (elPerCab) {
        const cabArr = _state.cabang || [];
        if (cabArr.length === 0) {
          elPerCab.innerHTML = `<div class="empty-state">Belum ada cabang</div>`;
        } else {
          elPerCab.innerHTML = cabArr.map((c) => {
            const total = perCab[String(c.id)] || 0;
            return `
              <div class="card" style="margin-bottom:8px;cursor:pointer;" data-pg-pilih-cabang="${esc(c.id)}">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <b>${esc(c.nama)}</b>
                  <span>${fmtRp(total)}</span>
                </div>
                <div style="font-size:12px;color:#616161;">Klik untuk lihat rincian per tanggal</div>
              </div>`;
          }).join("");

          elPerCab.querySelectorAll("[data-pg-pilih-cabang]").forEach((el) => {
            el.addEventListener("click", () => {
              _state.cabangFilter = el.getAttribute("data-pg-pilih-cabang");
              const selCab = document.getElementById("pg-filter-cabang");
              if (selCab) selCab.value = _state.cabangFilter;
              muatDaftar();
            });
          });
        }
      }
    } catch (e) {
      console.warn("Gagal muat ringkasan:", e);
    }
  }

  async function muatDaftar() {
    const list = document.getElementById("pg-list");
    if (list) list.innerHTML = `<div class="loading-inline">Memuat pengeluaran...</div>`;
    try {
      const filter = {};
      if (_state.tanggal) filter.tanggal = _state.tanggal;
      if (_state.cabangFilter) filter.cabang_id = _state.cabangFilter;

      let data = await loadPengeluaranRaw(filter);

      // Fallback: kalau filter tanggal tidak didukung backend, ambil semua & filter
      if (_state.tanggal && data.length === 0) {
        const semua = await loadPengeluaranRaw();
        data = semua.filter((r) => normTgl(r.tanggal) === _state.tanggal);
      }

      if (_state.cabangFilter) {
        data = data.filter((r) => String(r.cabang_id) === String(_state.cabangFilter));
      }

      data.sort((a, b) => {
        const ta = normTgl(a.tanggal), tb = normTgl(b.tanggal);
        if (ta !== tb) return tb.localeCompare(ta);
        return (new Date(b.created_at || 0).getTime()) - (new Date(a.created_at || 0).getTime());
      });

      _state.data = data;
      _state.tampil = _state.perHalaman;
      renderList();
    } catch (err) {
      if (list) list.innerHTML = `<div class="empty-state">Gagal memuat: ${esc(err.message || err)}</div>`;
    }
  }

  // ---------- API untuk dashboard ----------
  async function totalPengeluaranHariIni(tanggal) {
    const tgl = tanggal || tglISO();
    try {
      const data = await loadPengeluaranRaw();
      return data.filter((r) => normTgl(r.tanggal) === tgl).reduce((s, r) => s + (Number(r.total) || 0), 0);
    } catch { return 0; }
  }

  async function totalPengeluaranBulanIni() {
    try {
      const data = await loadPengeluaranRaw();
      return totalBulanIni(data);
    } catch { return 0; }
  }

  // ---------- Init ----------
  async function initPengeluaran(user) {
    const u = user || getUser();
    if (!u) return;
    const role = (u.role || "").toUpperCase();
    if (role !== "OWNER" && role !== "ADMIN") {
      const c = document.getElementById("tab-pengeluaran");
      if (c) c.innerHTML = `<div class="empty-state">Tab Pengeluaran hanya untuk Owner & Admin.</div>`;
      return;
    }
    if (!_state.tanggal) _state.tanggal = tglISO();
    _state.cabang = await loadCabang(true);
    renderKerangka();
    await muatRingkasan();
    await muatDaftar();
  }

  Pengeluaran.initPengeluaran = initPengeluaran;
  Pengeluaran.bukaFormPengeluaran = bukaFormPengeluaran;
  Pengeluaran.totalPengeluaranHariIni = totalPengeluaranHariIni;
  Pengeluaran.totalPengeluaranBulanIni = totalPengeluaranBulanIni;

  window.Pengeluaran = Pengeluaran;
})();
