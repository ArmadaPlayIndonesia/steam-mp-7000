/* ============================================================
 * js/config.js — Konstanta Global
 * Steam MP 7000
 * ============================================================ */

window.APP_CONFIG = {

  // ---------- Endpoint Backend (Apps Script) ----------
  // URL /exec versi 2. Kalau deploy ulang dan URL berubah, cukup edit di sini.
  GAS_URL: "https://script.google.com/macros/s/AKfycbx4JK2yvYNwh9HzZ4bE8uG_zd8KR8tSxEXum-NyRfpvtHAVJZSo9vkFJTX3dj1D5i8/exec",

  // ---------- Smartlink (iklan wajib saat login) ----------
  SMARTLINK_URL: "https://asiafilm.org/4/889fe1eb0835f801ca6423b45df8336d",

  // ---------- WhatsApp Owner ----------
  WA_OWNER_NUMBER: "6281525742110",
  WA_OWNER_DISPLAY: "081525742110",

  // ---------- Idle timeout per role (menit) ----------
  IDLE_TIMEOUT_MENIT: {
    KEPALA_TOKO: 30,
    KARYAWAN: 15,
    ADMIN: 30,
    OWNER: 15
  },

  // ---------- Harga & Porsi ----------
  HARGA_MOTOR: 7000,
  HARGA_MOBIL: 20000,
  PORSI_OWNER_MOTOR: 4000,
  PORSI_KARYAWAN_MOTOR: 3000,
  PORSI_OWNER_MOBIL: 12000,
  PORSI_PEKERJA_MOBIL: 8000,
  BONUS_KT: 10000,
  BONUS_KARYAWAN: 5000,
  WIFI_HARIAN: 1000,
  KASBON_MAKS: 20000,

  // ---------- Nama sheet (konsisten) ----------
  SHEET_NAMES: {
    USERS: "users",
    CABANG: "cabang",
    LAPORAN: "laporan_harian",
    LOG: "log_aktivitas",
    MUTASI: "mutasi",
    PENGELUARAN: "pengeluaran"
  },

  // ---------- Kategori & satuan pengeluaran ----------
  KATEGORI_PENGELUARAN: [
    "Beras", "Kopi", "Kanebo", "Lap", "Sikat",
    "Sabun", "Galon", "Pembayaran Wifi", "Lainnya"
  ],
  SATUAN_PENGELUARAN: [
    "pcs", "kg", "liter", "botol", "pack", "lainnya"
  ],

  // ---------- Label role ----------
  ROLE_LABELS: {
    OWNER: "Owner",
    ADMIN: "Admin",
    KEPALA_TOKO: "Kepala Toko",
    KARYAWAN: "Karyawan",
    FREELANCE: "Freelance"
  }
};
