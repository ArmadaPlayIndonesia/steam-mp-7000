/* ============================================================================
 * js/dashboard.js — Steam MP 7000
 * Menangani render tab Dashboard untuk semua role (Owner, Admin, Kepala Toko,
 * Karyawan) di dashboard.html.
 *
 * Ketergantungan (sudah ada di tahap sebelumnya):
 *   - Core.apiRead, Core.formatRupiah, Core.tanggalLokalISO,
 *     Core.normalisasiTanggal, Core.getCabang, Core.getUsers
 *   - Auth.getUser()
 *   - window.AppState (cache data terakhir)
 *
 * Semua fungsi diekspor lewat window.Dashboard dan juga tersedia sebagai
 * global top-level (initDashboard, renderDashboard, refreshDashboard).
 * ========================================================================== */

(function (global) {
  'use strict';

  // --------------------------------------------------------------------------
  // KONSTANTA BISNIS (tarif & aturan)
  // --------------------------------------------------------------------------
  const TARIF = {
    GAJI_MOTOR: 3000,        // gaji karyawan/KT per motor
    WIFI: 1000,              // potongan wifi wajib (tetap walau tidak hadir)
    OWNER_MOTOR: 4000,       // pendapatan owner per motor
    OWNER_MOBIL: 12000,      // pendapatan owner per unit mobil
    OMZET_MOTOR: 7000,       // omzet kotor per motor
    OMZET_MOBIL: 20000       // omzet kotor per unit mobil
  };

  // --------------------------------------------------------------------------
  // STATE INTERNAL
  // --------------------------------------------------------------------------
  const state = {
    loading: false,
    lastUser: null
  };

  // Pastikan AppState tersedia
  if (!global.AppState) global.AppState = {};
  if (!global.AppState.dashboardData) global.AppState.dashboardData = null;

  // --------------------------------------------------------------------------
  // HELPER UMUM
  // --------------------------------------------------------------------------

  /** Ambil elemen container tab dashboard. */
  function getContainer() {
    return document.getElementById('tab-dashboard');
  }

  /** Tampilkan loading lokal di dalam container tab (bukan seluruh halaman). */
  function showLoading(container, message) {
    if (!container) return;
    container.innerHTML =
      '<div class="dash-loading" style="padding:24px;text-align:center;color:#666;">' +
      '<div class="spinner" style="margin:0 auto 8px;"></div>' +
      '<div>' + (message || 'Memuat data dashboard...') + '</div>' +
      '</div>';
  }

  /** Tampilkan pesan error lokal di dalam container tab. */
  function showError(container, message) {
    if (!container) return;
    container.innerHTML =
      '<div class="dash-error" style="padding:24px;text-align:center;color:#c0392b;">' +
      '<div style="font-size:28px;margin-bottom:8px;">⚠️</div>' +
      '<div>' + (message || 'Gagal memuat data dashboard.') + '</div>' +
      '<button type="button" class="btn btn-sm" onclick="refreshDashboard()" ' +
      'style="margin-top:12px;">Coba Lagi</button>' +
      '</div>';
  }

  /** Escape HTML sederhana untuk mencegah injeksi teks. */
  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Format angka ribuan tanpa Rp (untuk jumlah motor/unit). */
  function formatAngka(n) {
    const num = Number(n) || 0;
    return num.toLocaleString('id-ID');
  }

  /** Format rupiah; jika fungsi Core tersedia pakai itu, fallback manual. */
  function formatRupiah(n) {
    if (global.Core && typeof global.Core.formatRupiah === 'function') {
      return global.Core.formatRupiah(n);
    }
    const num = Number(n) || 0;
    const neg = num < 0;
    const abs = Math.abs(num).toLocaleString('id-ID');
    return (neg ? '-Rp' : 'Rp') + abs;
  }

  /** Tanggal lokal ISO (YYYY-MM-DD) hari ini. */
  function hariIniISO() {
    if (global.Core && typeof global.Core.tanggalLokalISO === 'function') {
      return global.Core.tanggalLokalISO();
    }
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  /** Normalisasi tanggal ke ISO YYYY-MM-DD. */
  function normTanggal(val) {
    if (global.Core && typeof global.Core.normalisasiTanggal === 'function') {
      return global.Core.normalisasiTanggal(val);
    }
    if (!val) return '';
    if (val instanceof Date) {
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, '0');
      const d = String(val.getDate()).padStart(2, '0');
      return y + '-' + m + '-' + d;
    }
    const s = String(val).trim();
    // Sudah ISO?
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    // Format dd/mm/yyyy
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) {
      return m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
    }
    return s;
  }

  /** Ambil bulan berjalan dalam format YYYY-MM dari tanggal ISO. */
  function bulanDariISO(iso) {
    return String(iso || '').slice(0, 7);
  }

  /** Label tanggal Indonesia: "DD Bulan YYYY". */
  function labelTanggal(iso) {
    const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const s = normTanggal(iso);
    const parts = s.split('-');
    if (parts.length !== 3) return s;
    const d = parseInt(parts[2], 10);
    const m = parseInt(parts[1], 10) - 1;
    const y = parts[0];
    if (isNaN(d) || isNaN(m) || !bulan[m]) return s;
    return d + ' ' + bulan[m] + ' ' + y;
  }

  /** Label bulan Indonesia: "Bulan YYYY". */
  function labelBulan(yyyyMM) {
    const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const parts = String(yyyyMM || '').split('-');
    if (parts.length !== 2) return yyyyMM;
    const m = parseInt(parts[1], 10) - 1;
    if (isNaN(m) || !bulan[m]) return yyyyMM;
    return bulan[m] + ' ' + parts[0];
  }

  // --------------------------------------------------------------------------
  // HELPER PARSING DATA MOBIL DI KOLOM CATATAN
  // Format: "MOBIL:2|BAGI_RATA" atau "MOBIL:1|PILIH:user1,user2"
  // --------------------------------------------------------------------------

  /**
   * Parse string catatan untuk mencari info mobil.
   * Mengembalikan objek { unit: number, mode: 'BAGI_RATA'|'PILIH'|null,
   *                      pilih: [string] } atau null bila tidak ada.
   */
  function parseMobilCatatan(catatan) {
    if (!catatan) return null;
    const s = String(catatan);
    const match = s.match(/MOBIL\s*:\s*(\d+)(?:\s*\|\s*([A-Z_]+))?(?:\s*:\s*([^|]+))?/i);
    if (!match) return null;
    const unit = parseInt(match[1], 10) || 0;
    const modeRaw = (match[2] || '').toUpperCase();
    const pilihRaw = (match[3] || '').trim();
    let mode = null;
    if (modeRaw === 'BAGI_RATA') mode = 'BAGI_RATA';
    else if (modeRaw === 'PILIH') mode = 'PILIH';
    const pilih = pilihRaw
      ? pilihRaw.split(',').map(function (x) { return x.trim(); }).filter(Boolean)
      : [];
    return { unit: unit, mode: mode, pilih: pilih };
  }

  /**
   * Ekstrak jumlah unit mobil dari satu record laporan_harian.
   * Prioritas: kolom unit_mobil -> parse catatan.
   */
  function getUnitMobil(rec) {
    if (!rec) return 0;
    if (rec.unit_mobil !== undefined && rec.unit_mobil !== null && rec.unit_mobil !== '') {
      const n = parseInt(rec.unit_mobil, 10);
      if (!isNaN(n)) return n;
    }
    const parsed = parseMobilCatatan(rec.catatan);
    if (parsed) return parsed.unit || 0;
    return 0;
  }

  /**
   * Ekstrak mode mobil dari satu record.
   * Prioritas: kolom mobil_mode -> parse catatan.
   */
  function getMobilMode(rec) {
    if (!rec) return null;
    if (rec.mobil_mode) return String(rec.mobil_mode).toUpperCase();
    const parsed = parseMobilCatatan(rec.catatan);
    if (parsed && parsed.mode) return parsed.mode;
    return null;
  }

  /**
   * Ekstrak daftar user yang dipilih untuk porsi mobil (mode PILIH).
   */
  function getMobilPilih(rec) {
    if (!rec) return [];
    if (Array.isArray(rec.porsi_mobil)) return rec.porsi_mobil;
    if (rec.mobil_pilih) {
      if (Array.isArray(rec.mobil_pilih)) return rec.mobil_pilih;
      return String(rec.mobil_pilih).split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    }
    const parsed = parseMobilCatatan(rec.catatan);
    if (parsed && parsed.pilih) return parsed.pilih;
    return [];
  }

  // --------------------------------------------------------------------------
  // HELPER NORMALISASI RECORD LAPORAN
  // --------------------------------------------------------------------------

  /**
   * Normalisasi satu record laporan_harian menjadi bentuk standar.
   * Field yang diharapkan dari sheet: tanggal, cabang_id, user_id/nama,
   * motor, unit_mobil, porsi_mobil, mobil_mode, catatan, mutasi_porsi,
   * tips, bonus, kasbon, wifi, hadir.
   */
  function normalizeLaporan(rec) {
    if (!rec) return null;
    const tanggal = normTanggal(rec.tanggal || rec.tgl || rec.date);
    const cabangId = rec.cabang_id || rec.cabangId || rec.cabang || '';
    const userId = rec.user_id || rec.userId || rec.user || '';
    const nama = rec.nama || rec.user_nama || rec.nama_user || '';
    const motor = parseInt(rec.motor, 10) || 0;
    const unitMobil = getUnitMobil(rec);
    const mobilMode = getMobilMode(rec);
    const mobilPilih = getMobilPilih(rec);
    const hadir = (rec.hadir === true || rec.hadir === 'TRUE' || rec.hadir === 'true' || rec.hadir === 1 || rec.hadir === '1');
    return {
      raw: rec,
      tanggal: tanggal,
      cabang_id: String(cabangId),
      user_id: String(userId),
      nama: nama,
      motor: motor,
      unit_mobil: unitMobil,
      mobil_mode: mobilMode,
      mobil_pilih: mobilPilih,
      porsi_mobil: rec.porsi_mobil !== undefined ? rec.porsi_mobil : null,
      catatan: rec.catatan || '',
      mutasi_porsi: rec.mutasi_porsi || null,
      tips: parseInt(rec.tips, 10) || 0,
      bonus: parseInt(rec.bonus, 10) || 0,
      kasbon: parseInt(rec.kasbon, 10) || 0,
      wifi: rec.wifi !== undefined ? (parseInt(rec.wifi, 10) || 0) : TARIF.WIFI,
      hadir: hadir,
      freelance: (rec.freelance === true || rec.freelance === 'TRUE' || rec.freelance === 'true' || rec.freelance === 1 || rec.freelance === '1'),
      is_mutasi: !!rec.is_mutasi || !!rec.mutasi_porsi
    };
  }

  /** Normalisasi array laporan. */
  function normalizeLaporanList(list) {
    if (!Array.isArray(list)) return [];
    return list.map(normalizeLaporan).filter(Boolean);
  }

  // --------------------------------------------------------------------------
  // HELPER CACHE CABANG & USERS
  // --------------------------------------------------------------------------

  /** Ambil daftar cabang dari cache Core; fallback ke AppState. */
  function getCabangList() {
    if (global.Core && typeof global.Core.getCabang === 'function') {
      const c = global.Core.getCabang();
      if (Array.isArray(c)) return c;
    }
    if (global.AppState && Array.isArray(global.AppState.cabang)) {
      return global.AppState.cabang;
    }
    return [];
  }

  /** Ambil daftar users dari cache Core; fallback ke AppState. */
  function getUsersList() {
    if (global.Core && typeof global.Core.getUsers === 'function') {
      const u = global.Core.getUsers();
      if (Array.isArray(u)) return u;
    }
    if (global.AppState && Array.isArray(global.AppState.users)) {
      return global.AppState.users;
    }
    return [];
  }

  /** Cari objek cabang berdasarkan id. */
  function cariCabang(cabangId) {
    const list = getCabangList();
    const id = String(cabangId || '');
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const cid = String(c.id || c.cabang_id || c.kode || '');
      if (cid === id) return c;
    }
    return null;
  }

  /** Nama cabang dari id (fallback id bila tidak ditemukan). */
  function namaCabang(cabangId) {
    const c = cariCabang(cabangId);
    if (!c) return cabangId ? String(cabangId) : '-';
    return c.nama || c.nama_cabang || c.cabang || String(cabangId);
  }

  /** Target harian cabang (default 0 bila tidak ada). */
  function targetHarianCabang(cabangId) {
    const c = cariCabang(cabangId);
    if (!c) return 0;
    const t = c.target_harian !== undefined ? c.target_harian : c.target;
    return parseInt(t, 10) || 0;
  }

  // --------------------------------------------------------------------------
  // HELPER PERHITUNGAN GAJI
  // --------------------------------------------------------------------------

  /**
   * Hitung porsi mobil untuk seorang user pada satu record.
   * Mengembalikan jumlah unit porsi (bisa pecahan) yang menjadi hak user.
   */
  function hitungPorsiMobilUser(rec, userId, namaUser) {
    const unit = rec.unit_mobil || 0;
    if (unit <= 0) return 0;
    const mode = rec.mobil_mode;
    const pilih = rec.mobil_pilih || [];

    // Jika porsi_mobil sudah tersimpan eksplisit sebagai angka
    if (typeof rec.porsi_mobil === 'number' && !isNaN(rec.porsi_mobil)) {
      return rec.porsi_mobil;
    }

    // Mode BAGI RATA: dibagi ke semua karyawan cabang yang hadir (atau semua user cabang)
    if (mode === 'BAGI_RATA') {
      // Cari user cabang yang berhak
      const users = getUsersList().filter(function (u) {
        const uc = String(u.cabang_id || u.cabang || '');
        return uc === rec.cabang_id;
      });
      const hadirUsers = users.filter(function (u) {
        // Asumsi: yang hadir adalah yang punya record hari itu; fallback semua
        return true;
      });
      const jumlah = hadirUsers.length || 1;
      return unit / jumlah;
    }

    // Mode PILIH: hanya user yang dipilih
    if (mode === 'PILIH') {
      const cocokId = pilih.some(function (p) { return String(p) === String(userId); });
      const cocokNama = pilih.some(function (p) { return String(p).toLowerCase() === String(namaUser || '').toLowerCase(); });
      if (cocokId || cocokNama) return unit;
      return 0;
    }

    // Default: jika tidak ada mode, anggap user pemilik record mendapat semua
    if (String(rec.user_id) === String(userId)) return unit;
    return 0;
  }

  /**
   * Hitung gaji bersih satu record untuk user tertentu.
   * Rumus: motor×3000 + tips + porsi mobil (nilai rupiah) + bonus - kasbon - wifi
   * Porsi mobil dinilai dengan tarif OWNER_MOBIL? Tidak — porsi mobil adalah
   * bagian gaji karyawan; kita pakai tarif GAJI_MOTOR? Ketentuan menyebut
   * "porsi mobil (jika dapat)" tanpa tarif eksplisit. Kita gunakan tarif
   * GAJI_MOTOR per unit porsi agar konsisten dengan motor, kecuali ada field
   * porsi_mobil_nilai.
   */
  function hitungGajiRecord(rec, userId, namaUser) {
    const motor = rec.motor || 0;
    const gajiMotor = motor * TARIF.GAJI_MOTOR;
    const tips = rec.tips || 0;
    const bonus = rec.bonus || 0;
    const kasbon = rec.kasbon || 0;
    const wifi = rec.wifi !== undefined ? rec.wifi : TARIF.WIFI;

    let porsiMobilRupiah = 0;
    if (rec.porsi_mobil_nilai !== undefined && rec.porsi_mobil_nilai !== null) {
      porsiMobilRupiah = Number(rec.porsi_mobil_nilai) || 0;
    } else {
      const porsiUnit = hitungPorsiMobilUser(rec, userId, namaUser);
      porsiMobilRupiah = porsiUnit * TARIF.GAJI_MOTOR;
    }

    const gaji = gajiMotor + tips + porsiMobilRupiah + bonus - kasbon - wifi;
    return {
      gajiMotor: gajiMotor,
      tips: tips,
      porsiMobil: porsiMobilRupiah,
      bonus: bonus,
      kasbon: kasbon,
      wifi: wifi,
      total: gaji
    };
  }

  // --------------------------------------------------------------------------
  // HELPER AGREGASI
  // --------------------------------------------------------------------------

  /** Filter laporan berdasarkan tanggal ISO. */
  function filterTanggal(list, iso) {
    const target = normTanggal(iso);
    return list.filter(function (r) { return r.tanggal === target; });
  }

  /** Filter laporan berdasarkan bulan YYYY-MM. */
  function filterBulan(list, yyyyMM) {
    const target = String(yyyyMM || '').slice(0, 7);
    return list.filter(function (r) { return bulanDariISO(r.tanggal) === target; });
  }

  /** Filter laporan berdasarkan cabang. */
  function filterCabang(list, cabangId) {
    const id = String(cabangId || '');
    return list.filter(function (r) { return String(r.cabang_id) === id; });
  }

  /** Filter laporan berdasarkan user. */
  function filterUser(list, userId) {
    const id = String(userId || '');
    return list.filter(function (r) { return String(r.user_id) === id; });
  }

  /** Total motor dari list laporan. */
  function totalMotor(list) {
    return list.reduce(function (a, r) { return a + (r.motor || 0); }, 0);
  }

  /** Total unit mobil dari list laporan. */
  function totalMobil(list) {
    return list.reduce(function (a, r) { return a + (r.unit_mobil || 0); }, 0);
  }

  /** Total pengeluaran dari list pengeluaran (field jumlah/nominal). */
  function totalPengeluaran(list) {
    if (!Array.isArray(list)) return 0;
    return list.reduce(function (a, p) {
      const n = Number(p.jumlah !== undefined ? p.jumlah : (p.nominal !== undefined ? p.nominal : p.total)) || 0;
      return a + n;
    }, 0);
  }

  /** Filter pengeluaran berdasarkan tanggal ISO. */
  function filterPengeluaranTanggal(list, iso) {
    const target = normTanggal(iso);
    return (list || []).filter(function (p) {
      return normTanggal(p.tanggal || p.tgl || p.date) === target;
    });
  }

  /** Filter pengeluaran berdasarkan bulan YYYY-MM. */
  function filterPengeluaranBulan(list, yyyyMM) {
    const target = String(yyyyMM || '').slice(0, 7);
    return (list || []).filter(function (p) {
      const t = normTanggal(p.tanggal || p.tgl || p.date);
      return bulanDariISO(t) === target;
    });
  }

  // --------------------------------------------------------------------------
  // RINGKASAN PER ROLE
  // --------------------------------------------------------------------------

  /**
   * Ringkasan hari ini untuk KARYAWAN.
   * - motor dicuci sendiri, gaji bersih hari ini, unit mobil (jika ada), hadir.
   */
  function ringkasanKaryawanHariIni(laporanHariIni, user) {
    const userId = String(user.id || user.user_id || '');
    const nama = user.nama || user.nama_user || '';
    const milikSaya = filterUser(laporanHariIni, userId);
    const rec = milikSaya[0] || null;
    const motor = rec ? rec.motor : 0;
    const mobil = rec ? rec.unit_mobil : 0;
    const hadir = rec ? rec.hadir : false;
    const gaji = rec ? hitungGajiRecord(rec, userId, nama) : {
      gajiMotor: 0, tips: 0, porsiMobil: 0, bonus: 0, kasbon: 0, wifi: 0, total: 0
    };
    return {
      motor: motor,
      mobil: mobil,
      hadir: hadir,
      gaji: gaji
    };
  }

  /**
   * Ringkasan hari ini untuk KEPALA TOKO.
   * - total motor cabang hari ini, target harian, progress, status tembus,
   *   total unit mobil cabang, total gaji bersih KT hari ini.
   */
  function ringkasanKepalaTokoHariIni(laporanHariIni, user) {
    const cabangId = String(user.cabang_id || user.cabang || '');
    const listCabang = filterCabang(laporanHariIni, cabangId);
    const motor = totalMotor(listCabang);
    const mobil = totalMobil(listCabang);
    const target = targetHarianCabang(cabangId);
    const progress = target > 0 ? Math.min(100, Math.round((motor / target) * 100)) : 0;
    const tembus = target > 0 && motor >= target;
    const kurang = target > 0 && motor < target ? (target - motor) : 0;

    // Total gaji bersih KT hari ini: hitung untuk user KT (role kepala toko)
    const userId = String(user.id || user.user_id || '');
    const nama = user.nama || user.nama_user || '';
    let totalGajiKT = 0;
    listCabang.forEach(function (r) {
      const g = hitungGajiRecord(r, userId, nama);
      totalGajiKT += g.total;
    });

    return {
      motor: motor,
      mobil: mobil,
      target: target,
      progress: progress,
      tembus: tembus,
      kurang: kurang,
      totalGajiKT: totalGajiKT
    };
  }

  /**
   * Ringkasan hari ini untuk ADMIN/OWNER.
   * - total motor semua cabang, total unit mobil, pendapatan owner kotor,
   *   total pengeluaran hari ini, pendapatan owner bersih.
   */
  function ringkasanAdminOwnerHariIni(laporanHariIni, pengeluaranHariIni) {
    const motor = totalMotor(laporanHariIni);
    const mobil = totalMobil(laporanHariIni);
    const ownerKotor = motor * TARIF.OWNER_MOTOR + mobil * TARIF.OWNER_MOBIL;
    const pengeluaran = totalPengeluaran(pengeluaranHariIni);
    const ownerBersih = ownerKotor - pengeluaran;
    return {
      motor: motor,
      mobil: mobil,
      ownerKotor: ownerKotor,
      pengeluaran: pengeluaran,
      ownerBersih: ownerBersih
    };
  }

  /**
   * Ringkasan bulan ini untuk KARYAWAN.
   */
  function ringkasanKaryawanBulanIni(laporanBulanIni, user) {
    const userId = String(user.id || user.user_id || '');
    const nama = user.nama || user.nama_user || '';
    const milikSaya = filterUser(laporanBulanIni, userId);
    let motor = 0;
    let mobil = 0;
    let totalGaji = 0;
    milikSaya.forEach(function (rec) {
      motor += rec.motor || 0;
      mobil += rec.unit_mobil || 0;
      totalGaji += hitungGajiRecord(rec, userId, nama).total;
    });
    return { motor: motor, mobil: mobil, totalGaji: totalGaji };
  }

  /**
   * Ringkasan bulan ini untuk KEPALA TOKO.
   */
  function ringkasanKepalaTokoBulanIni(laporanBulanIni, user) {
    const cabangId = String(user.cabang_id || user.cabang || '');
    const listCabang = filterCabang(laporanBulanIni, cabangId);
    const motor = totalMotor(listCabang);
    const mobil = totalMobil(listCabang);

    // Hari tembus target: hitung per tanggal unik
    const perTanggal = {};
    listCabang.forEach(function (r) {
      if (!r.tanggal) return;
      if (!perTanggal[r.tanggal]) perTanggal[r.tanggal] = 0;
      perTanggal[r.tanggal] += r.motor || 0;
    });
    const target = targetHarianCabang(cabangId);
    let hariTembus = 0;
    Object.keys(perTanggal).forEach(function (tgl) {
      if (target > 0 && perTanggal[tgl] >= target) hariTembus++;
    });

    // Total gaji bersih KT bulan ini
    const userId = String(user.id || user.user_id || '');
    const nama = user.nama || user.nama_user || '';
    let totalGajiKT = 0;
    listCabang.forEach(function (r) {
      totalGajiKT += hitungGajiRecord(r, userId, nama).total;
    });

    return {
      motor: motor,
      mobil: mobil,
      hariTembus: hariTembus,
      totalGajiKT: totalGajiKT
    };
  }

  /**
   * Ringkasan bulan ini untuk ADMIN/OWNER.
   */
  function ringkasanAdminOwnerBulanIni(laporanBulanIni, pengeluaranBulanIni) {
    const motor = totalMotor(laporanBulanIni);
    const mobil = totalMobil(laporanBulanIni);
    const omzetKotor = motor * TARIF.OMZET_MOTOR + mobil * TARIF.OMZET_MOBIL;
    const ownerKotor = motor * TARIF.OWNER_MOTOR + mobil * TARIF.OWNER_MOBIL;
    const pengeluaran = totalPengeluaran(pengeluaranBulanIni);
    const ownerBersih = ownerKotor - pengeluaran;
    return {
      motor: motor,
      mobil: mobil,
      omzetKotor: omzetKotor,
      ownerKotor: ownerKotor,
      pengeluaran: pengeluaran,
      ownerBersih: ownerBersih
    };
  }

  // --------------------------------------------------------------------------
  // CABANG TERBAIK
  // --------------------------------------------------------------------------

  /**
   * Hitung total motor per cabang untuk list laporan tertentu.
   * Termasuk mutasi asal/tujuan sesuai cabang_id, termasuk freelance.
   * Mengembalikan array { cabang_id, nama, motor, target } terurut desc.
   */
  function hitungMotorPerCabang(listLaporan) {
    const cabangList = getCabangList();
    const map = {};
    cabangList.forEach(function (c) {
      const id = String(c.id || c.cabang_id || c.kode || '');
      map[id] = {
        cabang_id: id,
        nama: c.nama || c.nama_cabang || c.cabang || id,
        motor: 0,
        target: parseInt(c.target_harian !== undefined ? c.target_harian : c.target, 10) || 0
      };
    });
    // Pastikan cabang dari laporan yang tidak ada di cache tetap terhitung
    listLaporan.forEach(function (r) {
      const id = String(r.cabang_id || '');
      if (!id) return;
      if (!map[id]) {
        map[id] = {
          cabang_id: id,
          nama: namaCabang(id),
          motor: 0,
          target: targetHarianCabang(id)
        };
      }
      map[id].motor += r.motor || 0;
    });
    const arr = Object.keys(map).map(function (k) { return map[k]; });
    arr.sort(function (a, b) { return b.motor - a.motor; });
    return arr;
  }

  /**
   * Cabang terbaik HARI INI — tampilkan SEMUA cabang.
   * Badge emas "TEMBUS TARGET" bila motor >= target.
   */
  function cabangTerbaikHariIni(laporanHariIni) {
    const arr = hitungMotorPerCabang(laporanHariIni);
    const adaInput = laporanHariIni.length > 0;
    return { daftar: arr, adaInput: adaInput };
  }

  /**
   * Cabang terbaik BULAN INI — hanya 3 teratas.
   */
  function cabangTerbaikBulanIni(laporanBulanIni) {
    const arr = hitungMotorPerCabang(laporanBulanIni);
    const top3 = arr.slice(0, 3);
    return { daftar: top3, adaInput: laporanBulanIni.length > 0 };
  }

  // --------------------------------------------------------------------------
  // RENDER HTML
  // --------------------------------------------------------------------------

  /** Render header "Halo, [nama]" + jabatan + cabang. */
  function renderHeader(user) {
    const nama = user.nama || user.nama_user || 'Pengguna';
    const jabatan = user.jabatan || user.role || '';
    const cabangId = user.cabang_id || user.cabang || '';
    const cabangTeks = cabangId ? namaCabang(cabangId) : '';
    return (
      '<div class="dash-header" style="padding:16px 0 8px;">' +
      '<h2 style="margin:0;font-size:20px;">Halo, ' + esc(nama) + '</h2>' +
      '<div style="color:#666;font-size:13px;margin-top:4px;">' +
      esc(jabatan) + (cabangTeks ? ' • ' + esc(cabangTeks) : '') +
      '</div>' +
      '</div>'
    );
  }

  /** Render kartu statistik sederhana. */
  function renderKartu(label, nilai, warna, catatan) {
    const w = warna || '#333';
    return (
      '<div class="dash-kartu" style="border:1px solid #e0e0e0;border-radius:8px;padding:12px;background:#fff;">' +
      '<div style="font-size:12px;color:#888;">' + esc(label) + '</div>' +
      '<div style="font-size:18px;font-weight:700;color:' + w + ';margin-top:4px;">' + esc(nilai) + '</div>' +
      (catatan ? '<div style="font-size:11px;color:#999;margin-top:2px;">' + esc(catatan) + '</div>' : '') +
      '</div>'
    );
  }

  /** Render progress bar target harian. */
  function renderProgressBar(progress, tembus) {
    const p = Math.max(0, Math.min(100, progress || 0));
    const color = tembus ? '#f1c40f' : '#3498db';
    return (
      '<div style="margin-top:8px;">' +
      '<div style="background:#eee;border-radius:6px;height:14px;overflow:hidden;">' +
      '<div style="width:' + p + '%;background:' + color + ';height:100%;transition:width .3s;"></div>' +
      '</div>' +
      '<div style="font-size:11px;color:#666;margin-top:4px;text-align:right;">' + p + '%</div>' +
      '</div>'
    );
  }

  /** Render badge emas TEMBUS TARGET. */
  function renderBadgeTembus() {
    return (
      '<span class="badge-tembus" style="display:inline-block;background:linear-gradient(135deg,#f1c40f,#e67e22);' +
      'color:#fff;font-weight:700;font-size:11px;padding:3px 8px;border-radius:12px;margin-left:6px;">' +
      '🏆 TEMBUS TARGET</span>'
    );
  }

  /** Render ringkasan hari ini sesuai role. */
  function renderHariIni(user, data) {
    const role = String(user.role || '').toLowerCase();
    const tanggal = data.hariIniISO;
    let isi = '';

    if (role === 'karyawan') {
      const r = data.karyawanHariIni;
      const statusHadir = r.hadir
        ? '<span style="color:#27ae60;font-weight:600;">Hadir</span>'
        : '<span style="color:#c0392b;font-weight:600;">Tidak Hadir</span>';
      isi =
        '<div class="dash-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;">' +
        renderKartu('Motor Dicuci', formatAngka(r.motor), '#2c3e50') +
        renderKartu('Gaji Bersih Hari Ini', formatRupiah(r.gaji.total), r.gaji.total < 0 ? '#c0392b' : '#27ae60') +
        renderKartu('Unit Mobil', formatAngka(r.mobil), '#2980b9') +
        renderKartu('Kehadiran', r.hadir ? 'Hadir' : 'Tidak Hadir', r.hadir ? '#27ae60' : '#c0392b') +
        '</div>';
    } else if (role === 'kepala toko' || role === 'kepalatoko' || role === 'kt') {
      const r = data.kepalaTokoHariIni;
      const status = r.tembus
        ? renderBadgeTembus()
        : (r.target > 0 ? '<span style="color:#e67e22;font-size:12px;margin-left:6px;">' + r.kurang + ' motor lagi</span>' : '');
      isi =
        '<div class="dash-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;">' +
        renderKartu('Motor Cabang Hari Ini', formatAngka(r.motor) + status, '#2c3e50') +
        renderKartu('Target Harian', formatAngka(r.target), '#7f8c8d') +
        renderKartu('Unit Mobil Cabang', formatAngka(r.mobil), '#2980b9') +
        renderKartu('Gaji Bersih KT Hari Ini', formatRupiah(r.totalGajiKT), '#27ae60') +
        '</div>' +
        renderProgressBar(r.progress, r.tembus);
    } else {
      // Admin / Owner
      const r = data.adminOwnerHariIni;
      const bersihWarna = r.ownerBersih < 0 ? '#c0392b' : '#27ae60';
      isi =
        '<div class="dash-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;">' +
        renderKartu('Motor Semua Cabang', formatAngka(r.motor), '#2c3e50') +
        renderKartu('Unit Mobil Semua Cabang', formatAngka(r.mobil), '#2980b9') +
        renderKartu('Pendapatan Owner Kotor', formatRupiah(r.ownerKotor), '#2c3e50') +
        renderKartu('Pengeluaran Hari Ini', formatRupiah(r.pengeluaran), '#e67e22') +
        renderKartu('Pendapatan Owner Bersih', formatRupiah(r.ownerBersih), bersihWarna) +
        '</div>';
    }

    return (
      '<section class="dash-section" style="margin-top:16px;">' +
      '<h3 style="margin:0 0 4px;font-size:15px;color:#2c3e50;">Hari Ini (' + esc(labelTanggal(tanggal)) + ')</h3>' +
      isi +
      '</section>'
    );
  }

  /** Render ringkasan bulan ini sesuai role. */
  function renderBulanIni(user, data) {
    const role = String(user.role || '').toLowerCase();
    const bulan = data.bulanIni;
    let isi = '';

    if (role === 'karyawan') {
      const r = data.karyawanBulanIni;
      isi =
        '<div class="dash-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;">' +
        renderKartu('Motor Bulan Ini', formatAngka(r.motor), '#2c3e50') +
        renderKartu('Unit Mobil Bulan Ini', formatAngka(r.mobil), '#2980b9') +
        renderKartu('Total Gaji Bulan Ini', formatRupiah(r.totalGaji), r.totalGaji < 0 ? '#c0392b' : '#27ae60') +
        '</div>';
    } else if (role === 'kepala toko' || role === 'kepalatoko' || role === 'kt') {
      const r = data.kepalaTokoBulanIni;
      isi =
        '<div class="dash-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;">' +
        renderKartu('Motor Cabang Bulan Ini', formatAngka(r.motor), '#2c3e50') +
        renderKartu('Hari Tembus Target', formatAngka(r.hariTembus), '#f1c40f') +
        renderKartu('Unit Mobil Bulan Ini', formatAngka(r.mobil), '#2980b9') +
        renderKartu('Total Gaji Bersih KT Bulan Ini', formatRupiah(r.totalGajiKT), '#27ae60') +
        '</div>';
    } else {
      // Admin / Owner
      const r = data.adminOwnerBulanIni;
      const bersihWarna = r.ownerBersih < 0 ? '#c0392b' : '#27ae60';
      isi =
        '<div class="dash-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;">' +
        renderKartu('Motor Semua Cabang', formatAngka(r.motor), '#2c3e50') +
        renderKartu('Unit Mobil', formatAngka(r.mobil), '#2980b9') +
        renderKartu('Omzet Kotor', formatRupiah(r.omzetKotor), '#2c3e50') +
        renderKartu('Pendapatan Owner Kotor', formatRupiah(r.ownerKotor), '#2c3e50') +
        renderKartu('Pengeluaran Bulan Ini', formatRupiah(r.pengeluaran), '#e67e22') +
        renderKartu('Pendapatan Owner Bersih', formatRupiah(r.ownerBersih), bersihWarna) +
        '</div>';
    }

    return (
      '<section class="dash-section" style="margin-top:16px;">' +
      '<h3 style="margin:0 0 4px;font-size:15px;color:#2c3e50;">Bulan Ini (' + esc(labelBulan(bulan)) + ')</h3>' +
      isi +
      '</section>'
    );
  }

  /** Render daftar cabang terbaik hari ini (semua cabang). */
  function renderCabangTerbaikHariIni(data) {
    const info = data.cabangHariIni;
    let isi = '';
    if (!info.adaInput) {
      isi = '<div style="color:#888;font-size:13px;padding:8px 0;">Belum ada input hari ini.</div>';
    } else {
      isi = '<div style="margin-top:8px;">';
      info.daftar.forEach(function (c, idx) {
        const peringkat = idx + 1;
        const tembus = c.target > 0 && c.motor >= c.target;
        const badge = tembus ? renderBadgeTembus() : '';
        isi +=
          '<div class="dash-cabang-row" style="display:flex;align-items:center;justify-content:space-between;' +
          'padding:8px 0;border-bottom:1px solid #f0f0f0;font-size:13px;">' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
          '<span style="font-weight:700;color:#2c3e50;min-width:24px;">#' + peringkat + '</span>' +
          '<span>' + esc(c.nama) + '</span>' +
          badge +
          '</div>' +
          '<div style="text-align:right;color:#555;">' +
          '<span style="font-weight:600;">' + formatAngka(c.motor) + ' motor</span>' +
          '<span style="color:#999;font-size:11px;"> / target ' + formatAngka(c.target) + '</span>' +
          '</div>' +
          '</div>';
      });
      isi += '</div>';
    }
    return (
      '<section class="dash-section" style="margin-top:16px;">' +
      '<h3 style="margin:0 0 4px;font-size:15px;color:#2c3e50;">Cabang Terbaik Hari Ini</h3>' +
      isi +
      '</section>'
    );
  }

  /** Render cabang terbaik bulan ini (3 teratas). */
  function renderCabangTerbaikBulanIni(data) {
    const info = data.cabangBulanIni;
    let isi = '';
    if (!info.adaInput) {
      isi = '<div style="color:#888;font-size:13px;padding:8px 0;">Belum ada input bulan ini.</div>';
    } else {
      isi = '<div style="margin-top:8px;">';
      info.daftar.forEach(function (c, idx) {
        const peringkat = idx + 1;
        const badge = '<span style="display:inline-block;background:linear-gradient(135deg,#f1c40f,#e67e22);' +
          'color:#fff;font-weight:700;font-size:11px;padding:2px 7px;border-radius:10px;margin-left:6px;">' +
          '🏆 #' + peringkat + '</span>';
        isi +=
          '<div class="dash-cabang-row" style="display:flex;align-items:center;justify-content:space-between;' +
          'padding:8px 0;border-bottom:1px solid #f0f0f0;font-size:13px;">' +
          '<div>' +
          '<span style="font-weight:700;color:#2c3e50;min-width:24px;">#' + peringkat + '</span> ' +
          '<span>' + esc(c.nama) + '</span>' +
          badge +
          '</div>' +
          '<div style="text-align:right;color:#555;">' +
          '<span style="font-weight:600;">' + formatAngka(c.motor) + ' motor</span>' +
          '<div style="font-size:11px;color:#999;">Total motor tertinggi bulan ini</div>' +
          '</div>' +
          '</div>';
      });
      isi += '</div>';
    }
    return (
      '<section class="dash-section" style="margin-top:16px;">' +
      '<h3 style="margin:0 0 4px;font-size:15px;color:#2c3e50;">Cabang Terbaik Bulan Ini</h3>' +
      isi +
      '</section>'
    );
  }

  /**
   * Render seluruh konten dashboard berdasarkan data yang sudah dihitung.
   */
  function renderDashboard(container, data) {
    if (!container) return;
    if (!data || !data.user) {
      showError(container, 'Data dashboard tidak tersedia.');
      return;
    }
    const user = data.user;
    const html =
      '<div class="dashboard-wrapper" style="padding:4px 0;">' +
      renderHeader(user) +
      renderHariIni(user, data) +
      renderBulanIni(user, data) +
      renderCabangTerbaikHariIni(data) +
      renderCabangTerbaikBulanIni(data) +
      '</div>';
    container.innerHTML = html;
  }

  // --------------------------------------------------------------------------
  // PENGAMBILAN DATA & ORKESTRASI
  // --------------------------------------------------------------------------

  /**
   * Ambil data mentah dari server melalui Core.apiRead.
   * Mengembalikan Promise<{ laporan, cabang, users, pengeluaran }>.
   */
  function fetchSemuaData() {
    const apiRead = global.Core && global.Core.apiRead;
    if (typeof apiRead !== 'function') {
      return Promise.reject(new Error('Core.apiRead tidak tersedia.'));
    }
    const pLaporan = apiRead('laporan_harian');
    const pCabang = apiRead('cabang');
    const pUsers = apiRead('users');
    const pPengeluaran = apiRead('pengeluaran');

    return Promise.all([pLaporan, pCabang, pUsers, pPengeluaran])
      .then(function (hasil) {
        return {
          laporan: Array.isArray(hasil[0]) ? hasil[0] : (hasil[0] && hasil[0].data ? hasil[0].data : []),
          cabang: Array.isArray(hasil[1]) ? hasil[1] : (hasil[1] && hasil[1].data ? hasil[1].data : []),
          users: Array.isArray(hasil[2]) ? hasil[2] : (hasil[2] && hasil[2].data ? hasil[2].data : []),
          pengeluaran: Array.isArray(hasil[3]) ? hasil[3] : (hasil[3] && hasil[3].data ? hasil[3].data : [])
        };
      });
  }

  /**
   * Bangun objek data dashboard lengkap dari data mentah + user.
   */
  function buildDashboardData(raw, user) {
    const laporan = normalizeLaporanList(raw.laporan);
    const pengeluaran = raw.pengeluaran || [];
    const hariIniISO = hariIniISO();
    const bulanIni = bulanDariISO(hariIniISO);

    // Filter laporan hari ini & bulan ini
    const laporanHariIni = filterTanggal(laporan, hariIniISO);
    const laporanBulanIni = filterBulan(laporan, bulanIni);
    const pengeluaranHariIni = filterPengeluaranTanggal(pengeluaran, hariIniISO);
    const pengeluaranBulanIni = filterPengeluaranBulan(pengeluaran, bulanIni);

    const role = String(user.role || '').toLowerCase();
    const data = {
      user: user,
      hariIniISO: hariIniISO,
      bulanIni: bulanIni,
      rawLaporan: laporan,
      rawPengeluaran: pengeluaran
    };

    // Ringkasan hari ini
    if (role === 'karyawan') {
      data.karyawanHariIni = ringkasanKaryawanHariIni(laporanHariIni, user);
    } else if (role === 'kepala toko' || role === 'kepalatoko' || role === 'kt') {
      data.kepalaTokoHariIni = ringkasanKepalaTokoHariIni(laporanHariIni, user);
    } else {
      data.adminOwnerHariIni = ringkasanAdminOwnerHariIni(laporanHariIni, pengeluaranHariIni);
    }

    // Ringkasan bulan ini
    if (role === 'karyawan') {
      data.karyawanBulanIni = ringkasanKaryawanBulanIni(laporanBulanIni, user);
    } else if (role === 'kepala toko' || role === 'kepalatoko' || role === 'kt') {
      data.kepalaTokoBulanIni = ringkasanKepalaTokoBulanIni(laporanBulanIni, user);
    } else {
      data.adminOwnerBulanIni = ringkasanAdminOwnerBulanIni(laporanBulanIni, pengeluaranBulanIni);
    }

    // Cabang terbaik (semua role, read-only)
    data.cabangHariIni = cabangTerbaikHariIni(laporanHariIni);
    data.cabangBulanIni = cabangTerbaikBulanIni(laporanBulanIni);

    return data;
  }

  /**
   * initDashboard(user): dipanggil setelah login & saat pindah ke tab Dashboard.
   * Mengambil data, menghitung ringkasan, lalu render ke #tab-dashboard.
   */
  function initDashboard(user) {
    const container = getContainer();
    if (!container) {
      console.warn('[Dashboard] Container #tab-dashboard tidak ditemukan.');
      return Promise.resolve();
    }

    // Tentukan user dari argumen atau Auth
    const u = user || (global.Auth && typeof global.Auth.getUser === 'function' ? global.Auth.getUser() : null);
    if (!u) {
      showError(container, 'Sesi pengguna tidak ditemukan. Silakan login ulang.');
      return Promise.resolve();
    }
    state.lastUser = u;

    // Cegah fetch ganda
    if (state.loading) return Promise.resolve();
    state.loading = true;
    showLoading(container, 'Memuat data dashboard...');

    return fetchSemuaData()
      .then(function (raw) {
        // Simpan cache cabang/users ke AppState & Core (bila perlu)
        if (global.AppState) {
          if (Array.isArray(raw.cabang)) global.AppState.cabang = raw.cabang;
          if (Array.isArray(raw.users)) global.AppState.users = raw.users;
        }
        const data = buildDashboardData(raw, u);
        global.AppState.dashboardData = data;
        renderDashboard(container, data);
        state.loading = false;
        return data;
      })
      .catch(function (err) {
        state.loading = false;
        console.error('[Dashboard] Gagal memuat data:', err);
        showError(container, 'Gagal memuat data dashboard: ' + (err && err.message ? err.message : 'kesalahan tidak diketahui'));
      });
  }

  /**
   * refreshDashboard(): reload data saat dibutuhkan.
   * Memaksa fetch ulang lalu render ulang.
   */
  function refreshDashboard() {
    const container = getContainer();
    if (!container) return Promise.resolve();
    const u = state.lastUser ||
      (global.Auth && typeof global.Auth.getUser === 'function' ? global.Auth.getUser() : null);
    if (!u) {
      showError(container, 'Sesi pengguna tidak ditemukan.');
      return Promise.resolve();
    }
    state.loading = false;
    return initDashboard(u);
  }

  // --------------------------------------------------------------------------
  // EKSPOR GLOBAL
  // --------------------------------------------------------------------------
  const Dashboard = {
    initDashboard: initDashboard,
    renderDashboard: renderDashboard,
    refreshDashboard: refreshDashboard
  };

  global.Dashboard = Dashboard;
  global.initDashboard = initDashboard;
  global.renderDashboard = renderDashboard;
  global.refreshDashboard = refreshDashboard;

  // Ekspor helper internal untuk keperluan pengujian / tab lain bila perlu
  global.Dashboard._internal = {
    parseMobilCatatan: parseMobilCatatan,
    getUnitMobil: getUnitMobil,
    hitungGajiRecord: hitungGajiRecord,
    normalizeLaporan: normalizeLaporan,
    hitungMotorPerCabang: hitungMotorPerCabang,
    normTanggal: normTanggal,
    hariIniISO: hariIniISO,
    labelTanggal: labelTanggal,
    labelBulan: labelBulan
  };

})(window);
