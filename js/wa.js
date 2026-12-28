/* ============================================================
   js/wa.js — Form Pengaduan ke Owner via WhatsApp
   Steam MP 7000
   ------------------------------------------------------------
   - initWA(user)        : pasang tombol floating + listener
   - openFormWA()        : buka modal form pengaduan
   - kirimWA()           : validasi → preview → buka WA / salin
   - bukaWhatsApp(pesan) : window.open ke wa.me/<nomor>?text=...
   - salinPesan(pesan)   : salin ke clipboard + toast
   Semua fungsi juga diekspos di window.WA.
   ============================================================ */

(function () {
  'use strict';

  // ---------- State internal ----------
  var _user = null;              // user session aktif
  var _modalEl = null;           // elemen modal form
  var _previewEl = null;         // elemen preview pesan
  var _step = 'form';            // 'form' | 'preview'
  var _sedangKirim = false;      // cegah tutup modal saat proses
  var _pesanTerakhir = '';       // cache pesan untuk salin/WA

  // ---------- Util kecil ----------
  function _el(id) { return document.getElementById(id); }

  function _getUserAktif() {
    if (_user) return _user;
    try {
      if (window.Auth && typeof Auth.getUser === 'function') {
        _user = Auth.getUser();
      }
    } catch (e) { /* abaikan */ }
    if (!_user && window.Core && typeof Core.getUserSession === 'function') {
      try { _user = Core.getUserSession(); } catch (e2) { /* abaikan */ }
    }
    return _user || {};
  }

  function _getCabang() {
    try {
      if (window.Core && typeof Core.getCabang === 'function') {
        var c = Core.getCabang();
        if (c) return c;
      }
    } catch (e) { /* abaikan */ }
    var u = _getUserAktif();
    return u.cabang || u.nama_cabang || '-';
  }

  function _toast(msg, tipe) {
    try {
      if (window.Core && typeof Core.showToast === 'function') {
        Core.showToast(msg, tipe || 'info');
        return;
      }
    } catch (e) { /* abaikan */ }
    // fallback sederhana
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText =
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);' +
      'background:#b91c1c;color:#fff;padding:10px 16px;border-radius:8px;' +
      'font-size:14px;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,.25);';
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  function _setModalTerbuka(flag) {
    try {
      if (window.Auth && typeof Auth.setModalTerbuka === 'function') {
        Auth.setModalTerbuka(!!flag);
      }
    } catch (e) { /* abaikan */ }
  }

  // ---------- Info waktu lokal ----------
  function _tanggalJamLokal() {
    var d = new Date();
    var tgl = '';
    try {
      if (window.Core && typeof Core.tanggalLokalISO === 'function') {
        tgl = Core.tanggalLokalISO(d);
      }
    } catch (e) { /* abaikan */ }
    if (!tgl) {
      var y = d.getFullYear();
      var m = String(d.getMonth() + 1).padStart(2, '0');
      var dd = String(d.getDate()).padStart(2, '0');
      tgl = y + '-' + m + '-' + dd;
    }
    var jam = String(d.getHours()).padStart(2, '0') + ':' +
              String(d.getMinutes()).padStart(2, '0');
    return tgl + ' ' + jam;
  }

  // ---------- Perangkat singkat ----------
  function _perangkatSingkat() {
    var ua = navigator.userAgent || '';
    var browser = 'Browser';
    if (/Edg\//.test(ua)) browser = 'Edge';
    else if (/OPR\//.test(ua)) browser = 'Opera';
    else if (/Chrome\//.test(ua)) browser = 'Chrome';
    else if (/Firefox\//.test(ua)) browser = 'Firefox';
    else if (/Safari\//.test(ua)) browser = 'Safari';

    var os = 'OS';
    if (/Android/.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
    else if (/Windows/.test(ua)) os = 'Windows';
    else if (/Mac OS X/.test(ua)) os = 'macOS';
    else if (/Linux/.test(ua)) os = 'Linux';

    return browser + ' / ' + os;
  }

  // ---------- Tab / halaman aktif ----------
  function _tabAktif() {
    // cari tab yang sedang tampil (class .active / .tab-aktif dsb)
    var kandidat = document.querySelector(
      '.tab-pane.active, .tab-content.active, .tab.active, ' +
      '[data-tab].active, .nav-link.active'
    );
    if (kandidat) {
      var label = kandidat.getAttribute('data-label') ||
                  kandidat.getAttribute('data-tab') ||
                  (kandidat.textContent || '').trim();
      if (label) return label.slice(0, 40);
    }
    // fallback: hash / path
    var hash = (location.hash || '').replace('#', '');
    if (hash) return hash;
    var path = location.pathname.split('/').pop() || 'dashboard';
    return path;
  }

  // ---------- Kategori & deskripsi ----------
  var KATEGORI = [
    {
      value: 'Kendala Slip Gaji',
      desc: 'Hitungan tidak sesuai, gaji kurang, potongan janggal, dll.'
    },
    {
      value: 'Aplikasi Error',
      desc: 'Tidak bisa input, data tidak tersimpan, halaman blank, dll.'
    },
    {
      value: 'Data Tidak Sesuai',
      desc: 'Laporan salah, target salah, user/cabang salah, dll.'
    },
    {
      value: 'Akses / Login',
      desc: 'Tidak bisa login, password lupa, akun terkunci, dll.'
    },
    {
      value: 'Lainnya',
      desc: 'Tulis sendiri kendala Anda di kolom detail.'
    }
  ];

  function _deskripsiKategori(val) {
    for (var i = 0; i < KATEGORI.length; i++) {
      if (KATEGORI[i].value === val) return KATEGORI[i].desc;
    }
    return '';
  }

  // ============================================================
  // TOMBOL FLOATING
  // ============================================================
  function _buatTombolFloating() {
    if (_el('waFloatBtn')) return _el('waFloatBtn');

    var btn = document.createElement('button');
    btn.id = 'waFloatBtn';
    btn.type = 'button';
    btn.title = 'Ajukan Pertanyaan / Laporan ke Owner';
    btn.setAttribute('aria-label', 'Hubungi Owner via WhatsApp');
    btn.innerHTML =
      '<span style="font-size:18px;line-height:1;">💬</span>' +
      '<span style="font-size:12px;font-weight:600;margin-left:4px;">WA</span>';

    btn.style.cssText =
      'position:fixed;right:16px;bottom:16px;z-index:9998;' +
      'display:flex;align-items:center;justify-content:center;' +
      'background:#b91c1c;color:#fff;border:2px solid #f5c542;' +
      'border-radius:999px;padding:8px 14px;cursor:pointer;' +
      'box-shadow:0 4px 14px rgba(0,0,0,.28);font-family:inherit;' +
      'font-size:14px;transition:transform .15s ease, box-shadow .15s ease;';

    btn.addEventListener('mouseenter', function () {
      btn.style.transform = 'translateY(-2px)';
      btn.style.boxShadow = '0 6px 18px rgba(0,0,0,.35)';
    });
    btn.addEventListener('mouseleave', function () {
      btn.style.transform = 'translateY(0)';
      btn.style.boxShadow = '0 4px 14px rgba(0,0,0,.28)';
    });
    btn.addEventListener('click', function () {
      openFormWA();
    });

    document.body.appendChild(btn);
    return btn;
  }

  // ============================================================
  // MODAL FORM
  // ============================================================
  function _pastikanModal() {
    if (_modalEl) return _modalEl;

    var overlay = document.createElement('div');
    overlay.id = 'waModalOverlay';
    overlay.style.cssText =
      'position:fixed;inset:0;background:rgba(0,0,0,.55);' +
      'display:none;align-items:flex-start;justify-content:center;' +
      'z-index:9999;padding:16px;overflow-y:auto;';

    var modal = document.createElement('div');
    modal.id = 'waModal';
    modal.style.cssText =
      'width:100%;max-width:480px;background:#fff;border-radius:14px;' +
      'border:2px solid #f5c542;box-shadow:0 12px 40px rgba(0,0,0,.35);' +
      'font-family:inherit;color:#1f2937;margin:24px 0;';

    modal.innerHTML = '' +
      '<div style="background:#b91c1c;color:#fff;padding:14px 16px;' +
      'border-radius:12px 12px 0 0;display:flex;align-items:flex-start;' +
      'justify-content:space-between;gap:8px;">' +
        '<div>' +
          '<div style="font-size:16px;font-weight:700;line-height:1.3;">' +
            'Ajukan Pertanyaan / Laporan ke Owner' +
          '</div>' +
          '<div style="font-size:12.5px;opacity:.9;margin-top:2px;">' +
            'Isi form ini agar Owner bisa bantu dengan cepat &amp; tepat.' +
          '</div>' +
        '</div>' +
        '<button type="button" id="waModalClose" ' +
          'aria-label="Tutup" ' +
          'style="background:transparent;border:none;color:#fff;' +
          'font-size:22px;line-height:1;cursor:pointer;padding:0 4px;">&times;</button>' +
      '</div>' +

      '<div id="waModalBody" style="padding:16px;">' +
        // --- STEP FORM ---
        '<div id="waStepForm">' +

          // Kategori
          '<div style="margin-bottom:14px;">' +
            '<label for="waKategori" ' +
              'style="display:block;font-size:14px;font-weight:600;' +
              'margin-bottom:6px;">Kategori <span style="color:#b91c1c;">*</span></label>' +
            '<select id="waKategori" ' +
              'style="width:100%;font-size:15px;padding:10px 12px;' +
              'border:1.5px solid #d1d5db;border-radius:8px;' +
              'background:#fff;color:#1f2937;outline:none;">' +
              '<option value="">-- Pilih kategori --</option>' +
            '</select>' +
            '<div id="waKategoriDesc" ' +
              'style="font-size:12.5px;color:#6b7280;margin-top:6px;' +
              'min-height:16px;"></div>' +
            '<div id="waErrKategori" ' +
              'style="font-size:12.5px;color:#b91c1c;margin-top:4px;' +
              'display:none;"></div>' +
          '</div>' +

          // Detail
          '<div style="margin-bottom:14px;">' +
            '<label for="waDetail" ' +
              'style="display:block;font-size:14px;font-weight:600;' +
              'margin-bottom:6px;">Detail Kendala <span style="color:#b91c1c;">*</span></label>' +
            '<textarea id="waDetail" rows="4" ' +
              'placeholder="Contoh: Slip gaji bulan Mei saya tidak sesuai. ' +
              'Target 50 pcs tapi yang dihitung 40 pcs. Mohon dicek." ' +
              'style="width:100%;font-size:15px;padding:10px 12px;' +
              'border:1.5px solid #d1d5db;border-radius:8px;' +
              'resize:vertical;min-height:96px;outline:none;' +
              'font-family:inherit;box-sizing:border-box;"></textarea>' +
            '<div style="display:flex;justify-content:space-between;' +
              'margin-top:4px;">' +
              '<div id="waErrDetail" ' +
                'style="font-size:12.5px;color:#b91c1c;display:none;"></div>' +
              '<div id="waCounter" ' +
                'style="font-size:12px;color:#6b7280;margin-left:auto;">0 / 10</div>' +
            '</div>' +
          '</div>' +

          // Info otomatis
          '<div style="margin-bottom:14px;">' +
            '<div style="font-size:13px;font-weight:600;margin-bottom:6px;">' +
              'Info Otomatis' +
            '</div>' +
            '<div id="waInfoBox" ' +
              'style="background:#fef9e7;border:1px solid #f5c542;' +
              'border-radius:8px;padding:10px 12px;font-size:12.5px;' +
              'color:#374151;line-height:1.55;"></div>' +
          '</div>' +

          // Tombol aksi
          '<div style="display:flex;gap:8px;justify-content:flex-end;' +
            'margin-top:8px;flex-wrap:wrap;">' +
            '<button type="button" id="waBtnBatal" ' +
              'style="font-size:14px;padding:9px 14px;border-radius:8px;' +
              'border:1.5px solid #d1d5db;background:#fff;color:#374151;' +
              'cursor:pointer;font-weight:600;">Batal</button>' +
            '<button type="button" id="waBtnKirim" disabled ' +
              'style="font-size:14px;padding:9px 14px;border-radius:8px;' +
              'border:1.5px solid #b91c1c;background:#b91c1c;color:#fff;' +
              'cursor:not-allowed;font-weight:600;opacity:.55;">' +
              'Kirim ke WhatsApp Owner</button>' +
          '</div>' +
        '</div>' +

        // --- STEP PREVIEW ---
        '<div id="waStepPreview" style="display:none;">' +
          '<div style="font-size:14px;font-weight:600;margin-bottom:8px;">' +
            'Preview Pesan' +
          '</div>' +
          '<div id="waPreviewBox" ' +
            'style="background:#f9fafb;border:1.5px solid #e5e7eb;' +
            'border-radius:8px;padding:12px;font-size:13.5px;' +
            'white-space:pre-wrap;word-break:break-word;line-height:1.55;' +
            'max-height:46vh;overflow-y:auto;color:#1f2937;">' +
          '</div>' +
          '<div style="font-size:12px;color:#6b7280;margin-top:6px;">' +
            'Pastikan data sudah benar. Pesan ini akan dikirim ke Owner via WhatsApp.' +
          '</div>' +
          '<div style="display:flex;gap:8px;justify-content:flex-end;' +
            'margin-top:14px;flex-wrap:wrap;">' +
            '<button type="button" id="waBtnKembali" ' +
              'style="font-size:14px;padding:9px 14px;border-radius:8px;' +
              'border:1.5px solid #d1d5db;background:#fff;color:#374151;' +
              'cursor:pointer;font-weight:600;">Kembali</button>' +
            '<button type="button" id="waBtnSalin" ' +
              'style="font-size:14px;padding:9px 14px;border-radius:8px;' +
              'border:1.5px solid #f5c542;background:#fff;color:#92400e;' +
              'cursor:pointer;font-weight:600;">Salin Pesan</button>' +
            '<button type="button" id="waBtnBukaWA" ' +
              'style="font-size:14px;padding:9px 14px;border-radius:8px;' +
              'border:1.5px solid #16a34a;background:#16a34a;color:#fff;' +
              'cursor:pointer;font-weight:600;">Buka WhatsApp</button>' +
          '</div>' +
        '</div>' +

      '</div>';

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    // Isi dropdown kategori
    var sel = _el('waKategori');
    if (sel) {
      for (var i = 0; i < KATEGORI.length; i++) {
        var opt = document.createElement('option');
        opt.value = KATEGORI[i].value;
        opt.textContent = KATEGORI[i].value;
        sel.appendChild(opt);
      }
    }

    _modalEl = overlay;
    _previewEl = _el('waPreviewBox');

    // Event listener
    _pasangListenerModal();
    return overlay;
  }

  // ---------- Pasang listener modal ----------
  function _pasangListenerModal() {
    var overlay = _modalEl;
    if (!overlay) return;

    // Tutup via tombol X
    var btnClose = _el('waModalClose');
    if (btnClose) {
      btnClose.addEventListener('click', function () {
        if (_sedangKirim) return;
        tutupFormWA();
      });
    }

    // Tutup via klik luar modal
    overlay.addEventListener('mousedown', function (e) {
      if (e.target === overlay && !_sedangKirim) {
        tutupFormWA();
      }
    });

    // Batal
    var btnBatal = _el('waBtnBatal');
    if (btnBatal) {
      btnBatal.addEventListener('click', function () {
        if (_sedangKirim) return;
        tutupFormWA();
      });
    }

    // Kategori berubah
    var sel = _el('waKategori');
    if (sel) {
      sel.addEventListener('change', function () {
        var desc = _deskripsiKategori(sel.value);
        var elDesc = _el('waKategoriDesc');
        if (elDesc) elDesc.textContent = desc || '';
        _validasiForm();
      });
    }

    // Detail berubah
    var txt = _el('waDetail');
    if (txt) {
      txt.addEventListener('input', function () {
        _updateCounter();
        _validasiForm();
      });
      txt.addEventListener('blur', function () {
        _validasiForm(true);
      });
    }

    // Kirim (ke preview)
    var btnKirim = _el('waBtnKirim');
    if (btnKirim) {
      btnKirim.addEventListener('click', function () {
        if (_sedangKirim) return;
        if (!_validasiForm(true)) return;
        _tampilkanPreview();
      });
    }

    // Kembali dari preview
    var btnKembali = _el('waBtnKembali');
    if (btnKembali) {
      btnKembali.addEventListener('click', function () {
        if (_sedangKirim) return;
        _tampilkanForm();
      });
    }

    // Salin pesan
    var btnSalin = _el('waBtnSalin');
    if (btnSalin) {
      btnSalin.addEventListener('click', function () {
        salinPesan(_pesanTerakhir);
      });
    }

    // Buka WhatsApp
    var btnBuka = _el('waBtnBukaWA');
    if (btnBuka) {
      btnBuka.addEventListener('click', function () {
        if (!_pesanTerakhir) return;
        bukaWhatsApp(_pesanTerakhir);
      });
    }

    // Esc untuk tutup
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && _modalEl &&
          _modalEl.style.display !== 'none' && !_sedangKirim) {
        tutupFormWA();
      }
    });
  }

  // ---------- Counter karakter ----------
  function _updateCounter() {
    var txt = _el('waDetail');
    var c = _el('waCounter');
    if (!txt || !c) return;
    var len = (txt.value || '').length;
    c.textContent = len + ' / 10';
    c.style.color = len >= 10 ? '#16a34a' : '#6b7280';
  }

  // ---------- Validasi form ----------
  function _validasiForm(tampilkanError) {
    var sel = _el('waKategori');
    var txt = _el('waDetail');
    var errKat = _el('waErrKategori');
    var errDet = _el('waErrDetail');
    var btn = _el('waBtnKirim');

    var katOk = !!(sel && sel.value);
    var detVal = txt ? (txt.value || '').trim() : '';
    var detOk = detVal.length >= 10;

    if (errKat) {
      if (tampilkanError && !katOk) {
        errKat.textContent = 'Kategori wajib dipilih.';
        errKat.style.display = 'block';
      } else {
        errKat.style.display = 'none';
      }
    }
    if (errDet) {
      if (tampilkanError && !detOk) {
        errDet.textContent = detVal.length === 0
          ? 'Detail kendala wajib diisi.'
          : 'Detail minimal 10 karakter (saat ini ' + detVal.length + ').';
        errDet.style.display = 'block';
      } else {
        errDet.style.display = 'none';
      }
    }

    if (btn) {
      var ok = katOk && detOk;
      btn.disabled = !ok;
      btn.style.cursor = ok ? 'pointer' : 'not-allowed';
      btn.style.opacity = ok ? '1' : '.55';
    }
    return katOk && detOk;
  }

  // ---------- Isi info otomatis ----------
  function _isiInfoOtomatis() {
    var box = _el('waInfoBox');
    if (!box) return;
    var u = _getUserAktif();
    var nama = u.nama || u.name || u.username || '-';
    var id = u.id || u.user_id || u.username || '-';
    var role = u.role || u.jabatan || '-';
    var cabang = _getCabang();
    var waktu = _tanggalJamLokal();
    var halaman = _tabAktif();
    var perangkat = _perangkatSingkat();

    box.innerHTML = '' +
      '<div><b>Nama</b> : ' + Core.escapeHtml(String(nama)) + '</div>' +
      '<div><b>ID</b> : ' + Core.escapeHtml(String(id)) + '</div>' +
      '<div><b>Role</b> : ' + Core.escapeHtml(String(role)) + '</div>' +
      '<div><b>Cabang</b> : ' + Core.escapeHtml(String(cabang)) + '</div>' +
      '<div><b>Waktu</b> : ' + Core.escapeHtml(String(waktu)) + '</div>' +
      '<div><b>Halaman</b> : ' + Core.escapeHtml(String(halaman)) + '</div>' +
      '<div><b>Perangkat</b> : ' + Core.escapeHtml(String(perangkat)) + '</div>';
  }

  // ---------- Susun pesan ----------
  function _susunPesan() {
    var sel = _el('waKategori');
    var txt = _el('waDetail');
    var u = _getUserAktif();

    var kategori = sel ? sel.value : '';
    var detail = txt ? (txt.value || '').trim() : '';
    var nama = u.nama || u.name || u.username || '-';
    var id = u.id || u.user_id || u.username || '-';
    var role = u.role || u.jabatan || '-';
    var cabang = _getCabang();
    var waktu = _tanggalJamLokal();
    var halaman = _tabAktif();
    var perangkat = _perangkatSingkat();

    var pesan =
      'Halo Owner, saya ingin melaporkan kendala:\n' +
      'Kategori : ' + kategori + '\n' +
      'Detail   : ' + detail + '\n' +
      'Nama     : ' + nama + '\n' +
      'ID       : ' + id + '\n' +
      'Role     : ' + role + '\n' +
      'Cabang   : ' + cabang + '\n' +
      'Waktu    : ' + waktu + '\n' +
      'Halaman  : ' + halaman + '\n' +
      'Perangkat: ' + perangkat + '\n' +
      'Mohon dibantu. Terima kasih.';

    return pesan;
  }

  // ---------- Tampilkan preview ----------
  function _tampilkanPreview() {
    _pesanTerakhir = _susunPesan();
    if (_previewEl) {
      _previewEl.textContent = _pesanTerakhir;
    }
    var stepForm = _el('waStepForm');
    var stepPrev = _el('waStepPreview');
    if (stepForm) stepForm.style.display = 'none';
    if (stepPrev) stepPrev.style.display = 'block';
    _step = 'preview';
    // scroll ke atas modal
    if (_modalEl) _modalEl.scrollTop = 0;
  }

  // ---------- Kembali ke form ----------
  function _tampilkanForm() {
    var stepForm = _el('waStepForm');
    var stepPrev = _el('waStepPreview');
    if (stepForm) stepForm.style.display = 'block';
    if (stepPrev) stepPrev.style.display = 'none';
    _step = 'form';
  }

  // ============================================================
  // FUNGSI PUBLIK
  // ============================================================

  // initWA(user): pasang tombol floating + listener
  function initWA(user) {
    _user = user || null;
    _buatTombolFloating();
  }

  // openFormWA(): buka modal form pengaduan
  function openFormWA() {
    _pastikanModal();
    _user = null; // refresh user saat dibuka
    _isiInfoOtomatis();
    _tampilkanForm();
    _updateCounter();
    _validasiForm(false);

    // reset field
    var sel = _el('waKategori');
    var txt = _el('waDetail');
    var desc = _el('waKategoriDesc');
    if (sel) sel.value = '';
    if (txt) txt.value = '';
    if (desc) desc.textContent = '';
    var errKat = _el('waErrKategori');
    var errDet = _el('waErrDetail');
    if (errKat) errKat.style.display = 'none';
    if (errDet) errDet.style.display = 'none';

    _modalEl.style.display = 'flex';
    _sedangKirim = false;
    _setModalTerbuka(true);
  }

  // tutupFormWA(): tutup modal
  function tutupFormWA() {
    if (!_modalEl) return;
    _modalEl.style.display = 'none';
    _step = 'form';
    _sedangKirim = false;
    _setModalTerbuka(false);
  }

  // kirimWA(): validasi → preview → buka WA / salin
  // (dipanggil dari tombol Kirim; saat ini langsung ke preview)
  function kirimWA() {
    if (_step === 'preview') {
      // di preview, aksi utama = buka WA
      if (_pesanTerakhir) bukaWhatsApp(_pesanTerakhir);
      return;
    }
    if (!_validasiForm(true)) return;
    _tampilkanPreview();
  }

  // bukaWhatsApp(pesan): window.open ke wa.me/<nomor>?text=<pesan>
  function bukaWhatsApp(pesan) {
    var nomor = '';
    try {
      if (window.APP_CONFIG && APP_CONFIG.WA_OWNER_NUMBER) {
        nomor = String(APP_CONFIG.WA_OWNER_NUMBER);
      }
    } catch (e) { /* abaikan */ }
    nomor = nomor.replace(/[^0-9]/g, '');
    if (!nomor) {
      _toast('Nomor WA Owner belum diatur di config.', 'error');
      return;
    }
    var url = 'https://wa.me/' + nomor + '?text=' + encodeURIComponent(pesan || '');
    try {
      var w = window.open(url, '_blank');
      if (!w) {
        // popup diblokir → salin sebagai fallback
        salinPesan(pesan || '');
        _toast('Popup diblokir. Pesan sudah disalin, silakan tempel di WA.', 'info');
      }
    } catch (e2) {
      salinPesan(pesan || '');
      _toast('Gagal membuka WA. Pesan sudah disalin.', 'error');
    }
  }

  // salinPesan(pesan): salin ke clipboard + toast
  function salinPesan(pesan) {
    var teks = pesan || '';
    if (!teks) {
      _toast('Tidak ada pesan untuk disalin.', 'error');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(teks).then(function () {
        _toast('Pesan disalin', 'success');
      }).catch(function () {
        _fallbackSalin(teks);
      });
    } else {
      _fallbackSalin(teks);
    }
  }

  function _fallbackSalin(teks) {
    try {
      var ta = document.createElement('textarea');
      ta.value = teks;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      _toast('Pesan disalin', 'success');
    } catch (e) {
      _toast('Gagal menyalin pesan.', 'error');
    }
  }

  // ============================================================
  // EKSPOS GLOBAL
  // ============================================================
  window.WA = {
    initWA: initWA,
    openFormWA: openFormWA,
    tutupFormWA: tutupFormWA,
    kirimWA: kirimWA,
    bukaWhatsApp: bukaWhatsApp,
    salinPesan: salinPesan
  };

  // top-level global juga
  window.initWA = initWA;
  window.openFormWA = openFormWA;
  window.tutupFormWA = tutupFormWA;
  window.kirimWA = kirimWA;
  window.bukaWhatsApp = bukaWhatsApp;
  window.salinPesan = salinPesan;

})();
