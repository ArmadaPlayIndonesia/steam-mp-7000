/* ============================================================
   js/log.js — Tab Log Aktivitas (Steam MP 7000)
   Hanya untuk OWNER & ADMIN. Read-only.
   ============================================================ */

/* ---------- State internal ---------- */
var _logState = {
  user: null,
  tanggal: null,      // ISO date string YYYY-MM-DD
  data: [],           // hasil fetch penuh untuk tanggal terpilih
  ditampilkan: 0,     // jumlah item yang sudah dirender
  perHalaman: 20
};

/* ============================================================
   A. FUNGSI UTAMA
   ============================================================ */

/**
 * initLog(user) — siapkan container #tab-log, filter default hari ini,
 * lalu load data log aktivitas.
 * @param {Object} user - objek user session (role, user_id, nama, dll)
 */
function initLog(user) {
  if (!user || !user.role) {
    console.warn('[Log] initLog dipanggil tanpa user valid');
    return;
  }
  var role = String(user.role).toUpperCase();
  if (role !== 'OWNER' && role !== 'ADMIN') {
    // Hak akses: KT & KARYAWAN tidak boleh melihat tab Log.
    var tabBtn = document.querySelector('[data-tab="log"]');
    if (tabBtn) tabBtn.style.display = 'none';
    var tabEl = document.getElementById('tab-log');
    if (tabEl) tabEl.innerHTML =
      '<div class="log-empty">Anda tidak memiliki akses ke Log Aktivitas.</div>';
    return;
  }

  _logState.user = user;
  _logState.tanggal = Core.tanggalLokalISO(new Date());
  _logState.data = [];
  _logState.ditampilkan = 0;

  _buildLogUI();
  loadLog({ tanggal: _logState.tanggal });
}

/**
 * loadLog(filter) — ambil log dari sheet log_aktivitas dengan filter tanggal,
 * urutkan terbaru di atas, lalu render.
 * @param {Object} filter - { tanggal: 'YYYY-MM-DD' }
 */
function loadLog(filter) {
  if (!_logState.user) return;
  var tgl = (filter && filter.tanggal) ? filter.tanggal : _logState.tanggal;
  _logState.tanggal = tgl;
  _logState.ditampilkan = 0;

  _setLogLoading(true);

  // Filter tanggal dikirim di request read (bukan filter di frontend).
  var payload = {
    sheet: 'log_aktivitas',
    filter: { tanggal: tgl }
  };

  Core.apiRead(payload)
    .then(function (res) {
      var rows = _extractRows(res);
      // Normalisasi & urutkan terbaru di atas berdasarkan timestamp.
      rows = rows.filter(function (r) {
        return r && (r.timestamp || r.tanggal || r.waktu);
      });
      rows.sort(function (a, b) {
        return _waktuKeMs(b) - _waktuKeMs(a);
      });
      _logState.data = rows;
      renderLog(rows);
      _setLogLoading(false);
    })
    .catch(function (err) {
      console.error('[Log] gagal load:', err);
      _setLogLoading(false);
      var listEl = document.getElementById('log-list');
      if (listEl) {
        listEl.innerHTML =
          '<div class="log-empty">Gagal memuat log: ' +
          _escapeHtml(err && err.message ? err.message : String(err)) +
          '</div>';
      }
      if (Core.showToast) Core.showToast('Gagal memuat log aktivitas', 'error');
    });
}

/**
 * renderLog(data) — tampilkan daftar log dengan badge warna sesuai status_warna,
 * batasi 20 item per halaman + tombol "Muat Lebih Banyak".
 * @param {Array} data - array baris log
 */
function renderLog(data) {
  var listEl = document.getElementById('log-list');
  var infoEl = document.getElementById('log-info');
  if (!listEl) return;

  var total = data.length;
  var tglLabel = _formatTanggalPanjang(_logState.tanggal);

  if (infoEl) {
    infoEl.textContent =
      'Menampilkan log tanggal ' + tglLabel + ' — ' + total + ' aktivitas';
  }

  if (total === 0) {
    listEl.innerHTML =
      '<div class="log-empty">Belum ada aktivitas pada tanggal ini</div>';
    _hapusTombolMore();
    return;
  }

  // Render hanya sampai batas ditampilkan (default 20).
  var batas = Math.min(total, _logState.perHalaman);
  _logState.ditampilkan = batas;

  var users = _getUsersCache();
  var html = '';
  for (var i = 0; i < batas; i++) {
    html += _renderLogItem(data[i], users);
  }
  listEl.innerHTML = html;

  _renderTombolMore(total);
}

/* ============================================================
   B. HAK AKSES (sudah ditangani di initLog)
   ============================================================ */

/* ============================================================
   C. FILTER & TAMPILAN — helper UI
   ============================================================ */

/**
 * _buildLogUI() — bangun struktur DOM tab Log (filter tanggal, tombol cepat,
 * info, daftar, tombol load more).
 */
function _buildLogUI() {
  var tabEl = document.getElementById('tab-log');
  if (!tabEl) return;

  var tgl = _logState.tanggal;
  tabEl.innerHTML =
    '<div class="log-toolbar">' +
      '<div class="log-filter">' +
        '<label for="log-tanggal">Tanggal:</label>' +
        '<input type="date" id="log-tanggal" value="' + _escapeHtml(tgl) + '">' +
      '</div>' +
      '<div class="log-quick">' +
        '<button type="button" id="log-btn-hariini" class="btn-quick">Hari Ini</button>' +
        '<button type="button" id="log-btn-kemarin" class="btn-quick">Kemarin</button>' +
      '</div>' +
    '</div>' +
    '<div id="log-info" class="log-info"></div>' +
    '<div id="log-loading" class="log-loading" style="display:none;">Memuat…</div>' +
    '<div id="log-list" class="log-list"></div>' +
    '<div id="log-more-wrap" class="log-more-wrap"></div>';

  // Event: ganti tanggal manual
  var inputTgl = document.getElementById('log-tanggal');
  if (inputTgl) {
    inputTgl.addEventListener('change', function () {
      var val = inputTgl.value;
      if (val) loadLog({ tanggal: val });
    });
  }

  // Event: tombol Hari Ini
  var btnHariIni = document.getElementById('log-btn-hariini');
  if (btnHariIni) {
    btnHariIni.addEventListener('click', function () {
      var hariIni = Core.tanggalLokalISO(new Date());
      if (inputTgl) inputTgl.value = hariIni;
      loadLog({ tanggal: hariIni });
    });
  }

  // Event: tombol Kemarin
  var btnKemarin = document.getElementById('log-btn-kemarin');
  if (btnKemarin) {
    btnKemarin.addEventListener('click', function () {
      var d = new Date();
      d.setDate(d.getDate() - 1);
      var kemarin = Core.tanggalLokalISO(d);
      if (inputTgl) inputTgl.value = kemarin;
      loadLog({ tanggal: kemarin });
    });
  }
}

/**
 * _renderTombolMore(total) — tampilkan tombol "Muat Lebih Banyak" jika
 * masih ada item yang belum dirender.
 */
function _renderTombolMore(total) {
  var wrap = document.getElementById('log-more-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';

  if (_logState.ditampilkan < total) {
    var sisa = total - _logState.ditampilkan;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'log-btn-more';
    btn.className = 'btn-more';
    btn.textContent = 'Muat Lebih Banyak (' + sisa + ' lagi)';
    btn.addEventListener('click', function () {
      _muatLebihBanyak();
    });
    wrap.appendChild(btn);
  }
}

/**
 * _muatLebihBanyak() — render item berikutnya (20 lagi) tanpa fetch ulang.
 */
function _muatLebihBanyak() {
  var listEl = document.getElementById('log-list');
  if (!listEl) return;
  var data = _logState.data;
  var total = data.length;
  var users = _getUsersCache();

  var mulai = _logState.ditampilkan;
  var sampai = Math.min(total, mulai + _logState.perHalaman);
  var html = '';
  for (var i = mulai; i < sampai; i++) {
    html += _renderLogItem(data[i], users);
  }
  // Tambahkan ke bawah, jangan timpa.
  listEl.insertAdjacentHTML('beforeend', html);
  _logState.ditampilkan = sampai;
  _renderTombolMore(total);
}

/**
 * _hapusTombolMore() — bersihkan wrapper tombol load more.
 */
function _hapusTombolMore() {
  var wrap = document.getElementById('log-more-wrap');
  if (wrap) wrap.innerHTML = '';
}

/**
 * _setLogLoading(flag) — tampilkan/sembunyikan indikator loading.
 */
function _setLogLoading(flag) {
  var el = document.getElementById('log-loading');
  if (el) el.style.display = flag ? 'block' : 'none';
}

/* ============================================================
   D. BADGE & WARNA — render item
   ============================================================ */

/**
 * _renderLogItem(row, users) — render satu item log lengkap dengan badge warna,
 * timestamp, nama user, aksi, detail, dan ikon peringatan bila anomali.
 * @param {Object} row - baris log
 * @param {Object} users - map user_id -> user (cache)
 * @returns {string} HTML
 */
function _renderLogItem(row, users) {
  var statusWarna = String(row.status_warna || 'HIJAU').toUpperCase();
  var kelasWarna = 'log-badge-merah';
  if (statusWarna === 'HIJAU') kelasWarna = 'log-badge-hijau';
  else if (statusWarna === 'KUNING') kelasWarna = 'log-badge-kuning';

  var isAnomali = _isTrue(row.is_anomali);
  var kelasItem = 'log-item ' + kelasWarna;
  if (isAnomali) kelasItem += ' log-anomali';

  var ts = _formatTimestamp(row);
  var namaUser = _namaUser(row, users);
  var aksi = row.aksi ? _escapeHtml(String(row.aksi)) : '-';
  var detail = row.detail ? _escapeHtml(String(row.detail)) : '';

  var ikon = isAnomali
    ? '<span class="log-warning-icon" title="Anomali">⚠️</span> '
    : '';

  return (
    '<div class="' + kelasItem + '">' +
      '<span class="log-badge ' + kelasWarna + '"></span>' +
      '<div class="log-body">' +
        '<div class="log-head">' +
          ikon +
          '<span class="log-aksi">' + aksi + '</span>' +
          '<span class="log-waktu">' + _escapeHtml(ts) + '</span>' +
        '</div>' +
        '<div class="log-meta">' +
          '<span class="log-user">' + _escapeHtml(namaUser) + '</span>' +
        '</div>' +
        (detail ? '<div class="log-detail">' + detail + '</div>' : '') +
      '</div>' +
    '</div>'
  );
}

/**
 * _formatTimestamp(row) — format tanggal+jam lokal dari baris log.
 * @param {Object} row
 * @returns {string}
 */
function _formatTimestamp(row) {
  var raw = row.timestamp || row.tanggal || row.waktu || '';
  if (!raw) return '-';

  // Coba parse sebagai Date.
  var d = _parseWaktu(raw);
  if (!d) return String(raw);

  var tgl = Core.normalisasiTanggal
    ? Core.normalisasiTanggal(d)
    : _tanggalLokalISO(d);
  var jam = _pad2(d.getHours()) + ':' + _pad2(d.getMinutes()) + ':' + _pad2(d.getSeconds());
  return tgl + ' ' + jam;
}

/**
 * _namaUser(row, users) — ambil nama user dari cache, fallback ke user_id.
 */
function _namaUser(row, users) {
  var uid = row.user_id || row.user || row.id_user || '';
  if (uid && users && users[uid]) {
    var u = users[uid];
    return u.nama || u.username || u.email || String(uid);
  }
  return uid ? String(uid) : '-';
}

/**
 * _getUsersCache() — ambil cache users dari Core (map id->user).
 * @returns {Object}
 */
function _getUsersCache() {
  if (typeof Core.getUsers === 'function') {
    try {
      var res = Core.getUsers();
      // Core.getUsers bisa return array atau map; normalisasi ke map.
      if (Array.isArray(res)) {
        var map = {};
        for (var i = 0; i < res.length; i++) {
          var u = res[i];
          if (u && (u.user_id || u.id)) {
            map[u.user_id || u.id] = u;
          }
        }
        return map;
      }
      if (res && typeof res === 'object') return res;
    } catch (e) {
      console.warn('[Log] Core.getUsers error:', e);
    }
  }
  return {};
}

/* ============================================================
   E. JENIS AKSI — cukup tampil apa adanya (sudah di _renderLogItem)
   ============================================================ */

/* ============================================================
   F. INTEGRASI — helper extract & util
   ============================================================ */

/**
 * _extractRows(res) — ekstrak array baris dari respons Core.apiRead.
 */
function _extractRows(res) {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.data)) return res.data;
  if (Array.isArray(res.rows)) return res.rows;
  if (Array.isArray(res.result)) return res.result;
  if (res.data && Array.isArray(res.data.rows)) return res.data.rows;
  return [];
}

/**
 * _waktuKeMs(row) — konversi timestamp baris ke milidetik untuk sorting.
 */
function _waktuKeMs(row) {
  var raw = row.timestamp || row.tanggal || row.waktu;
  var d = _parseWaktu(raw);
  return d ? d.getTime() : 0;
}

/**
 * _parseWaktu(raw) — parse string tanggal/waktu ke Date (toleran).
 */
function _parseWaktu(raw) {
  if (!raw) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;

  var s = String(raw).trim();
  // Format ISO "YYYY-MM-DDTHH:mm:ss" atau "YYYY-MM-DD HH:mm:ss"
  s = s.replace(' ', 'T');
  var d = new Date(s);
  if (!isNaN(d.getTime())) return d;

  // Coba format "DD/MM/YYYY HH:mm:ss"
  var m = String(raw).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    d = new Date(
      parseInt(m[3], 10),
      parseInt(m[2], 10) - 1,
      parseInt(m[1], 10),
      m[4] ? parseInt(m[4], 10) : 0,
      m[5] ? parseInt(m[5], 10) : 0,
      m[6] ? parseInt(m[6], 10) : 0
    );
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

/**
 * _formatTanggalPanjang(iso) — "DD Bulan YYYY" untuk label info.
 */
function _formatTanggalPanjang(iso) {
  if (!iso) return '-';
  var d = _parseWaktu(iso);
  if (!d) return String(iso);
  var bulan = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  return _pad2(d.getDate()) + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear();
}

/**
 * _tanggalLokalISO(date) — fallback format YYYY-MM-DD lokal.
 */
function _tanggalLokalISO(d) {
  if (typeof Core.tanggalLokalISO === 'function') {
    return Core.tanggalLokalISO(d);
  }
  return d.getFullYear() + '-' + _pad2(d.getMonth() + 1) + '-' + _pad2(d.getDate());
}

/**
 * _isTrue(v) — interpretasi nilai boolean dari sheet.
 */
function _isTrue(v) {
  if (v === true) return true;
  if (v === false || v === null || v === undefined) return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'ya' || s === 'yes';
}

/**
 * _pad2(n) — zero-pad 2 digit.
 */
function _pad2(n) {
  n = parseInt(n, 10) || 0;
  return n < 10 ? '0' + n : String(n);
}

/**
 * _escapeHtml(str) — escape HTML untuk keamanan render.
 */
function _escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ============================================================
   EXPORT — akses via window.Log dan top-level global
   ============================================================ */

var Log = {
  init: initLog,
  initLog: initLog,
  load: loadLog,
  loadLog: loadLog,
  render: renderLog,
  renderLog: renderLog
};

if (typeof window !== 'undefined') {
  window.Log = Log;
}

/* Top-level global (non-module script) */
if (typeof window !== 'undefined') {
  window.initLog = initLog;
  window.loadLog = loadLog;
  window.renderLog = renderLog;
}
