/**
 * js/config.js
 * Steam MP 7000 — Konstanta & Konfigurasi Global
 *
 * File ini HANYA berisi konstanta dan konfigurasi.
 * Tidak ada logika bisnis, tidak menyentuh DOM, tidak menjalankan fetch.
 *
 * Semua konstanta tersedia secara global (top-level) DAN melalui
 * window.APP_CONFIG agar file JS lain dapat memakainya dengan mudah.
 */

// ============================================================
// 1. GAS_URL — URL /exec Apps Script versi terbaru
//    Update konstanta ini bila URL deployment Apps Script berubah.
// ============================================================
const GAS_URL = 'https://script.google.com/macros/s/AKfycbx4JK2yvYNwh9HzZ4bE8uG_zd8KR8tSxEXum-NyRfpvtHAVJZSo9vkFJTX3dj1D5i8/exec';

// ============================================================
// 2. SMARTLINK_URL — smartlink Adsterra
// ============================================================
const SMARTLINK_URL = 'https://asiafilm.org/4/889fe1eb0835f801ca6423b45df8336d';

// ============================================================
// 3. WhatsApp Owner
//    WA_OWNER_NUMBER  : format internasional (untuk link wa.me)
//    WA_OWNER_DISPLAY : format tampilan/teks (0815...)
// ============================================================
const WA_OWNER_NUMBER = '6281525742110';
const WA_OWNER_DISPLAY = '081525742110';

// ============================================================
// 4. IDLE_TIMEOUT_MENIT — timeout idle (menit) per role
// ============================================================
const IDLE_TIMEOUT_MENIT = {
  KEPALA_TOKO: 30,
  KARYAWAN: 15,
  ADMIN: 30,
  OWNER: 15
};

// ============================================================
// 5. Konstanta harga, porsi, bonus, dan batas
// ============================================================
const HARGA_MOTOR = 7000;            // Harga jasa cuci motor
const HARGA_MOBIL = 20000;           // Harga jasa cuci mobil
const PORSI_OWNER_MOTOR = 4000;      // Porsi owner per motor
const PORSI_KARYAWAN_MOTOR = 3000;   // Porsi karyawan per motor
const PORSI_OWNER_MOBIL = 12000;     // Porsi owner per mobil
const PORSI_PEKERJA_MOBIL = 8000;    // Porsi pekerja per mobil
const BONUS_KT = 10000;              // Bonus Kepala Toko
const BONUS_KARYAWAN = 5000;         // Bonus Karyawan
const WIFI_HARIAN = 1000;            // Biaya wifi harian
const KASBON_MAKS = 20000;           // Batas maksimal kasbon

// ============================================================
// 6. TARGET_DEFAULT_CABANG — penanda default target cabang
//    (opsional; frontend dapat mengisi dari sheet cabang bila tersedia)
// ============================================================
const TARGET_DEFAULT_CABANG = null;

// ============================================================
// 7. SHEET_NAMES — nama sheet konsisten di Spreadsheet
// ============================================================
const SHEET_NAMES = {
  USERS: 'users',
  CABANG: 'cabang',
  LAPORAN: 'laporan_harian',
  LOG: 'log_aktivitas',
  MUTASI: 'mutasi',
  PENGELUARAN: 'pengeluaran'
};

// ============================================================
// 8. KATEGORI_PENGELUARAN — kategori pengeluaran harian
// ============================================================
const KATEGORI_PENGELUARAN = [
  'Beras',
  'Kopi',
  'Kanebo',
  'Lap',
  'Sikat',
  'Sabun',
  'Galon',
  'Pembayaran Wifi',
  'Lainnya'
];

// ============================================================
// 9. SATUAN_PENGELUARAN — satuan item pengeluaran
// ============================================================
const SATUAN_PENGELUARAN = [
  'pcs',
  'kg',
  'liter',
  'botol',
  'pack',
  'lainnya'
];

// ============================================================
// 10. ROLE_LABELS — label tampilan untuk tiap role
// ============================================================
const ROLE_LABELS = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  KEPALA_TOKO: 'Kepala Toko',
  KARYAWAN: 'Karyawan'
};

// ============================================================
// Ekspos ke window.APP_CONFIG agar mudah diakses file JS lain
// ============================================================
window.APP_CONFIG = {
  GAS_URL,
  SMARTLINK_URL,
  WA_OWNER_NUMBER,
  WA_OWNER_DISPLAY,
  IDLE_TIMEOUT_MENIT,
  HARGA_MOTOR,
  HARGA_MOBIL,
  PORSI_OWNER_MOTOR,
  PORSI_KARYAWAN_MOTOR,
  PORSI_OWNER_MOBIL,
  PORSI_PEKERJA_MOBIL,
  BONUS_KT,
  BONUS_KARYAWAN,
  WIFI_HARIAN,
  KASBON_MAKS,
  TARGET_DEFAULT_CABANG,
  SHEET_NAMES,
  KATEGORI_PENGELUARAN,
  SATUAN_PENGELUARAN,
  ROLE_LABELS
};
