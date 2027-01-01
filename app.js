/* ============================================================
 * SIPADU — Sistem Persuratan & Arsip Terpadu
 * SMP Islam Harmoni Bintan
 * Frontend Application (Vanilla JavaScript)
 * ------------------------------------------------------------
 * Bagian:
 *  1. Konfigurasi & State
 *  2. Utilitas Umum
 *  3. Klien API (fetch ke Google Apps Script)
 *  4. Toast, Loader, Modal, Ripple
 *  5. Tema & Branding (White-label)
 *  6. Autentikasi 2 Langkah & Sesi
 *  7. Navigasi & Hak Akses
 *  8. Dashboard
 *  9. Klasifikasi Surat
 * 10. Data Surat (Master Template)
 * 11. Surat Keluar
 * 12. Generator Dokumen Word (.doc)
 * 13. Surat Masuk
 * 14. Arsip & Export CSV
 * 15. Manajemen Pengguna
 * 16. Pengaturan
 * 17. Bootstrap Aplikasi
 * ============================================================ */

(function () {
  'use strict';

  /* ==========================================================
   * 1. KONFIGURASI & STATE
   * ========================================================== */

  var CFG = window.SIPADU_CONFIG || {};
  var PFX = CFG.STORAGE_PREFIX || 'sipadu_';

  var DEFAULT_SCRIPT_URL = CFG.SCRIPT_URL || '';
  var PLACEHOLDER_SIGN = 'AKfycbxxxx';

  var ROLE_ADMIN = 'Administrasi';
  var ROLE_KEPSEK = 'Kepala Sekolah';

  var MAX_FILE_SIZE = 10 * 1024 * 1024; /* 10 MB */

  var BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var BULAN_ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  /* Ukuran kertas & dimensi gambar surat.
     Dimensi px mengikuti standar 300 DPI lalu dikonversi ke cm untuk dokumen Word:
     kop A4 = 2008 x 354 px (17,00 x 3,00 cm) | kop F4 = 2067 x 354 px (17,50 x 3,00 cm)
     tanda tangan + stempel = 945 x 472 px (8,00 x 4,00 cm) */
  var PAPER = {
    A4: { size: '21.0cm 29.7cm', kopW: 17.00, kopH: 3.00, ttdW: 8.00, ttdH: 4.00 },
    F4: { size: '21.5cm 33.0cm', kopW: 17.50, kopH: 3.00, ttdW: 8.00, ttdH: 4.00 }
  };

  var PAGE_META = {
    dashboard: ['Dashboard', 'Ringkasan aktivitas persuratan'],
    klasifikasi: ['Klasifikasi & Nomor Surat', 'Kelola kode klasifikasi dan format penomoran'],
    datasurat: ['Data Surat', 'Master data kop, tanda tangan, dan pejabat penandatangan'],
    suratkeluar: ['Surat Keluar', 'Buat, unggah, dan pantau surat keluar'],
    suratmasuk: ['Surat Masuk', 'Pencatatan dan arsip surat masuk'],
    arsip: ['Arsip Surat', 'Seluruh arsip surat keluar dan surat masuk'],
    pengguna: ['Manajemen Pengguna', 'Kelola akun aplikasi'],
    pengaturan: ['Pengaturan', 'Branding, tema, tahun surat, dan penyimpanan']
  };

  var state = {
    scriptUrl: DEFAULT_SCRIPT_URL,
    user: null,
    tahun: '2027',
    years: ['2027'],
    settings: {},
    klasifikasi: [],
    dataSurat: null,
    users: [],
    suratKeluar: [],
    suratMasuk: [],
    arsip: [],
    mode: 'upload',           /* upload | template */
    tempFiles: { sk: null, sm: null },
    dsFiles: { ttd: null, kop: null },
    brandFiles: { logo: null, background: null },
    brandImages: { logo: '', background: '' },
    reviewID: null,
    confirmCb: null,
    currentPage: 'dashboard'
  };

  /* ==========================================================
   * 2. UTILITAS UMUM
   * ========================================================== */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function show(el) { if (el) el.classList.remove('is-hidden'); }
  function hide(el) { if (el) el.classList.add('is-hidden'); }

  function escapeHtml(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function truncate(text, len) {
    var s = String(text || '');
    return s.length > len ? s.substring(0, len - 1) + '…' : s;
  }

  function lsGet(key, fallback) {
    try {
      var raw = localStorage.getItem(PFX + key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (e) { return fallback; }
  }

  function lsSet(key, value) {
    try { localStorage.setItem(PFX + key, JSON.stringify(value)); } catch (e) {}
  }

  function lsDel(key) {
    try { localStorage.removeItem(PFX + key); } catch (e) {}
  }

  function pad(n, len) {
    var s = String(n);
    while (s.length < len) s = '0' + s;
    return s;
  }

  function formatTanggal(iso) {
    var s = String(iso || '').trim();
    if (!s) return '-';
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s;
    var bulan = BULAN_ID[parseInt(m[2], 10) - 1] || m[2];
    return parseInt(m[3], 10) + ' ' + bulan.substring(0, 3) + ' ' + m[1];
  }

  function formatTanggalLengkap(iso) {
    var s = String(iso || '').trim();
    if (!s) return '-';
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s;
    var bulan = BULAN_ID[parseInt(m[2], 10) - 1] || m[2];
    return parseInt(m[3], 10) + ' ' + bulan + ' ' + m[1];
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);
  }

  function formatBytes(bytes) {
    var b = Number(bytes || 0);
    if (!b) return '-';
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB';
    return (b / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    var out = '';
    parts.forEach(function (p) { if (p) out += p.charAt(0).toUpperCase(); });
    return out.substring(0, 2) || '?';
  }

  function statusClass(status) {
    var s = String(status || '').toLowerCase();
    if (s === 'disetujui') return 'status-disetujui';
    if (s === 'ditolak') return 'status-ditolak';
    if (s === 'menunggu tinjauan') return 'status-menunggu';
    return 'status-tercatat';
  }

  function statusPill(status) {
    return '<span class="status-pill ' + statusClass(status) + '">' + escapeHtml(status || '-') + '</span>';
  }

  /**
   * Ubah warna hex menjadi lebih terang/gelap (ratio -1..1)
   */
  function shadeColor(hex, ratio) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return hex;
    var r = parseInt(h.substring(0, 2), 16);
    var g = parseInt(h.substring(2, 4), 16);
    var b = parseInt(h.substring(4, 6), 16);
    function mix(c) {
      var v = ratio < 0 ? c * (1 + ratio) : c + (255 - c) * ratio;
      return Math.max(0, Math.min(255, Math.round(v)));
    }
    return '#' + [mix(r), mix(g), mix(b)].map(function (c) {
      var s = c.toString(16);
      return s.length === 1 ? '0' + s : s;
    }).join('');
  }

  function hexToRgba(hex, alpha) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return 'rgba(123,172,220,' + alpha + ')';
    return 'rgba(' + parseInt(h.substring(0, 2), 16) + ',' +
      parseInt(h.substring(2, 4), 16) + ',' + parseInt(h.substring(4, 6), 16) + ',' + alpha + ')';
  }

  function driveImage(url, id, width) {
    if (id) return 'https://drive.google.com/thumbnail?id=' + id + '&sz=w' + (width || 400);
    return url || '';
  }

  function readFileAsBase64(file, cb, onError) {
    if (!file) { cb(null); return; }
    if (file.size > MAX_FILE_SIZE) {
      if (onError) onError('Ukuran file melebihi 10 MB. Silakan kompres terlebih dahulu.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var result = String(reader.result || '');
      var base64 = result.indexOf(',') >= 0 ? result.split(',')[1] : result;
      cb({ fileName: file.name, mimeType: file.type || 'application/octet-stream', dataBase64: base64, size: file.size });
    };
    reader.onerror = function () { if (onError) onError('Gagal membaca file.'); };
    reader.readAsDataURL(file);
  }

  function downloadBlob(blob, fileName) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    } catch (e) {
      toast('error', 'Gagal mengunduh', 'Browser menolak proses unduh otomatis.');
    }
  }

  function slugify(text, fallback) {
    var s = String(text || '').replace(/[^\w\s\-.]/g, '').trim().replace(/\s+/g, '-');
    return s || (fallback || 'dokumen');
  }

  /* ==========================================================
   * 3. KLIEN API
   * ========================================================== */

  function apiConfigured() {
    var url = String(state.scriptUrl || '');
    return url.indexOf('https://script.google.com/') === 0 && url.indexOf(PLACEHOLDER_SIGN) === -1;
  }

  function api(action, payload, options) {
    var opts = options || {};
    if (!apiConfigured()) {
      return Promise.reject(new Error(
        'URL Web App Google Apps Script belum dikonfigurasi. Buka file index.html lalu isi SIPADU_CONFIG.SCRIPT_URL dengan URL deployment Anda.'
      ));
    }
    if (!opts.silent) loader(true, opts.loaderText || 'Memproses data…');

    var body = JSON.stringify({ action: action, payload: payload || {} });

    return fetch(state.scriptUrl, {
      method: 'POST',
      /* text/plain dipakai sengaja untuk menghindari pre-flight CORS pada Google Apps Script */
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body,
      redirect: 'follow'
    })
      .then(function (res) { return res.text(); })
      .then(function (text) {
        var json;
        try {
          json = JSON.parse(text);
        } catch (e) {
          throw new Error('Respons server tidak valid. Pastikan Web App dideploy dengan akses "Anyone" dan URL berakhiran /exec.');
        }
        if (!json || json.ok !== true) {
          throw new Error((json && json.error) ? json.error : 'Permintaan gagal diproses server.');
        }
        return json;
      })
      .catch(function (err) {
        if (err && /Failed to fetch|NetworkError|load failed/i.test(String(err.message))) {
          throw new Error('Tidak dapat terhubung ke server SIPADU. Periksa koneksi internet dan URL Web App.');
        }
        throw err;
      })
      .finally(function () { if (!opts.silent) loader(false); });
  }

  /* ==========================================================
   * 4. TOAST, LOADER, MODAL, RIPPLE
   * ========================================================== */

  var TOAST_ICON = {
    success: '#i-check',
    error: '#i-alert',
    warn: '#i-alert',
    info: '#i-info'
  };

  function toast(type, title, message, duration) {
    var wrap = $('#toastWrap');
    if (!wrap) return;
    var el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    el.innerHTML =
      '<span class="toast-ico"><svg class="ico"><use href="' + (TOAST_ICON[type] || '#i-info') + '"/></svg></span>' +
      '<div class="toast-body"><strong>' + escapeHtml(title || '') + '</strong>' +
      (message ? '<span>' + escapeHtml(message) + '</span>' : '') + '</div>' +
      '<button type="button" class="toast-close" aria-label="Tutup">&times;</button>';

    wrap.appendChild(el);

    function close() {
      el.classList.add('is-hiding');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }
    el.querySelector('.toast-close').addEventListener('click', close);
    setTimeout(close, duration || (type === 'error' ? 6500 : 4200));
  }

  var loaderTimer = null;

  function loader(on, text) {
    var el = $('#loaderOverlay');
    var txt = $('#loaderText');
    if (!el) return;
    if (text && txt) txt.textContent = text;
    if (on) {
      clearTimeout(loaderTimer);
      loaderTimer = setTimeout(function () { show(el); }, 180);
    } else {
      clearTimeout(loaderTimer);
      hide(el);
    }
  }

  function openModal(id) {
    var el = typeof id === 'string' ? $(id) : id;
    if (el) el.classList.remove('is-hidden');
  }

  function closeModal(id) {
    var el = typeof id === 'string' ? $(id) : id;
    if (el) el.classList.add('is-hidden');
  }

  function closeAllModals() {
    $$('.modal-backdrop').forEach(function (m) { hide(m); });
  }

  function confirmAction(title, message, onYes) {
    $('#confirmTitle').textContent = title || 'Konfirmasi';
    $('#confirmMessage').textContent = message || 'Apakah Anda yakin?';
    state.confirmCb = onYes;
    openModal('#modalConfirm');
  }

  function attachRipple(el) {
    el.classList.add('ripple-host');
    var rect = el.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height);
    var span = document.createElement('span');
    span.className = 'ripple-wave';
    span.style.width = span.style.height = size + 'px';
    span.style.left = (el.clientWidth / 2 - size / 2) + 'px';
    span.style.top = (el.clientHeight / 2 - size / 2) + 'px';
    el.appendChild(span);
    setTimeout(function () { if (span.parentNode) span.parentNode.removeChild(span); }, 640);
  }

  function bindRipple() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest('.btn, .nav-item, .role-card, .segmented-item, .icon-btn, .preset');
      if (t && !t.classList.contains('is-disabled')) attachRipple(t);
    });
  }

  /* ==========================================================
   * 5. TEMA & BRANDING
   * ========================================================== */

  function applyTheme(s) {
    var settings = s || {};
    var primary = settings.themePrimary || '#7bacdc';
    var secondary = settings.themeSecondary || '#ffffff';
    var accent = settings.themeAccent || '#2f6fa8';
    var textColor = settings.themeText || '#243b53';

    var root = document.documentElement;
    root.style.setProperty('--primary', primary);
    root.style.setProperty('--primary-dark', shadeColor(primary, -0.22));
    root.style.setProperty('--primary-soft', hexToRgba(primary, 0.14));
    root.style.setProperty('--secondary', secondary);
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--text-color', textColor);
    root.style.setProperty('--soft', settings.themeSoft || hexToRgba(primary, 0.07));

    /* Lapisan tembus pandang halaman login mengikuti warna tema */
    root.style.setProperty('--login-veil-1', hexToRgba(accent, 0.55));
    root.style.setProperty('--login-veil-2', hexToRgba(primary, 0.30));

    var bg = brandUrl(state.brandImages.background, settings.backgroundUrl, settings.backgroundId);
    root.style.setProperty('--bg-login', bg ? 'url("' + bg + '")' : 'none');
    document.body.style.background = secondary;
  }

  /* Susun URL gambar tampilan: utamakan data URL (paling andal), lalu ubah
     tautan Google Drive menjadi bentuk lh3 yang dapat dirender browser. */
  function brandUrl(dataUrl, url, id) {
    if (dataUrl) return dataUrl;
    var direct = toDirectImageUrl(url);
    if (direct) return direct;
    return id ? 'https://lh3.googleusercontent.com/d/' + id : '';
  }

  function toDirectImageUrl(url) {
    var s = String(url || '');
    if (!s) return '';
    if (s.indexOf('data:') === 0) return s;
    if (s.indexOf('drive.google.com') !== -1) {
      var m = s.match(/[-\w]{25,}/);
      if (m) return 'https://lh3.googleusercontent.com/d/' + m[0];
    }
    return s;
  }

  function applyBranding(s) {
    var settings = s || {};
    var appName = settings.appName || 'SIPADU';
    var appSubtitle = settings.appSubtitle || (CFG.APP_FULL_NAME || 'Sistem Persuratan & Arsip Terpadu');
    var instansi = settings.instansiNama || 'Nama Instansi';
    var logo = brandUrl(state.brandImages.logo, settings.logoUrl, settings.logoId);
    var logoBackup = state.brandImages.logo || '';

    document.title = appName + ' — ' + appSubtitle;

    setText('#loginAppName', appName);
    setText('#loginBrandName', appName);
    setText('#loginInstansi', instansi);
    setText('#loginInstansiMobile', instansi);
    setText('#loginTitle', appSubtitle);
    setText('#loginQuote', settings.loginQuote || 'Tertib Administrasi, Tertib Arsip, Tertib Layanan.');
    setText('#loginFooter', settings.footerText || '');
    setText('#sidebarInstansi', instansi);
    setText('#sidebarAppName', appName);
    setText('#topbarSubtitle', PAGE_META[state.currentPage] ? PAGE_META[state.currentPage][1] : appSubtitle);

    var dLogo = document.querySelectorAll('#loginLogo, #loginLogoMobile, #sidebarLogo');
    Array.prototype.forEach.call(dLogo, function (img) {
      img.style.visibility = 'hidden';
      img.onload = function () { img.style.visibility = 'visible'; };
      img.onerror = function () {
        if (logoBackup && img.src !== logoBackup) { img.src = logoBackup; }
        else { img.style.visibility = 'hidden'; }
      };
      img.src = logo || '';
    });

    var themeColor = $('#themeColorMeta') || document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute('content', settings.themePrimary || '#7bacdc');
  }

  function setText(sel, value) {
    var el = $(sel);
    if (el) el.textContent = value === undefined || value === null ? '' : String(value);
  }

  /* Mengambil logo & background sebagai data URL dari server agar pasti tampil
     (URL langsung Google Drive sering diblokir browser). */
  function loadBrandImages() {
    if (!apiConfigured()) return Promise.resolve(false);
    return api('getBranding', {}, { silent: true })
      .then(function (res) {
        state.brandImages = (res && res.images) ? res.images : { logo: '', background: '' };
        lsSet('brand_images', state.brandImages);
        applyTheme(state.settings);
        applyBranding(state.settings);
        return true;
      })
      .catch(function () { return false; });
  }

  /* ==========================================================
   * 6. AUTENTIKASI 2 LANGKAH & SESI
   * ========================================================== */

  var loginState = { role: '', tahun: '' };

  function renderYearOptions(selectEl, selected, includeEmpty) {
    if (!selectEl) return;
    var html = includeEmpty ? '<option value="">Semua Tahun</option>' : '';
    var years = state.years.slice();
    if (selected && years.indexOf(selected) === -1) years.push(selected);
    years.sort();
    years.forEach(function (y) {
      html += '<option value="' + escapeHtml(y) + '"' + (String(selected) === String(y) ? ' selected' : '') + '>' + escapeHtml(y) + '</option>';
    });
    selectEl.innerHTML = html;
  }

  function initLoginScreen() {
    renderYearOptions($('#loginTahun'), state.years[state.years.length - 1] || '2027');
    renderYearOptions($('#klTahun'), state.tahun, false);
    hide($('#loginLoading'));
    show($('#loginPanel'));

    var server = $('#serverDot');
    if (server) {
      server.className = 'dot ' + (apiConfigured() ? 'is-loading' : 'is-off');
    }
    setText('#serverText', apiConfigured() ? 'Memeriksa koneksi server…' : 'URL Web App belum dikonfigurasi');
    if (apiConfigured()) pingServer();
  }

  function pingServer() {
    var dot = $('#serverDot');
    if (dot) dot.className = 'dot is-loading';
    setText('#serverText', 'Menghubungkan ke server SIPADU…');

    return api('getSettings', {}, { silent: true })
      .then(function (res) {
        state.settings = res.settings || state.settings;
        state.years = res.daftarTahun || state.years;
        lsSet('settings', state.settings);
        lsSet('years', state.years);
        applyTheme(state.settings);
        applyBranding(state.settings);
        loadBrandImages();
        renderYearOptions($('#loginTahun'), loginState.tahun || state.years[state.years.length - 1]);
        renderYearOptions($('#klTahun'), state.tahun);
        if (dot) dot.className = 'dot is-on';
        setText('#serverText', 'Server SIPADU terhubung — ' + (state.settings.instansiNama || ''));
        return true;
      })
      .catch(function (err) {
        if (dot) dot.className = 'dot is-off';
        setText('#serverText', err.message || 'Server tidak dapat dihubungi.');
        return false;
      });
  }

  function bindLoginEvents() {
    $$('#loginRoles .role-card').forEach(function (card) {
      card.addEventListener('click', function () {
        $$('#loginRoles .role-card').forEach(function (c) { c.classList.remove('is-selected'); });
        card.classList.add('is-selected');
        loginState.role = card.getAttribute('data-role');
        var btn = $('#btnToStep2');
        if (btn) btn.disabled = false;
      });
    });

    $('#btnToStep2').addEventListener('click', function () {
      if (!loginState.role) {
        toast('warn', 'Peran belum dipilih', 'Silakan pilih peran pengguna terlebih dahulu.');
        return;
      }
      loginState.tahun = $('#loginTahun').value || state.years[state.years.length - 1];
      setText('#loginRoleBadge', loginState.role);
      setText('#loginYearBadge', loginState.tahun);
      hide($('#loginStep1'));
      show($('#loginStep2'));
      $$('.login-step').forEach(function (s) { s.classList.toggle('is-active', s.getAttribute('data-step') === '2'); });
      setTimeout(function () { $('#loginUsername').focus(); }, 120);
    });

    $('#btnBackStep').addEventListener('click', function () {
      show($('#loginStep1'));
      hide($('#loginStep2'));
      $$('.login-step').forEach(function (s) { s.classList.toggle('is-active', s.getAttribute('data-step') === '1'); });
    });

    $('#btnTogglePassword').addEventListener('click', function () {
      var input = $('#loginPassword');
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    $('#btnPingServer').addEventListener('click', function () { pingServer(); });

    $('#btnLogin').addEventListener('click', doLogin);
    $('#loginPassword').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
    $('#loginUsername').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#loginPassword').focus(); });
  }

  function doLogin() {
    var username = String($('#loginUsername').value || '').trim();
    var password = String($('#loginPassword').value || '');
    var errBox = $('#loginError');

    if (!username || !password) {
      show(errBox);
      errBox.textContent = 'Username dan password wajib diisi.';
      return;
    }
    hide(errBox);

    var btn = $('#btnLogin');
    btn.disabled = true;
    btn.querySelector('.btn-label').textContent = 'Memproses…';

    api('login', {
      role: loginState.role,
      tahun: loginState.tahun,
      username: username,
      password: password
    }, { loaderText: 'Memverifikasi akun…' })
      .then(function (res) {
        state.user = res.user;
        state.tahun = res.tahun;
        state.years = res.daftarTahun || state.years;
        state.settings = res.settings || state.settings;
        lsSet('session', { user: state.user, tahun: state.tahun, token: res.token, time: Date.now() });
        lsSet('settings', state.settings);
        lsSet('years', state.years);
        $('#loginPassword').value = '';
        toast('success', 'Selamat datang, ' + (state.user.Nama || state.user.Username), 'Login berhasil.');
        enterApp();
      })
      .catch(function (err) {
        show(errBox);
        errBox.textContent = err.message;
      })
      .finally(function () {
        btn.disabled = false;
        btn.querySelector('.btn-label').textContent = 'Masuk';
      });
  }

  function restoreSession() {
    var session = lsGet('session', null);
    if (!session || !session.user) return false;
    state.user = session.user;
    state.tahun = session.tahun || state.tahun;
    return true;
  }

  function doLogout(silent) {
    state.user = null;
    lsDel('session');
    closeAllModals();
    hide($('#app'));
    show($('#page-login'));
    hide($('#loginStep2'));
    show($('#loginStep1'));
    $$('.login-step').forEach(function (s) { s.classList.toggle('is-active', s.getAttribute('data-step') === '1'); });
    $$('#loginRoles .role-card').forEach(function (c) { c.classList.remove('is-selected'); });
    loginState.role = '';
    $('#btnToStep2').disabled = true;
    $('#loginUsername').value = '';
    $('#loginPassword').value = '';
    if (!silent) toast('info', 'Anda telah keluar', 'Sesi login berakhir.');
  }

  function enterApp() {
    hide($('#page-login'));
    show($('#app'));
    applyTheme(state.settings);
    applyBranding(state.settings);
    applyRole();
    renderYearOptions($('#topbarTahun'), state.tahun);
    renderUserChip();
    renderYearPills();
    goPage('dashboard');
  }

  function renderUserChip() {
    if (!state.user) return;
    var nama = state.user.Nama || state.user.Username;
    setText('#userChipName', nama);
    setText('#userChipRole', state.user.Role);
    setText('#navUserName', nama);
    setText('#navUserRole', state.user.Role);
    setText('#userChipInitial', initials(nama));
    setText('#navUserInitial', initials(nama));
    setText('#dashGreeting', 'Ringkasan data persuratan tahun ' + state.tahun + '.');
    var acUser = $('#acUsername');
    if (acUser) acUser.value = state.user.Username || '';
  }

  /* ==========================================================
   * 7. NAVIGASI & HAK AKSES
   * ========================================================== */

  function applyRole() {
    var isAdmin = state.user && state.user.Role === ROLE_ADMIN;

    $$('.nav-only-admin').forEach(function (el) { el.classList.toggle('is-hidden', !isAdmin); });
    $$('.nav-group-admin').forEach(function (el) { el.classList.toggle('is-hidden', !isAdmin); });
    hide($('#adminOnlySettings'));
    if (isAdmin) show($('#adminOnlySettings'));

    $$('#page-suratkeluar .card-form, #page-suratmasuk .card-form').forEach(function (el) {
      el.classList.toggle('is-hidden', !isAdmin);
    });

    var sticky = $('.form-actions-sticky');
    if (sticky) sticky.classList.toggle('is-hidden', !isAdmin);

    var btnWord = $('#btnSimpanDownloadWord');
    if (btnWord && !isAdmin) hide(btnWord);
  }

  function goPage(name) {
    if (!PAGE_META[name]) name = 'dashboard';
    if (!state.user) return;

    if (state.user.Role !== ROLE_ADMIN && (name === 'klasifikasi' || name === 'datasurat' || name === 'pengguna')) {
      toast('warn', 'Akses dibatasi', 'Halaman ini hanya tersedia untuk Administrator.');
      return;
    }

    state.currentPage = name;
    $$('.nav-item').forEach(function (n) { n.classList.toggle('is-active', n.getAttribute('data-page') === name); });
    $$('.page').forEach(function (p) { p.classList.toggle('is-active', p.id === 'page-' + name); });

    setText('#topbarTitle', PAGE_META[name][0]);
    setText('#topbarSubtitle', PAGE_META[name][1]);

    if (window.innerWidth <= 1024) closeSidebar();

    var loaders = {
      dashboard: loadDashboard,
      klasifikasi: loadKlasifikasi,
      datasurat: loadDataSurat,
      suratkeluar: loadSuratKeluar,
      suratmasuk: loadSuratMasuk,
      arsip: loadArsip,
      pengguna: loadPengguna,
      pengaturan: loadPengaturan
    };
    if (loaders[name]) loaders[name]();

    var content = $('#content');
    if (content) content.scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openSidebar() {
    $('#sidebar').classList.add('is-open');
    $('#sidebarOverlay').classList.add('is-visible');
  }

  function closeSidebar() {
    $('#sidebar').classList.remove('is-open');
    $('#sidebarOverlay').classList.remove('is-visible');
  }

  /* ==========================================================
   * 8. DASHBOARD
   * ========================================================== */

  function loadDashboard() {
    setText('#dashTahunLabel', state.tahun);
    return api('getDashboard', { tahun: state.tahun }, { loaderText: 'Memuat dashboard…' })
      .then(function (res) {
        setText('#statKeluar', res.stats.suratKeluar);
        setText('#statMasuk', res.stats.suratMasuk);
        setText('#statDisetujui', res.stats.disetujui);
        setText('#statMenunggu', res.stats.menunggu);
        setText('#statDitolakFoot', res.stats.ditolak + ' ditolak');
        setText('#statKeluarFoot', 'Sumber: upload & template');
        setText('#statMasukFoot', 'Tahun ' + res.tahun);
        setText('#belumCount', res.belumDitinjau.length);

        var badge = $('#navBadgeKeluar');
        if (badge) {
          badge.textContent = res.belumDitinjau.length;
          badge.classList.toggle('is-hidden', res.belumDitinjau.length === 0);
        }

        var alertBox = $('#kepsekAlert');
        if (state.user.Role === ROLE_KEPSEK) {
          show(alertBox);
          setText('#kepsekAlertText', res.belumDitinjau.length
            ? res.belumDitinjau.length + ' surat keluar menunggu persetujuan Anda. Silakan buka menu Surat Keluar untuk meninjau.'
            : 'Semua surat keluar sudah ditinjau. Tidak ada yang menunggu persetujuan.');
        } else {
          hide(alertBox);
        }

        renderBelumDitinjau(res.belumDitinjau);
        renderAktivitas(res.aktivitasTerbaru);
        drawChart(res.perKlasifikasi);
      })
      .catch(function (err) {
        toast('error', 'Gagal memuat dashboard', err.message);
      });
  }

  /* Menyegarkan badge notifikasi "belum ditinjau" tanpa memuat ulang seluruh dashboard. */
  function refreshNotif() {
    return api('getDashboard', { tahun: state.tahun }, { silent: true })
      .then(function (res) {
        var n = (res.belumDitinjau || []).length;
        var badge = $('#navBadgeKeluar');
        if (badge) { badge.textContent = n; badge.classList.toggle('is-hidden', n === 0); }
        var c = $('#belumCount');
        if (c) c.textContent = n;
      })
      .catch(function () {});
  }

  function renderBelumDitinjau(list) {
    var box = $('#listBelumDitinjau');
    if (!box) return;
    if (!list || !list.length) {
      box.innerHTML = '<div class="empty-mini">Tidak ada surat menunggu tinjauan.</div>';
      return;
    }
    box.innerHTML = list.map(function (r) {
      return '<div class="activity-item">' +
        '<span class="activity-ico jenis-keluar"><svg class="ico"><use href="#i-send"/></svg></span>' +
        '<div class="activity-body">' +
        '<strong>' + escapeHtml(r.NomorSurat) + '</strong>' +
        '<span>' + escapeHtml(truncate(r.Perihal, 70)) + '</span>' +
        '<div class="activity-meta">' + statusPill(r.Status) +
        '<span class="muted">' + escapeHtml(formatTanggal(r.TanggalSurat)) + '</span></div>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" data-goto-review="' + escapeHtml(r.ID) + '">' +
        '<svg class="ico"><use href="#i-shield"/></svg> Tinjau</button>' +
        '</div>';
    }).join('');
  }

  function renderAktivitas(list) {
    var box = $('#listAktivitas');
    if (!box) return;
    if (!list || !list.length) {
      box.innerHTML = '<div class="empty-mini">Belum ada aktivitas.</div>';
      return;
    }
    box.innerHTML = list.map(function (a) {
      var isMasuk = a.Jenis === 'Surat Masuk';
      return '<div class="activity-item">' +
        '<span class="activity-ico ' + (isMasuk ? 'jenis-masuk' : 'jenis-keluar') + '">' +
        '<svg class="ico"><use href="' + (isMasuk ? '#i-inbox' : '#i-send') + '"/></svg></span>' +
        '<div class="activity-body">' +
        '<strong>' + escapeHtml(a.NomorSurat) + '</strong>' +
        '<span>' + escapeHtml(truncate(a.Perihal, 80)) + '</span>' +
        '<div class="activity-meta">' + statusPill(a.Status) +
        '<span class="muted">' + escapeHtml(a.Pihak ? truncate(a.Pihak, 30) : '') + '</span>' +
        '<span class="muted">' + escapeHtml(a.Waktu || '') + '</span></div>' +
        '</div></div>';
    }).join('');
  }

  function roundRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawChart(map) {
    var canvas = $('#chartKlasifikasi');
    if (!canvas) return;
    state.lastChartData = map || {};
    var emptyEl = $('#chartEmpty');
    var entries = Object.keys(map || {}).map(function (k) { return { label: k, value: map[k] }; })
      .sort(function (a, b) { return b.value - a.value; })
      .slice(0, 7);

    if (!entries.length) {
      show(emptyEl);
      hide(canvas);
      return;
    }
    show(canvas);
    hide(emptyEl);

    var host = canvas.parentElement;
    var width = Math.max(320, host.clientWidth - 4);
    var height = 230;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';

    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    var css = getComputedStyle(document.documentElement);
    var primary = (css.getPropertyValue('--primary') || '#7bacdc').trim();
    var accent = (css.getPropertyValue('--accent') || '#2f6fa8').trim();
    var maxValue = Math.max.apply(null, entries.map(function (e) { return e.value; }).concat([1]));

    var labelWidth = Math.min(150, Math.max(96, width * 0.32));
    var gap = 14;
    var barHeight = Math.min(28, Math.max(14, (height - 16) / entries.length - gap));
    var availableWidth = Math.max(60, width - labelWidth - 66);

    entries.forEach(function (e, i) {
      var y = 8 + i * (barHeight + gap);
      ctx.font = '600 12px Montserrat, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#5b6b7c';
      ctx.fillText(truncate(e.label, Math.floor(labelWidth / 7)), labelWidth - 10, y + barHeight / 2);

      ctx.fillStyle = 'rgba(16,42,67,0.07)';
      roundRect(ctx, labelWidth, y, availableWidth, barHeight, barHeight / 2);
      ctx.fill();

      var barWidth = Math.max(8, availableWidth * (e.value / maxValue));
      var grad = ctx.createLinearGradient(labelWidth, 0, labelWidth + barWidth, 0);
      grad.addColorStop(0, primary);
      grad.addColorStop(1, accent);
      ctx.fillStyle = grad;
      roundRect(ctx, labelWidth, y, barWidth, barHeight, barHeight / 2);
      ctx.fill();

      ctx.fillStyle = '#243b53';
      ctx.textAlign = 'left';
      ctx.fillText(String(e.value), labelWidth + barWidth + 8, y + barHeight / 2);
    });
  }

  /* ==========================================================
   * 9. KLASIFIKASI SURAT
   * ========================================================== */

  function klasifikasiCache() { return state.klasifikasi || []; }

  function loadKlasifikasi() {
    var kw = String($('#searchKlasifikasi').value || '').toLowerCase();
    return api('getKlasifikasi', { tahun: '' }, { loaderText: 'Memuat klasifikasi…' })
      .then(function (res) {
        state.klasifikasi = res.klasifikasi || [];
        renderKlasifikasiTable(kw);
        renderKlasifikasiSelects();
        renderFormatLabel(res.nextKode);
      })
      .catch(function (err) { toast('error', 'Gagal memuat klasifikasi', err.message); });
  }

  function renderFormatLabel(nextKode) {
    var s = state.settings || {};
    var format = s.formatNomor || '{KODE}.{URUT}/{SINGKATAN}/{ROMAWI}/{TAHUN}';
    var contoh = format
      .replace('{KODE}', nextKode || '001')
      .replace('{URUT}', '001')
      .replace('{SINGKATAN}', s.instansiSingkatan || 'SMP-IHB')
      .replace('{ROMAWI}', BULAN_ROMAWI[new Date().getMonth()])
      .replace('{TAHUN}', state.tahun);
    setText('#formatNomorLabel', contoh);
  }

  function renderKlasifikasiTable(keyword) {
    var tbody = $('#tblKlasifikasi tbody');
    if (!tbody) return;
    var list = klasifikasiCache().filter(function (k) {
      if (!keyword) return true;
      return (String(k.Kode) + ' ' + String(k.Nama) + ' ' + String(k.Deskripsi)).toLowerCase().indexOf(keyword) !== -1;
    });
    list.sort(function (a, b) { return String(a.Kode).localeCompare(String(b.Kode)); });

    if (!list.length) {
      tbody.innerHTML = '';
      show($('#emptyKlasifikasi'));
      return;
    }
    hide($('#emptyKlasifikasi'));
    tbody.innerHTML = list.map(function (k) {
      return '<tr>' +
        '<td><span class="chip chip-primary">' + escapeHtml(k.Kode) + '</span></td>' +
        '<td><strong>' + escapeHtml(k.Nama) + '</strong></td>' +
        '<td class="muted">' + escapeHtml(k.Deskripsi || '-') + '</td>' +
        '<td class="col-center"><div class="row-actions">' +
        '<button type="button" class="icon-btn" title="Edit" data-edit-klasifikasi="' + escapeHtml(k.ID) + '"><svg class="ico"><use href="#i-edit"/></svg></button>' +
        '<button type="button" class="icon-btn" title="Hapus" data-del-klasifikasi="' + escapeHtml(k.ID) + '"><svg class="ico"><use href="#i-trash"/></svg></button>' +
        '</div></td></tr>';
    }).join('');
  }

  function renderKlasifikasiSelects() {
    var sel = $('#skKlasifikasi');
    if (!sel) return;
    var current = sel.value;
    var html = '<option value="">— Pilih Klasifikasi —</option>';
    klasifikasiCache().forEach(function (k) {
      html += '<option value="' + escapeHtml(k.Kode) + '" data-nama="' + escapeHtml(k.Nama) + '">' +
        escapeHtml(k.Kode) + ' — ' + escapeHtml(k.Nama) + '</option>';
    });
    sel.innerHTML = html;
    if (current) sel.value = current;
  }

  function openKlasifikasiModal(id) {
    var form = $('#formKlasifikasi');
    form.reset();
    $('#klId').value = '';
    renderYearOptions($('#klTahun'), state.tahun);
    setText('#klasifikasiTitle', 'Tambah Klasifikasi');

    if (id) {
      var data = klasifikasiCache().filter(function (k) { return String(k.ID) === String(id); })[0];
      if (data) {
        $('#klId').value = data.ID;
        $('#klKode').value = data.Kode;
        $('#klNama').value = data.Nama;
        $('#klDeskripsi').value = data.Deskripsi || '';
        $('#klTahun').value = data.Tahun || state.tahun;
        setText('#klasifikasiTitle', 'Edit Klasifikasi');
      }
    }
    openModal('#modalKlasifikasi');
    setTimeout(function () { $('#klNama').focus(); }, 120);
  }

  function submitKlasifikasi(e) {
    e.preventDefault();
    api('saveKlasifikasi', {
      ID: $('#klId').value,
      Kode: $('#klKode').value,
      Nama: $('#klNama').value,
      Deskripsi: $('#klDeskripsi').value,
      Tahun: $('#klTahun').value
    }, { loaderText: 'Menyimpan klasifikasi…' })
      .then(function (res) {
        closeModal('#modalKlasifikasi');
        toast('success', 'Berhasil', res.message);
        loadKlasifikasi();
      })
      .catch(function (err) { toast('error', 'Gagal menyimpan', err.message); });
  }

  function deleteKlasifikasi(id) {
    var data = klasifikasiCache().filter(function (k) { return String(k.ID) === String(id); })[0];
    confirmAction('Hapus Klasifikasi',
      'Klasifikasi "' + (data ? data.Nama : '') + '" akan dihapus permanen. Lanjutkan?', function () {
        api('deleteKlasifikasi', { ID: id }, { loaderText: 'Menghapus…' })
          .then(function (res) {
            toast('success', 'Terhapus', res.message);
            loadKlasifikasi();
          })
          .catch(function (err) { toast('error', 'Gagal menghapus', err.message); });
      });
  }

  /* ==========================================================
   * 10. DATA SURAT (MASTER TEMPLATE)
   * ========================================================== */

  function loadDataSurat() {
    return api('getDataSurat', {}, { loaderText: 'Memuat data surat…' })
      .then(function (res) {
        var d = res.dataSurat || {};
        state.dataSurat = d;
        state.settings = res.settings || state.settings;
        $('#dsNamaKepsek').value = d.NamaKepsek || '';
        $('#dsNIKKepsek').value = d.NIKKepsek || '';
        $('#dsJabatan').value = d.JabatanKepsek || 'Kepala Sekolah';
        $('#dsInstansi').value = d.NamaInstansi || '';
        $('#dsSingkatan').value = d.SingkatanInstansi || '';
        $('#dsAlamat').value = d.AlamatInstansi || '';
        $('#dsTelepon').value = d.Telepon || '';
        $('#dsEmail').value = d.Email || '';
        $('#dsWebsite').value = d.Website || '';

        setImage('#prevTtd', driveImage(d.TtdUrl || d.StempelUrl, d.TtdId || d.StempelId, 500));
        setImage('#prevKop', driveImage(d.KopUrl, d.KopId, 900));
      })
      .catch(function (err) { toast('error', 'Gagal memuat data surat', err.message); });
  }

  function setImage(sel, url) {
    var img = $(sel);
    if (!img) return;
    if (url) {
      img.src = url;
      img.style.display = '';
    } else {
      img.removeAttribute('src');
      img.style.display = 'none';
    }
  }

  function bindDataSuratUpload(inputSel, key) {
    var input = $(inputSel);
    if (!input) return;
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      readFileAsBase64(file, function (data) {
        if (!data) return;
        state.dsFiles[key] = data;
        var preview = { ttd: '#prevTtd', kop: '#prevKop' }[key];
        var img = $(preview);
        if (img) {
          img.src = 'data:' + data.mimeType + ';base64,' + data.dataBase64;
          img.style.display = '';
        }
        toast('info', 'Gambar dipilih', data.fileName + ' — jangan lupa simpan.');
      }, function (msg) { toast('error', 'File ditolak', msg); });
    });
  }

  function uploadDataSuratImage(key, fileData) {
    if (!fileData) return Promise.resolve(null);
    return api('uploadFile', {
      dataBase64: fileData.dataBase64,
      fileName: 'DS-' + key.toUpperCase() + '-' + slugify(state.settings.instansiSingkatan || 'INSTANSI') + '-' + Date.now() + '.png',
      mimeType: fileData.mimeType,
      kategori: 'DataSurat'
    }, { silent: true }).then(function (res) { return res.file; });
  }

  function submitDataSurat(e) {
    e.preventDefault();
    var btn = $('#btnSimpanDataSurat');
    btn.disabled = true;

    Promise.all([
      uploadDataSuratImage('ttd', state.dsFiles.ttd),
      uploadDataSuratImage('kop', state.dsFiles.kop)
    ]).then(function (files) {
      var payload = {
        NamaKepsek: $('#dsNamaKepsek').value,
        NIKKepsek: $('#dsNIKKepsek').value,
        JabatanKepsek: $('#dsJabatan').value,
        NamaInstansi: $('#dsInstansi').value,
        SingkatanInstansi: $('#dsSingkatan').value,
        AlamatInstansi: $('#dsAlamat').value,
        Telepon: $('#dsTelepon').value,
        Email: $('#dsEmail').value,
        Website: $('#dsWebsite').value
      };
      if (files[0]) { payload.TtdId = files[0].id; payload.TtdUrl = files[0].url; }
      if (files[1]) { payload.KopId = files[1].id; payload.KopUrl = files[1].url; }

      return api('saveDataSurat', payload, { loaderText: 'Menyimpan data surat…' });
    })
      .then(function (res) {
        state.dsFiles = { ttd: null, kop: null };
        toast('success', 'Tersimpan', res.message);
        return api('getSettings', {}, { silent: true });
      })
      .then(function (res) {
        if (res && res.settings) {
          state.settings = res.settings;
          lsSet('settings', state.settings);
          applyTheme(state.settings);
          applyBranding(state.settings);
          renderYearPills();
        }
        return loadDataSurat();
      })
      .catch(function (err) { toast('error', 'Gagal menyimpan', err.message); })
      .finally(function () { btn.disabled = false; });
  }

  /* ==========================================================
   * 11. SURAT KELUAR
   * ========================================================== */

  function setMode(mode) {
    state.mode = mode;
    $$('#modeSwitch .segmented-item').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-mode') === mode);
    });
    var isTemplate = mode === 'template';
    $('#skIsiWrap').classList.toggle('is-hidden', !isTemplate);
    $('#skFileWrap').classList.toggle('is-hidden', isTemplate);
    /* Mode template hanya mengunduh template Word (tidak masuk daftar antrian);
       mode upload menyimpan surat jadi ke daftar untuk ditinjau. */
    var btnSave = $('#btnSimpanSuratKeluar');
    var btnWord = $('#btnSimpanDownloadWord');
    if (btnSave) btnSave.classList.toggle('is-hidden', isTemplate);
    if (btnWord) btnWord.classList.toggle('is-hidden', !isTemplate);
  }

  function loadSuratKeluar() {
    return Promise.all([
      state.klasifikasi.length ? Promise.resolve(null) : api('getKlasifikasi', {}, { silent: true }),
      api('getSuratKeluar', {
        tahun: state.tahun,
        status: $('#filterStatusSK').value,
        q: $('#searchSuratKeluar').value
      }, { loaderText: 'Memuat surat keluar…' })
    ]).then(function (res) {
      if (res[0] && res[0].klasifikasi) {
        state.klasifikasi = res[0].klasifikasi;
        renderKlasifikasiSelects();
      }
      state.suratKeluar = res[1].suratKeluar || [];
      renderSuratKeluarTable();
      refreshNomorPreview();
      if (!$('#skTanggal').value) $('#skTanggal').value = todayISO();
    })
      .catch(function (err) { toast('error', 'Gagal memuat surat keluar', err.message); });
  }

  function refreshNomorPreview() {
    var kode = $('#skKlasifikasi').value;
    if (!kode) { setText('#skNomorPreview', '—'); return; }
    api('previewNomorSurat', {
      tahun: state.tahun,
      klasifikasiKode: kode,
      tanggalSurat: $('#skTanggal').value || todayISO()
    }, { silent: true })
      .then(function (res) { setText('#skNomorPreview', res.nomorSurat); })
      .catch(function () { setText('#skNomorPreview', 'Tidak tersedia'); });
  }

  function renderSuratKeluarTable() {
    var tbody = $('#tblSuratKeluar tbody');
    if (!tbody) return;
    var list = state.suratKeluar || [];
    if (!list.length) {
      tbody.innerHTML = '';
      show($('#emptySuratKeluar'));
      return;
    }
    hide($('#emptySuratKeluar'));
    var isAdmin = state.user.Role === ROLE_ADMIN;

    tbody.innerHTML = list.map(function (r) {
      var actions = '<div class="row-actions">';
      if (r.NamaFile) {
        actions += '<button type="button" class="icon-btn" title="Pratinjau" data-preview="' + escapeHtml(r.FileId) + '" data-name="' + escapeHtml(r.NamaFile) + '"><svg class="ico"><use href="#i-eye"/></svg></button>';
        actions += '<a class="icon-btn" title="Download" href="' + escapeHtml(r.FileUrl) + '" target="_blank" rel="noopener"><svg class="ico"><use href="#i-download"/></svg></a>';
      }
      actions += '<button type="button" class="icon-btn" title="Download Word" data-word="' + escapeHtml(r.ID) + '"><svg class="ico"><use href="#i-word"/></svg></button>';
      if (isAdmin) {
        actions += '<button type="button" class="icon-btn" title="Hapus" data-del-sk="' + escapeHtml(r.ID) + '"><svg class="ico"><use href="#i-trash"/></svg></button>';
      } else {
        actions += '<button type="button" class="icon-btn" title="Tinjau" data-review="' + escapeHtml(r.ID) + '"><svg class="ico"><use href="#i-shield"/></svg></button>';
      }
      actions += '</div>';

      return '<tr>' +
        '<td><strong class="nowrap">' + escapeHtml(r.NomorSurat) + '</strong>' +
        '<div class="muted">' + escapeHtml(r.KlasifikasiNama || '') + '</div></td>' +
        '<td>' + escapeHtml(r.Perihal) + '<div class="muted">' + escapeHtml(r.Tujuan || '') + '</div></td>' +
        '<td class="nowrap">' + escapeHtml(formatTanggal(r.TanggalSurat)) + '</td>' +
        '<td><span class="chip chip-soft">' + escapeHtml(r.Sumber || '-') + '</span></td>' +
        '<td class="col-center">' + statusPill(r.Status) + '</td>' +
        '<td class="col-center">' + actions + '</td></tr>';
    }).join('');
  }

  function collectSuratKeluarForm() {
    var sel = $('#skKlasifikasi');
    var opt = sel.options[sel.selectedIndex];
    return {
      tahun: state.tahun,
      klasifikasiKode: sel.value,
      klasifikasiNama: opt ? (opt.getAttribute('data-nama') || '') : '',
      tanggalSurat: $('#skTanggal').value || todayISO(),
      perihal: $('#skPerihal').value,
      tujuan: $('#skTujuan').value,
      sifat: $('#skSifat').value,
      lampiran: $('#skLampiran').value,
      ukuranKertas: ($('#skUkuran') && $('#skUkuran').value) || 'A4',
      isiSurat: $('#skIsi').value,
      user: state.user ? state.user.Username : 'Administrasi'
    };
  }

  function validateSuratKeluar(payload) {
    if (!payload.klasifikasiKode) { toast('warn', 'Data belum lengkap', 'Pilih klasifikasi surat terlebih dahulu.'); return false; }
    if (!String(payload.perihal || '').trim()) { toast('warn', 'Data belum lengkap', 'Perihal surat wajib diisi.'); return false; }
    if (!state.tempFiles.sk) {
      toast('warn', 'File belum dipilih', 'Unggah file surat jadi terlebih dahulu.');
      return false;
    }
    return true;
  }

  function resetSuratKeluarForm() {
    $('#skPerihal').value = '';
    $('#skTujuan').value = '';
    $('#skLampiran').value = '';
    $('#skIsi').value = '';
    $('#skFile').value = '';
    state.tempFiles.sk = null;
    hide($('#skFileInfo'));
    setText('#skNomorPreview', '—');
    refreshNomorPreview();
  }

  function submitSuratKeluar() {
    var payload = collectSuratKeluarForm();
    if (!validateSuratKeluar(payload)) return;

    var btn = $('#btnSimpanSuratKeluar');
    btn.disabled = true;
    payload.file = state.tempFiles.sk;

    api('saveSuratKeluarManual', payload, { loaderText: 'Mengunggah & menyimpan surat…' })
      .then(function (res) {
        toast('success', 'Berhasil', res.message);
        resetSuratKeluarForm();
        loadSuratKeluar();
        refreshNotif();
      })
      .catch(function (err) { toast('error', 'Gagal menyimpan', err.message); })
      .finally(function () { btn.disabled = false; });
  }

  /* Ambil nomor surat berikutnya (hanya pratinjau, tidak memakai nomor). */
  function resolvePreviewNomor() {
    var kode = $('#skKlasifikasi').value;
    if (!kode) return Promise.resolve('');
    return api('previewNomorSurat', {
      tahun: state.tahun,
      klasifikasiKode: kode,
      tanggalSurat: $('#skTanggal').value || todayISO()
    }, { silent: true })
      .then(function (res) { return res.nomorSurat || ''; })
      .catch(function () { return ''; });
  }

  /* Mode Generate Template: murni membuat berkas Word untuk diedit, TIDAK
     menyimpan ke daftar antrian surat. Administrator mengunggah kembali hasil
     akhirnya melalui mode "Upload Manual" agar dapat ditinjau. */
  function submitAndDownloadWord() {
    var payload = collectSuratKeluarForm();
    if (!payload.klasifikasiKode) { toast('warn', 'Data belum lengkap', 'Pilih klasifikasi surat terlebih dahulu.'); return; }
    if (!String(payload.perihal || '').trim()) { toast('warn', 'Data belum lengkap', 'Perihal surat wajib diisi.'); return; }

    var btn = $('#btnSimpanDownloadWord');
    btn.disabled = true;
    loader(true, 'Menyiapkan template surat…');

    resolvePreviewNomor()
      .then(function (nomor) {
        return getTemplateAssets().then(function (assets) {
          downloadWord({
            NomorSurat: nomor || '(nomor belum dibuat)',
            TanggalSurat: payload.tanggalSurat,
            Perihal: payload.perihal,
            Tujuan: payload.tujuan,
            Lampiran: payload.lampiran,
            IsiSurat: payload.isiSurat,
            UkuranKertas: payload.ukuranKertas
          }, assets);
          toast('success', 'Template diunduh', 'Edit dokumen Word, lalu unggah kembali melalui mode "Upload Manual".');
        });
      })
      .catch(function (err) { toast('error', 'Gagal membuat template', err.message); })
      .finally(function () { loader(false); btn.disabled = false; });
  }

  function openReview(id) {
    var rec = (state.suratKeluar || []).filter(function (r) { return String(r.ID) === String(id); })[0];
    if (!rec) { toast('error', 'Data tidak ditemukan', ''); return; }
    state.reviewID = id;

    setText('#reviewNomor', rec.NomorSurat);
    setText('#reviewPerihal', rec.Perihal || '-');
    setText('#reviewTujuan', rec.Tujuan || '-');
    setText('#reviewTanggal', formatTanggalLengkap(rec.TanggalSurat));
    setText('#reviewStatus', rec.Status || '-');

    var catatanLama = $('#reviewCatatanRow');
    if (rec.CatatanTinjauan) {
      setText('#reviewCatatanLama', rec.CatatanTinjauan);
      show(catatanLama);
    } else {
      hide(catatanLama);
    }

    var isiWrap = $('#reviewIsiWrap');
    if (rec.IsiSurat) {
      $('#reviewIsi').textContent = rec.IsiSurat;
      show(isiWrap);
    } else {
      hide(isiWrap);
    }
    $('#reviewCatatan').value = '';

    openModal('#modalReview');
  }

  function doReview(status) {
    if (!state.reviewID) return;
    var btn = status === 'Disetujui' ? $('#btnSetujui') : $('#btnTolak');
    btn.disabled = true;
    api('reviewSuratKeluar', {
      ID: state.reviewID,
      status: status,
      catatan: $('#reviewCatatan').value,
      oleh: state.user.Nama || state.user.Username
    }, { loaderText: 'Menyimpan tinjauan…' })
      .then(function (res) {
        closeModal('#modalReview');
        toast('success', 'Tinjauan tersimpan', res.message);
        loadSuratKeluar();
        if (state.currentPage === 'dashboard') { loadDashboard(); } else { refreshNotif(); }
      })
      .catch(function (err) { toast('error', 'Gagal menyimpan tinjauan', err.message); })
      .finally(function () { btn.disabled = false; });
  }

  function deleteSuratKeluar(id) {
    confirmAction('Hapus Surat Keluar', 'Surat ini beserta berkasnya akan dihapus permanen. Lanjutkan?', function () {
      api('deleteSuratKeluar', { ID: id }, { loaderText: 'Menghapus surat…' })
        .then(function (res) {
          toast('success', 'Terhapus', res.message);
          loadSuratKeluar();
          if (state.currentPage === 'dashboard') { loadDashboard(); } else { refreshNotif(); }
        })
        .catch(function (err) { toast('error', 'Gagal menghapus', err.message); });
    });
  }

  /* ==========================================================
   * 12. GENERATOR DOKUMEN WORD (.doc)
   * ========================================================== */

  function getTemplateAssets() {
    return api('getTemplateAssets', {}, { silent: true });
  }

  function buildWordHtml(rec, assets) {
    var ds = assets.dataSurat || {};
    var st = assets.settings || state.settings || {};
    var images = assets.images || {};
    var paper = PAPER[String(rec.UkuranKertas || 'A4').toUpperCase()] || PAPER.A4;

    var kopHtml = images.kop
      ? '<div class="kop"><img src="' + images.kop + '" alt="Kop Surat" ' +
        'style="width:' + paper.kopW + 'cm;height:' + paper.kopH + 'cm;"/></div>'
      : '<div class="kop-fallback"><h3>' + escapeHtml(ds.NamaInstansi || st.instansiNama || '') + '</h3>' +
        '<p>' + escapeHtml(ds.AlamatInstansi || '') + '</p></div>';

    var paragraphs = String(rec.IsiSurat || '').split(/\r?\n/).map(function (line) {
      return '<p>' + (line.trim() ? escapeHtml(line) : '&nbsp;') + '</p>';
    }).join('');

    if (!String(rec.IsiSurat || '').trim()) {
      paragraphs = '<p>Sehubungan dengan hal tersebut di atas, kami mengharapkan kehadiran/partisipasi ' +
        'Bapak/Ibu/Saudara pada kegiatan yang akan dilaksanakan.</p>' +
        '<p>Demikian surat ini kami sampaikan, atas perhatian dan kerja samanya kami ucapkan terima kasih.</p>';
    }

    var ttdHtml = images.ttd
      ? '<div class="ttd-space"><img src="' + images.ttd + '" alt="Tanda Tangan &amp; Stempel" ' +
        'style="width:' + paper.ttdW + 'cm;height:' + paper.ttdH + 'cm;"/></div>'
      : '<div class="ttd-space"></div>';

    return '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
      'xmlns:w="urn:schemas-microsoft-com:office:word" ' +
      'xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"><title>' + escapeHtml(rec.NomorSurat) + '</title>' +
      '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom>' +
      '<w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->' +
      '<style>' +
      '@page Section1 { size: ' + paper.size + '; margin: 2.0cm 2.0cm 2.0cm 2.0cm; mso-page-orientation: portrait; }' +
      'div.Section1 { page: Section1; }' +
      'body { font-family: "Times New Roman", Times, serif; font-size: 12pt; line-height: 1.4; color: #000; }' +
      'p { margin: 0; }' +
      '.kop { text-align: center; margin: 0; }' +
      '.kop img { width: ' + paper.kopW + 'cm; height: ' + paper.kopH + 'cm; }' +
      '.kop-fallback { text-align: center; border-bottom: 2pt solid #000; padding-bottom: 6pt; margin-bottom: 12pt; }' +
      '.kop-fallback h3 { margin: 0; font-size: 16pt; text-transform: uppercase; }' +
      '.kop-fallback p { margin: 2pt 0 0; font-size: 10pt; }' +
      '.meta { width: 100%; border-collapse: collapse; margin: 12pt 0 0; font-size: 12pt; }' +
      '.meta td { vertical-align: top; padding: 0; line-height: 1.45; }' +
      '.meta .lbl { width: 2.5cm; }' +
      '.meta .sep { width: 0.3cm; }' +
      '.meta .tanggal { text-align: right; }' +
      '.judul { text-align: center; font-weight: bold; text-transform: uppercase; text-decoration: underline; ' +
      'margin: 14pt 0 2pt; letter-spacing: .5pt; }' +
      '.nomor { text-align: center; margin: 0 0 16pt; }' +
      '.kepada { margin: 0 0 14pt; line-height: 1.45; }' +
      '.isi p { margin: 0 0 9pt; text-align: justify; line-height: 1.45; }' +
      '.ttd-wrap { width: 100%; border-collapse: collapse; margin-top: 10pt; }' +
      '.ttd-wrap .left { width: 55%; }' +
      '.ttd-wrap .right { width: 45%; text-align: left; line-height: 1.45; }' +
      '.ttd-space { height: ' + paper.ttdH + 'cm; margin: 4pt 0; }' +
      '.ttd-space img { width: ' + paper.ttdW + 'cm; height: ' + paper.ttdH + 'cm; }' +
      '.nama { font-weight: bold; text-decoration: underline; margin: 0; }' +
      '.nip { margin: 0; }' +
      '.tembusan { margin-top: 18pt; font-size: 11pt; }' +
      '.tembusan .t { font-weight: bold; text-decoration: underline; margin: 0 0 3pt; }' +
      '.tembusan p { margin: 0; line-height: 1.4; }' +
      '</style></head><body><div class="Section1">' +
      kopHtml +
      '<table class="meta"><tr>' +
      '<td class="lbl">Nomor</td><td class="sep">:</td><td>' + escapeHtml(rec.NomorSurat) + '</td>' +
      '<td class="tanggal">' + escapeHtml(formatTanggalLengkap(rec.TanggalSurat)) + '</td>' +
      '</tr><tr>' +
      '<td class="lbl">Lampiran</td><td class="sep">:</td><td>' + escapeHtml(rec.Lampiran || '-') + '</td><td></td>' +
      '</tr><tr>' +
      '<td class="lbl">Perihal</td><td class="sep">:</td><td><b>' + escapeHtml(rec.Perihal || '-') + '</b></td><td></td>' +
      '</tr></table>' +
      '<p class="judul">' + escapeHtml(rec.Perihal || 'Surat Resmi') + '</p>' +
      '<div class="kepada">Kepada Yth.<br/><b>' + escapeHtml(rec.Tujuan || 'Bapak/Ibu/Saudara') + '</b><br/>di Tempat</div>' +
      '<div class="isi">' +
      '<p>Assalamu\'alaikum Warahmatullahi Wabarakatuh,</p>' +
      paragraphs +
      '</div>' +
      '<table class="ttd-wrap"><tr>' +
      '<td class="left">&nbsp;</td>' +
      '<td class="right">' +
      escapeHtml(st.instansiNama || ds.NamaInstansi || '') + ', ' + escapeHtml(formatTanggalLengkap(rec.TanggalSurat)) + '<br/>' +
      escapeHtml(ds.JabatanKepsek || st.kepsekJabatan || 'Kepala Sekolah') + ',' +
      ttdHtml +
      '<p class="nama">' + escapeHtml(ds.NamaKepsek || '................................') + '</p>' +
      '<p class="nip">' + escapeHtml(ds.NIKKepsek || '') + '</p>' +
      '</td></tr></table>' +
      '<div class="tembusan"><p class="t">Tembusan:</p><p>1. Arsip</p></div>' +
      '</div></body></html>';
  }

  function downloadWord(rec, assets) {
    var html = buildWordHtml(rec, assets);
    var fileName = 'Surat-' + slugify(rec.NomorSurat, 'keluar') + '.doc';
    var blob = new Blob(['\ufeff' + html], { type: 'application/msword;charset=utf-8' });
    downloadBlob(blob, fileName);
  }

  function generateWordFromRecord(rec) {
    return getTemplateAssets().then(function (assets) {
      downloadWord(rec, assets);
      toast('info', 'Dokumen Word diunduh', 'Buka file dengan Microsoft Word untuk mengedit isi surat.');
      return true;
    });
  }

  /* ==========================================================
   * 13. SURAT MASUK
   * ========================================================== */

  function loadSuratMasuk() {
    return api('getSuratMasuk', {
      tahun: state.tahun,
      q: $('#searchSuratMasuk').value
    }, { loaderText: 'Memuat surat masuk…' })
      .then(function (res) {
        state.suratMasuk = res.suratMasuk || [];
        renderSuratMasukTable();
        if (!$('#smTanggalSurat').value) $('#smTanggalSurat').value = todayISO();
        if (!$('#smTanggalTerima').value) $('#smTanggalTerima').value = todayISO();
      })
      .catch(function (err) { toast('error', 'Gagal memuat surat masuk', err.message); });
  }

  function renderSuratMasukTable() {
    var tbody = $('#tblSuratMasuk tbody');
    if (!tbody) return;
    var list = state.suratMasuk || [];
    if (!list.length) {
      tbody.innerHTML = '';
      show($('#emptySuratMasuk'));
      return;
    }
    hide($('#emptySuratMasuk'));
    var isAdmin = state.user.Role === ROLE_ADMIN;

    tbody.innerHTML = list.map(function (r) {
      var berkas = r.NamaFile
        ? '<div class="row-actions">' +
        '<button type="button" class="icon-btn" title="Pratinjau" data-preview="' + escapeHtml(r.FileId) + '" data-name="' + escapeHtml(r.NamaFile) + '"><svg class="ico"><use href="#i-eye"/></svg></button>' +
        '<a class="icon-btn" title="Download" href="' + escapeHtml(r.FileUrl) + '" target="_blank" rel="noopener"><svg class="ico"><use href="#i-download"/></svg></a>' +
        '</div>'
        : '<span class="muted">Tidak ada berkas</span>';

      var aksi = '<div class="row-actions">' +
        (isAdmin ? '<button type="button" class="icon-btn" title="Hapus" data-del-sm="' + escapeHtml(r.ID) + '"><svg class="ico"><use href="#i-trash"/></svg></button>' : '<span class="muted">—</span>') +
        '</div>';

      return '<tr>' +
        '<td><strong class="nowrap">' + escapeHtml(r.NomorSurat) + '</strong>' +
        '<div class="muted">' + escapeHtml(r.Sifat || 'Biasa') + '</div></td>' +
        '<td>' + escapeHtml(r.Pengirim || '-') + '</td>' +
        '<td>' + escapeHtml(r.Perihal) + '<div class="muted">' + escapeHtml(truncate(r.Keterangan || '', 60)) + '</div></td>' +
        '<td class="nowrap">' + escapeHtml(formatTanggal(r.TanggalTerima || r.TanggalSurat)) + '</td>' +
        '<td class="col-center">' + berkas + '</td>' +
        '<td class="col-center">' + aksi + '</td></tr>';
    }).join('');
  }

  function submitSuratMasuk(e) {
    e.preventDefault();
    var payload = {
      tahun: state.tahun,
      nomorSurat: $('#smNomor').value,
      pengirim: $('#smPengirim').value,
      tanggalSurat: $('#smTanggalSurat').value || todayISO(),
      tanggalTerima: $('#smTanggalTerima').value || todayISO(),
      perihal: $('#smPerihal').value,
      sifat: $('#smSifat').value,
      lampiran: $('#smLampiran').value,
      keterangan: $('#smKeterangan').value,
      user: state.user ? state.user.Username : 'Administrasi'
    };
    if (!String(payload.nomorSurat).trim()) { toast('warn', 'Data belum lengkap', 'Nomor surat asal wajib diisi.'); return; }
    if (!String(payload.perihal).trim()) { toast('warn', 'Data belum lengkap', 'Perihal surat wajib diisi.'); return; }
    if (state.tempFiles.sm) payload.file = state.tempFiles.sm;

    api('saveSuratMasuk', payload, { loaderText: 'Menyimpan surat masuk…' })
      .then(function (res) {
        toast('success', 'Berhasil', res.message);
        $('#formSuratMasuk').reset();
        state.tempFiles.sm = null;
        hide($('#smFileInfo'));
        $('#smTanggalSurat').value = todayISO();
        $('#smTanggalTerima').value = todayISO();
        loadSuratMasuk();
      })
      .catch(function (err) { toast('error', 'Gagal menyimpan', err.message); });
  }

  function deleteSuratMasuk(id) {
    confirmAction('Hapus Surat Masuk', 'Data surat masuk beserta berkasnya akan dihapus permanen. Lanjutkan?', function () {
      api('deleteSuratMasuk', { ID: id }, { loaderText: 'Menghapus surat…' })
        .then(function (res) {
          toast('success', 'Terhapus', res.message);
          loadSuratMasuk();
        })
        .catch(function (err) { toast('error', 'Gagal menghapus', err.message); });
    });
  }

  /* ==========================================================
   * 14. ARSIP & EXPORT CSV
   * ========================================================== */

  function loadArsip() {
    return api('getArsip', {
      tahun: state.tahun,
      jenis: $('#arsipJenis').value,
      status: $('#arsipStatus').value,
      q: $('#searchArsip').value
    }, { loaderText: 'Memuat arsip…' })
      .then(function (res) {
        state.arsip = res.arsip || [];
        setText('#arsipInfo', res.arsip.length + ' data');
        renderArsipTable();
      })
      .catch(function (err) { toast('error', 'Gagal memuat arsip', err.message); });
  }

  function renderArsipTable() {
    var tbody = $('#tblArsip tbody');
    if (!tbody) return;
    var list = state.arsip || [];
    if (!list.length) {
      tbody.innerHTML = '';
      show($('#emptyArsip'));
      return;
    }
    hide($('#emptyArsip'));
    tbody.innerHTML = list.map(function (r) {
      var isKeluar = r.Jenis === 'Surat Keluar';
      var berkas = r.NamaFile
        ? '<div class="row-actions">' +
        '<button type="button" class="icon-btn" title="Pratinjau" data-preview="' + escapeHtml(r.FileId) + '" data-name="' + escapeHtml(r.NamaFile) + '"><svg class="ico"><use href="#i-eye"/></svg></button>' +
        '<a class="icon-btn" title="Download" href="' + escapeHtml(r.FileUrl) + '" target="_blank" rel="noopener"><svg class="ico"><use href="#i-download"/></svg></a>' +
        (isKeluar ? '<button type="button" class="icon-btn" title="Word" data-word="' + escapeHtml(r.ID) + '"><svg class="ico"><use href="#i-word"/></svg></button>' : '') +
        '</div>'
        : '<span class="muted">—</span>';

      return '<tr>' +
        '<td class="col-center"><span class="chip ' + (isKeluar ? 'chip-primary' : 'chip-success') + '">' +
        escapeHtml(isKeluar ? 'Keluar' : 'Masuk') + '</span></td>' +
        '<td><strong class="nowrap">' + escapeHtml(r.NomorSurat) + '</strong></td>' +
        '<td>' + escapeHtml(r.Perihal) + '<div class="muted">' + escapeHtml(r.Klasifikasi || '') + '</div></td>' +
        '<td>' + escapeHtml(r.Pihak || '-') + '</td>' +
        '<td class="nowrap">' + escapeHtml(formatTanggal(r.Tanggal)) + '</td>' +
        '<td class="col-center">' + statusPill(r.Status) + '</td>' +
        '<td class="col-center">' + berkas + '</td></tr>';
    }).join('');
  }

  function csvCell(value) {
    return '"' + String(value === undefined || value === null ? '' : value).replace(/"/g, '""') + '"';
  }

  function exportDataCsv() {
    api('exportData', { tahun: state.tahun }, { loaderText: 'Menyiapkan file export…' })
      .then(function (res) {
        var lines = [];
        lines.push(['REKAPITULASI PERSURATAN', res.settings.instansiNama || ''].map(csvCell).join(';'));
        lines.push(['TAHUN', res.tahun].map(csvCell).join(';'));
        lines.push('');
        lines.push(['--- SURAT KELUAR ---'].map(csvCell).join(';'));
        lines.push(['No', 'Nomor Surat', 'Tanggal', 'Klasifikasi', 'Perihal', 'Tujuan', 'Sifat', 'Lampiran', 'Sumber', 'Status', 'Ditinjau Oleh', 'Ditinjau Pada', 'Berkas']
          .map(csvCell).join(';'));
        (res.suratKeluar || []).forEach(function (r, i) {
          lines.push([i + 1, r.NomorSurat, r.TanggalSurat, r.KlasifikasiNama, r.Perihal, r.Tujuan,
            r.Sifat, r.Lampiran, r.Sumber, r.Status, r.DitinjauOleh, r.DitinjauPada, r.NamaFile]
            .map(csvCell).join(';'));
        });
        lines.push('');
        lines.push(['--- SURAT MASUK ---'].map(csvCell).join(';'));
        lines.push(['No', 'Nomor Surat', 'Tanggal Surat', 'Tanggal Terima', 'Pengirim', 'Perihal', 'Sifat', 'Lampiran', 'Keterangan', 'Berkas']
          .map(csvCell).join(';'));
        (res.suratMasuk || []).forEach(function (r, i) {
          lines.push([i + 1, r.NomorSurat, r.TanggalSurat, r.TanggalTerima, r.Pengirim, r.Perihal,
            r.Sifat, r.Lampiran, r.Keterangan, r.NamaFile].map(csvCell).join(';'));
        });

        var csv = '\ufeff' + lines.join('\r\n');
        downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }),
          'Rekap-Persuratan-' + slugify(res.settings.instansiSingkatan || 'SIPADU') + '-' + res.tahun + '.csv');
        toast('success', 'Export selesai', 'File CSV berhasil diunduh.');
      })
      .catch(function (err) { toast('error', 'Gagal export data', err.message); });
  }

  /* ==========================================================
   * 15. MANAJEMEN PENGGUNA
   * ========================================================== */

  function loadPengguna() {
    return api('getUsers', {}, { loaderText: 'Memuat pengguna…' })
      .then(function (res) {
        state.users = res.users || [];
        renderPenggunaTable();
      })
      .catch(function (err) { toast('error', 'Gagal memuat pengguna', err.message); });
  }

  function renderPenggunaTable() {
    var tbody = $('#tblPengguna tbody');
    if (!tbody) return;
    var kw = String($('#searchPengguna').value || '').toLowerCase();
    var list = state.users.filter(function (u) {
      if (!kw) return true;
      return (String(u.Username) + ' ' + String(u.Nama) + ' ' + String(u.Role)).toLowerCase().indexOf(kw) !== -1;
    });

    if (!list.length) {
      tbody.innerHTML = '';
      show($('#emptyPengguna'));
      return;
    }
    hide($('#emptyPengguna'));
    tbody.innerHTML = list.map(function (u) {
      var isMe = state.user && String(state.user.ID) === String(u.ID);
      return '<tr>' +
        '<td><strong class="nowrap">' + escapeHtml(u.Username) + '</strong>' + (isMe ? ' <span class="chip chip-soft">Anda</span>' : '') + '</td>' +
        '<td>' + escapeHtml(u.Nama || '-') + '<div class="muted">' + escapeHtml(u.NIP || '') + '</div></td>' +
        '<td><span class="chip ' + (u.Role === ROLE_ADMIN ? 'chip-primary' : 'chip-soft') + '">' + escapeHtml(u.Role) + '</span></td>' +
        '<td class="col-center">' + (u.Aktif ? '<span class="status-pill status-disetujui">Aktif</span>' : '<span class="status-pill status-ditolak">Nonaktif</span>') + '</td>' +
        '<td class="nowrap muted">' + escapeHtml(formatTanggal(String(u.DibuatPada || '').substring(0, 10))) + '</td>' +
        '<td class="col-center"><div class="row-actions">' +
        '<button type="button" class="icon-btn" title="Edit" data-edit-user="' + escapeHtml(u.ID) + '"><svg class="ico"><use href="#i-edit"/></svg></button>' +
        '<button type="button" class="icon-btn" title="Reset password ke 123" data-reset-user="' + escapeHtml(u.ID) + '"><svg class="ico"><use href="#i-lock"/></svg></button>' +
        '<button type="button" class="icon-btn" title="Hapus" data-del-user="' + escapeHtml(u.ID) + '"><svg class="ico"><use href="#i-trash"/></svg></button>' +
        '</div></td></tr>';
    }).join('');
  }

  function openUserModal(id) {
    var form = $('#formUser');
    form.reset();
    $('#usId').value = '';
    $('#usAktif').checked = true;
    setText('#userTitle', 'Tambah Pengguna');

    if (id) {
      var u = state.users.filter(function (x) { return String(x.ID) === String(id); })[0];
      if (u) {
        $('#usId').value = u.ID;
        $('#usUsername').value = u.Username;
        $('#usNama').value = u.Nama || '';
        $('#usRole').value = u.Role;
        $('#usNIP').value = u.NIP || '';
        $('#usAktif').checked = !!u.Aktif;
        setText('#userTitle', 'Edit Pengguna');
      }
    }
    openModal('#modalUser');
    setTimeout(function () { $('#usUsername').focus(); }, 120);
  }

  function submitUser(e) {
    e.preventDefault();
    api('saveUser', {
      ID: $('#usId').value,
      Username: $('#usUsername').value,
      Password: $('#usPassword').value,
      Role: $('#usRole').value,
      Nama: $('#usNama').value,
      NIP: $('#usNIP').value,
      Aktif: $('#usAktif').checked
    }, { loaderText: 'Menyimpan akun…' })
      .then(function (res) {
        closeModal('#modalUser');
        toast('success', 'Berhasil', res.message);
        loadPengguna();
      })
      .catch(function (err) { toast('error', 'Gagal menyimpan akun', err.message); });
  }

  function resetUserPassword(id) {
    var u = state.users.filter(function (x) { return String(x.ID) === String(id); })[0];
    if (!u) return;
    confirmAction('Reset Password',
      'Password akun "' + u.Username + '" akan direset menjadi "123". Lanjutkan?', function () {
        api('saveUser', {
          ID: u.ID, Username: u.Username, Password: '123', Role: u.Role,
          Nama: u.Nama, NIP: u.NIP, Aktif: u.Aktif
        }, { loaderText: 'Mereset password…' })
          .then(function (res) {
            toast('success', 'Password direset', res.message + ' Password baru: 123');
            loadPengguna();
          })
          .catch(function (err) { toast('error', 'Gagal reset password', err.message); });
      });
  }

  function deleteUser(id) {
    var u = state.users.filter(function (x) { return String(x.ID) === String(id); })[0];
    confirmAction('Hapus Pengguna', 'Akun "' + (u ? u.Username : '') + '" akan dihapus permanen. Lanjutkan?', function () {
      api('deleteUser', { ID: id }, { loaderText: 'Menghapus akun…' })
        .then(function (res) {
          toast('success', 'Terhapus', res.message);
          loadPengguna();
        })
        .catch(function (err) { toast('error', 'Gagal menghapus akun', err.message); });
    });
  }

  /* ==========================================================
   * 16. PENGATURAN
   * ========================================================== */

  function loadPengaturan() {
    var s = state.settings || {};
    $('#setAppName').value = s.appName || 'SIPADU';
    $('#setAppSubtitle').value = s.appSubtitle || '';
    $('#setInstansi').value = s.instansiNama || '';
    $('#setSingkatan').value = s.instansiSingkatan || '';
    $('#setLoginQuote').value = s.loginQuote || '';
    $('#setFooter').value = s.footerText || '';
    $('#setDriveFolder').value = s.driveFolderUrl || '';

    setColorField('Primary', s.themePrimary || '#7bacdc');
    setColorField('Secondary', s.themeSecondary || '#ffffff');
    setColorField('Accent', s.themeAccent || '#2f6fa8');

    setImage('#prevLogo', s.logoUrl || '');
    setImage('#prevBackground', s.backgroundUrl || '');
    $('#setScriptUrl').value = state.scriptUrl;
    $('#acUsername').value = state.user ? state.user.Username : '';
    $('#acPassword').value = '';
    $('#acPassword2').value = '';

    renderYearPills();
    renderFormatLabel('');
    return Promise.resolve();
  }

  function setColorField(name, value) {
    var pick = $('#pick' + name);
    var txt = $('#txt' + name);
    if (pick) pick.value = value;
    if (txt) txt.value = value;
  }

  function renderYearPills() {
    var box = $('#listTahun');
    if (!box) return;
    box.innerHTML = state.years.map(function (y) {
      var isActive = String(y) === String(state.tahun);
      return '<span class="year-pill' + (isActive ? ' is-selected' : '') + '">' + escapeHtml(y) +
        (isActive ? ' <em>(aktif)</em>' : '') +
        '<button type="button" class="year-pill-x" data-del-tahun="' + escapeHtml(y) + '" title="Hapus tahun">&times;</button></span>';
    }).join('');
  }

  function bindColorPair(name) {
    var pick = $('#pick' + name);
    var txt = $('#txt' + name);
    if (!pick || !txt) return;
    pick.addEventListener('input', function () { txt.value = pick.value; previewTheme(); });
    txt.addEventListener('change', function () {
      if (/^#[0-9a-fA-F]{6}$/.test(txt.value)) { pick.value = txt.value; previewTheme(); }
    });
  }

  function previewTheme() {
    var s = {
      themePrimary: $('#txtPrimary').value,
      themeSecondary: $('#txtSecondary').value,
      themeAccent: $('#txtAccent').value,
      themeText: (state.settings || {}).themeText,
      backgroundUrl: (state.settings || {}).backgroundUrl
    };
    applyTheme(s);
  }

  function bindBrandUpload(inputSel, key, previewSel) {
    var input = $(inputSel);
    if (!input) return;
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      readFileAsBase64(file, function (data) {
        if (!data) return;
        state.brandFiles[key] = data;
        var img = $(previewSel);
        if (img) { img.src = 'data:' + data.mimeType + ';base64,' + data.dataBase64; img.style.display = ''; }
        toast('info', 'Gambar dipilih', 'Klik "Simpan Semua Pengaturan" untuk menerapkan.');
      }, function (msg) { toast('error', 'File ditolak', msg); });
    });
  }

  function savePengaturan() {
    var btn = $('#btnSimpanPengaturan');
    btn.disabled = true;

    var logoFile = state.brandFiles.logo;
    var bgFile = state.brandFiles.background;

    var tasks = [
      logoFile
        ? api('uploadFile', {
          dataBase64: logoFile.dataBase64,
          fileName: 'LOGO-' + slugify($('#setSingkatan').value || 'INSTANSI') + '-' + Date.now() + '.png',
          mimeType: logoFile.mimeType,
          kategori: 'Branding'
        }, { silent: true })
        : Promise.resolve(null),
      bgFile
        ? api('uploadFile', {
          dataBase64: bgFile.dataBase64,
          fileName: 'BACKGROUND-' + slugify($('#setSingkatan').value || 'INSTANSI') + '-' + Date.now() + '.png',
          mimeType: bgFile.mimeType,
          kategori: 'Branding'
        }, { silent: true })
        : Promise.resolve(null)
    ];

    loader(true, 'Menyimpan pengaturan…');
    Promise.all(tasks)
      .then(function (files) {
        var patch = {
          appName: $('#setAppName').value || 'SIPADU',
          appSubtitle: $('#setAppSubtitle').value,
          instansiNama: $('#setInstansi').value,
          instansiSingkatan: String($('#setSingkatan').value || '').toUpperCase(),
          loginQuote: $('#setLoginQuote').value,
          footerText: $('#setFooter').value,
          themePrimary: $('#txtPrimary').value,
          themeSecondary: $('#txtSecondary').value,
          themeAccent: $('#txtAccent').value,
          driveFolderUrl: $('#setDriveFolder').value
        };
        var logoRes = files[0] ? files[0].file : null;
        var bgRes = files[1] ? files[1].file : null;
        if (logoRes) { patch.logoUrl = logoRes.url; patch.logoId = logoRes.id; }
        if (bgRes) { patch.backgroundUrl = bgRes.url; patch.backgroundId = bgRes.id; }

        return api('saveSettings', { settings: patch }, { silent: true });
      })
      .then(function (res) {
        state.settings = res.settings;
        /* Terapkan gambar baru segera tanpa menunggu pengambilan ulang dari server */
        if (logoFile) state.brandImages.logo = 'data:' + logoFile.mimeType + ';base64,' + logoFile.dataBase64;
        if (bgFile) state.brandImages.background = 'data:' + bgFile.mimeType + ';base64,' + bgFile.dataBase64;
        lsSet('brand_images', state.brandImages);
        state.brandFiles = { logo: null, background: null };
        lsSet('settings', state.settings);
        applyTheme(state.settings);
        applyBranding(state.settings);
        loadBrandImages();
        toast('success', 'Pengaturan tersimpan', 'Branding dan tema berhasil diterapkan.');
        loadPengaturan();
      })
      .catch(function (err) {
        toast('error', 'Gagal menyimpan pengaturan', err.message);
      })
      .finally(function () {
        loader(false);
        btn.disabled = false;
      });
  }

  function saveMyAccount() {
    var pass = $('#acPassword').value;
    var pass2 = $('#acPassword2').value;
    if (pass && pass !== pass2) {
      toast('warn', 'Password tidak sama', 'Ulangi password baru dengan benar.');
      return;
    }
    var btn = $('#btnSimpanAkun');
    btn.disabled = true;

    api('saveUser', {
      ID: state.user.ID,
      Username: $('#acUsername').value,
      Password: pass,
      Role: state.user.Role,
      Nama: state.user.Nama,
      NIP: state.user.NIP,
      Aktif: true
    }, { loaderText: 'Menyimpan akun…' })
      .then(function (res) {
        toast('success', 'Akun diperbarui', res.message);
        state.user.Username = String($('#acUsername').value || '').trim().toUpperCase();
        lsSet('session', { user: state.user, tahun: state.tahun, time: Date.now() });
        $('#acPassword').value = '';
        $('#acPassword2').value = '';
        renderUserChip();
      })
      .catch(function (err) { toast('error', 'Gagal memperbarui akun', err.message); })
      .finally(function () { btn.disabled = false; });
  }

  function addYear() {
    var val = String($('#inputTahunBaru').value || '').trim();
    if (!/^\d{4}$/.test(val)) { toast('warn', 'Tahun tidak valid', 'Masukkan 4 digit tahun, contoh 2028.'); return; }
    api('addYear', { tahun: val }, { loaderText: 'Menambah tahun…' })
      .then(function (res) {
        state.years = res.daftarTahun;
        lsSet('years', state.years);
        renderYearPills();
        renderYearOptions($('#topbarTahun'), state.tahun);
        renderYearOptions($('#loginTahun'), loginState.tahun);
        renderYearOptions($('#klTahun'), state.tahun);
        $('#inputTahunBaru').value = '';
        toast('success', 'Tahun ditambahkan', res.message);
      })
      .catch(function (err) { toast('error', 'Gagal menambah tahun', err.message); });
  }

  function deleteYear(tahun) {
    confirmAction('Hapus Tahun', 'Tahun ' + tahun + ' akan dihapus dari daftar tahun surat. Data surat tetap tersimpan. Lanjutkan?', function () {
      api('deleteYear', { tahun: tahun }, { loaderText: 'Menghapus tahun…' })
        .then(function (res) {
          state.years = res.daftarTahun;
          lsSet('years', state.years);
          if (String(state.tahun) === String(tahun)) {
            state.tahun = state.years[state.years.length - 1];
            renderYearOptions($('#topbarTahun'), state.tahun);
            renderUserChip();
          }
          renderYearPills();
          toast('success', 'Tahun dihapus', res.message);
        })
        .catch(function (err) { toast('error', 'Gagal menghapus tahun', err.message); });
    });
  }

  function checkDatabase(repair) {
    var dot = $('#dbStatus .dot');
    var txt = $('#dbStatusText');
    if (dot) dot.className = 'dot is-loading';
    if (txt) txt.textContent = repair ? 'Menginisialisasi database…' : 'Memeriksa database…';

    api(repair ? 'setup' : 'ping', {}, { silent: true })
      .then(function (res) {
        if (dot) dot.className = 'dot is-on';
        if (txt) {
          txt.textContent = repair
            ? 'Database siap digunakan.'
            : (res.databaseReady ? 'Database terhubung.' : 'Database belum dibuat — klik "Inisialisasi / Perbaiki Database".');
        }
        if (res.spreadsheetUrl) {
          var link = $('#linkDatabase');
          link.href = res.spreadsheetUrl;
          show(link);
        }
        if (res.folderUrl) {
          var fl = $('#linkFolder');
          fl.href = res.folderUrl;
          show(fl);
        }
        toast('success', repair ? 'Database diinisialisasi' : 'Koneksi berhasil',
          repair ? 'Spreadsheet, folder, dan akun default telah disiapkan.' : 'Server SIPADU merespons dengan baik.');
        return pingServer();
      })
      .catch(function (err) {
        if (dot) dot.className = 'dot is-off';
        if (txt) txt.textContent = 'Gagal terhubung: ' + err.message;
        toast('error', 'Koneksi gagal', err.message);
      });
  }

  function saveScriptUrl() {
    var url = String($('#setScriptUrl').value || '').trim();
    if (url && url.indexOf('https://script.google.com/') !== 0) {
      toast('warn', 'URL tidak valid', 'URL Web App harus diawali https://script.google.com/');
      return;
    }
    state.scriptUrl = url;
    lsSet('script_url', url);
    toast('success', 'URL disimpan', 'Koneksi API diperbarui. Memuat ulang data…');
    pingServer().then(function () { if (state.user) goPage(state.currentPage); });
  }

  /* ==========================================================
   * 17. PRATINJAU BERKAS
   * ========================================================== */

  function openPreview(fileId, fileName) {
    if (!fileId) { toast('warn', 'Berkas tidak tersedia', 'Surat ini tidak memiliki lampiran.'); return; }
    var previewUrl = 'https://drive.google.com/file/d/' + fileId + '/preview';
    var viewUrl = 'https://drive.google.com/file/d/' + fileId + '/view';
    var downloadUrl = 'https://drive.google.com/uc?export=download&id=' + fileId;

    setText('#previewTitle', fileName || 'Pratinjau Berkas');
    setText('#previewMeta', 'Pratinjau langsung dari Google Drive');
    var frame = $('#previewFrame');
    frame.src = previewUrl;
    show(frame);
    hide($('#previewFallback'));
    $('#previewLink').href = viewUrl;
    $('#previewDownload').href = downloadUrl;
    $('#previewFallbackLink').href = viewUrl;
    openModal('#modalPreview');
  }

  function closePreview() {
    var frame = $('#previewFrame');
    if (frame) frame.src = 'about:blank';
    closeModal('#modalPreview');
  }

  /* ==========================================================
   * 18. EVENT BINDING
   * ========================================================== */

  function bindAppEvents() {
    /* Sidebar */
    $('#btnSidebarToggle').addEventListener('click', openSidebar);
    $('#sidebarOverlay').addEventListener('click', closeSidebar);
    $('#btnSidebarClose').addEventListener('click', closeSidebar);
    $('#btnLogout').addEventListener('click', function () {
      confirmAction('Keluar Aplikasi', 'Anda akan keluar dari sesi SIPADU. Lanjutkan?', function () { doLogout(); });
    });

    /* Navigasi */
    $$('.nav-item').forEach(function (item) {
      item.addEventListener('click', function () { goPage(item.getAttribute('data-page')); });
    });

    /* Tahun aktif */
    $('#topbarTahun').addEventListener('change', function () {
      state.tahun = $('#topbarTahun').value;
      lsSet('session', { user: state.user, tahun: state.tahun, time: Date.now() });
      renderUserChip();
      renderYearPills();
      toast('info', 'Tahun aktif diubah', 'Menampilkan data tahun ' + state.tahun + '.');
      goPage(state.currentPage);
    });

    /* Dashboard */
    $('#btnRefreshDashboard').addEventListener('click', loadDashboard);

    /* Klasifikasi */
    $('#btnTambahKlasifikasi').addEventListener('click', function () { openKlasifikasiModal(null); });
    $('#formKlasifikasi').addEventListener('submit', submitKlasifikasi);
    $('#searchKlasifikasi').addEventListener('input', function () {
      renderKlasifikasiTable(String(this.value || '').toLowerCase());
    });

    /* Data Surat */
    $('#formDataSurat').addEventListener('submit', submitDataSurat);
    $('#btnResetDataSurat').addEventListener('click', loadDataSurat);
    bindDataSuratUpload('#fileTtd', 'ttd');
    bindDataSuratUpload('#fileKop', 'kop');

    /* Surat Keluar */
    $$('#modeSwitch .segmented-item').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
    });
    $('#skKlasifikasi').addEventListener('change', refreshNomorPreview);
    $('#skTanggal').addEventListener('change', refreshNomorPreview);
    $('#btnPreviewNomor').addEventListener('click', refreshNomorPreview);
    $('#btnSimpanSuratKeluar').addEventListener('click', submitSuratKeluar);
    $('#btnSimpanDownloadWord').addEventListener('click', submitAndDownloadWord);
    $('#btnBatalSuratKeluar').addEventListener('click', resetSuratKeluarForm);
    $('#filterStatusSK').addEventListener('change', loadSuratKeluar);
    $('#searchSuratKeluar').addEventListener('input', debounce(loadSuratKeluar, 420));
    bindDropzone('#skFileDrop', '#skFile', 'sk', '#skFileInfo');

    /* Surat Masuk */
    $('#formSuratMasuk').addEventListener('submit', submitSuratMasuk);
    $('#btnResetSuratMasuk').addEventListener('click', function () {
      state.tempFiles.sm = null;
      hide($('#smFileInfo'));
    });
    $('#searchSuratMasuk').addEventListener('input', debounce(loadSuratMasuk, 420));
    bindDropzone('#smFileDrop', '#smFile', 'sm', '#smFileInfo');

    /* Arsip */
    $('#arsipJenis').addEventListener('change', loadArsip);
    $('#arsipStatus').addEventListener('change', loadArsip);
    $('#searchArsip').addEventListener('input', debounce(loadArsip, 420));
    $('#btnRefreshArsip').addEventListener('click', loadArsip);
    $('#btnExportArsip').addEventListener('click', exportDataCsv);

    /* Pengguna */
    $('#btnTambahUser').addEventListener('click', function () { openUserModal(null); });
    $('#formUser').addEventListener('submit', submitUser);
    $('#searchPengguna').addEventListener('input', renderPenggunaTable);

    /* Pengaturan */
    $('#btnSimpanPengaturan').addEventListener('click', savePengaturan);
    $('#btnSimpanAkun').addEventListener('click', saveMyAccount);
    $('#btnTambahTahun').addEventListener('click', addYear);
    $('#btnCekDatabase').addEventListener('click', function () { checkDatabase(false); });
    $('#btnInitDatabase').addEventListener('click', function () { checkDatabase(true); });
    $('#btnSimpanScriptUrl').addEventListener('click', saveScriptUrl);
    $('#btnExportData').addEventListener('click', exportDataCsv);
    $('#btnResetTema').addEventListener('click', function () {
      setColorField('Primary', '#7bacdc');
      setColorField('Secondary', '#ffffff');
      setColorField('Accent', '#2f6fa8');
      previewTheme();
      toast('info', 'Tema default dipulihkan', 'Jangan lupa simpan pengaturan.');
    });
    bindColorPair('Primary');
    bindColorPair('Secondary');
    bindColorPair('Accent');
    bindBrandUpload('#fileLogo', 'logo', '#prevLogo');
    bindBrandUpload('#fileBackground', 'background', '#prevBackground');
    $$('#presetTema .preset').forEach(function (p) {
      p.addEventListener('click', function () {
        setColorField('Primary', p.getAttribute('data-p'));
        setColorField('Secondary', p.getAttribute('data-s'));
        setColorField('Accent', p.getAttribute('data-a'));
        previewTheme();
        toast('info', 'Tema dipilih', 'Klik "Simpan Semua Pengaturan" untuk menerapkan permanen.');
      });
    });

    /* Modal & konfirmasi */
    document.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close]');
      if (closer) {
        var backdrop = closer.closest('.modal-backdrop');
        if (backdrop) {
          if (backdrop.id === 'modalPreview') { closePreview(); }
          else { hide(backdrop); }
        }
      }
      if (e.target.classList && e.target.classList.contains('modal-backdrop')) {
        if (e.target.id === 'modalPreview') { closePreview(); } else { hide(e.target); }
      }
    });

    $('#btnConfirmYes').addEventListener('click', function () {
      var cb = state.confirmCb;
      state.confirmCb = null;
      closeModal('#modalConfirm');
      if (typeof cb === 'function') cb();
    });

    /* Aksi tabel (delegasi) */
    document.addEventListener('click', function (e) {
      var goto = e.target.closest('[data-goto-review]');
      if (goto) {
        var targetId = goto.getAttribute('data-goto-review');
        goPage('suratkeluar');
        loadSuratKeluar().then(function () { openReview(targetId); });
        return;
      }

      var t = e.target.closest('[data-preview],[data-word],[data-review],[data-del-sk],[data-del-sm],[data-edit-klasifikasi],[data-del-klasifikasi],[data-edit-user],[data-del-user],[data-reset-user],[data-del-tahun]');
      if (!t) return;

      if (t.hasAttribute('data-preview')) openPreview(t.getAttribute('data-preview'), t.getAttribute('data-name'));
      else if (t.hasAttribute('data-word')) {
        var rec = (state.suratKeluar || []).filter(function (r) { return String(r.ID) === String(t.getAttribute('data-word')); })[0];
        if (rec) generateWordFromRecord(rec).catch(function (err) { toast('error', 'Gagal membuat Word', err.message); });
      }
      else if (t.hasAttribute('data-review')) openReview(t.getAttribute('data-review'));
      else if (t.hasAttribute('data-del-sk')) deleteSuratKeluar(t.getAttribute('data-del-sk'));
      else if (t.hasAttribute('data-del-sm')) deleteSuratMasuk(t.getAttribute('data-del-sm'));
      else if (t.hasAttribute('data-edit-klasifikasi')) openKlasifikasiModal(t.getAttribute('data-edit-klasifikasi'));
      else if (t.hasAttribute('data-del-klasifikasi')) deleteKlasifikasi(t.getAttribute('data-del-klasifikasi'));
      else if (t.hasAttribute('data-edit-user')) openUserModal(t.getAttribute('data-edit-user'));
      else if (t.hasAttribute('data-del-user')) deleteUser(t.getAttribute('data-del-user'));
      else if (t.hasAttribute('data-reset-user')) resetUserPassword(t.getAttribute('data-reset-user'));
      else if (t.hasAttribute('data-del-tahun')) deleteYear(t.getAttribute('data-del-tahun'));
    });

    /* Tombol tinjau */
    $('#btnSetujui').addEventListener('click', function () { doReview('Disetujui'); });
    $('#btnTolak').addEventListener('click', function () { doReview('Ditolak'); });

    /* Keyboard */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var open = $$('.modal-backdrop').filter(function (m) { return !m.classList.contains('is-hidden'); });
        if (open.length) {
          var top = open[open.length - 1];
          if (top.id === 'modalPreview') closePreview(); else hide(top);
        } else if (window.innerWidth <= 1024) {
          closeSidebar();
        }
      }
    });

    window.addEventListener('resize', debounce(function () {
      if (state.currentPage === 'dashboard' && state.user) drawChart(state.lastChartData || {});
    }, 400));

    bindRipple();
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(null, args); }, wait);
    };
  }

  function bindDropzone(dropSel, inputSel, key, infoSel) {
    var drop = $(dropSel);
    var input = $(inputSel);
    if (!drop || !input) return;

    input.addEventListener('change', function () {
      handlePickedFile(input.files && input.files[0], key, infoSel);
    });

    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) {
        e.preventDefault();
        drop.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) {
        e.preventDefault();
        drop.classList.remove('is-dragover');
      });
    });
    drop.addEventListener('drop', function (e) {
      var file = e.dataTransfer && e.dataTransfer.files ? e.dataTransfer.files[0] : null;
      if (file) handlePickedFile(file, key, infoSel);
    });
  }

  function handlePickedFile(file, key, infoSel) {
    if (!file) return;
    readFileAsBase64(file, function (data) {
      if (!data) return;
      state.tempFiles[key] = data;
      var info = $(infoSel);
      if (info) {
        info.innerHTML = '<span class="file-chip"><svg class="ico"><use href="#i-file"/></svg>' +
          escapeHtml(data.fileName) + '</span><span class="muted">' + formatBytes(data.size) + '</span>' +
          '<button type="button" class="link-btn" data-clear-file="' + key + '" data-info="' + infoSel + '">Hapus</button>';
        info.classList.remove('is-hidden');
      }
      toast('info', 'File siap diunggah', data.fileName);
    }, function (msg) { toast('error', 'File ditolak', msg); });
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-clear-file]');
    if (!btn) return;
    var key = btn.getAttribute('data-clear-file');
    state.tempFiles[key] = null;
    hide($(btn.getAttribute('data-info')));
    var input = key === 'sk' ? $('#skFile') : $('#smFile');
    if (input) input.value = '';
  });

  /* ==========================================================
   * 19. BOOTSTRAP
   * ========================================================== */

  function bindSettingsEvents() {
    bindLoginEvents();
    bindAppEvents();
    $('#formDataSurat').addEventListener('reset', function (e) { e.preventDefault(); });
  }

  function boot() {
    state.scriptUrl = lsGet('script_url', DEFAULT_SCRIPT_URL) || DEFAULT_SCRIPT_URL;
    state.settings = lsGet('settings', {}) || {};
    state.years = lsGet('years', ['2027']) || ['2027'];
    state.brandImages = lsGet('brand_images', { logo: '', background: '' }) || { logo: '', background: '' };

    /* Terapkan tema cache segera agar tidak berkedip */
    applyTheme(state.settings);
    applyBranding(state.settings);
    loadBrandImages();

    bindSettingsEvents();
    setMode('upload');
    if (!$('#skTanggal').value) $('#skTanggal').value = todayISO();
    if (!$('#smTanggalSurat').value) $('#smTanggalSurat').value = todayISO();
    if (!$('#smTanggalTerima').value) $('#smTanggalTerima').value = todayISO();

    if (!state.scriptUrl) {
      toast('warn', 'Konfigurasi diperlukan', 'Isi SIPADU_CONFIG.SCRIPT_URL pada index.html dengan URL Web App Google Apps Script.');
    }

    if (restoreSession()) {
      enterApp();
      return;
    }
    initLoginScreen();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* Ekspos helper untuk debugging di console browser */
  window.SIPADU = {
    state: state,
    api: api,
    toast: toast,
    goPage: goPage,
    reload: function () { if (state.user) goPage(state.currentPage); }
  };

})();
