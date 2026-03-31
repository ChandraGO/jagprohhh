// Default: same-origin (docs + API di domain yang sama)
// Kalau kamu deploy backend terpisah, isi dengan base URL backend kamu.
// Contoh:
// window.API_BASE = "https://restapi2-backend.vercel.app";
window.API_BASE = "https://restapi2-backend.vercel.app";

// Google OAuth Client ID (Web). Wajib untuk login di halaman docs.html
window.GOOGLE_CLIENT_ID = "1066116833749-6tt1gqlfkuckrtsf1k4saa6p6h1d9f54.apps.googleusercontent.com";

// =========================================================
// CENTRAL APP / BRAND / SEO CONFIG
// Edit bagian ini kalau nanti mau ganti judul, favicon, SEO, atau tone warna.
// =========================================================
window.SITE_CONFIG = {
  siteName: 'Jagoan Project',
  appTitle: 'Jagoan Project - Rest Api',
  authorName: 'Chandra Dwi Hafiluddin',
  siteUrl: '', // kosong = otomatis pakai location.origin
  faviconPath: '/favicon.ico',
  touchIconPath: '/apple-touch-icon.png',
  ogImagePath: '/jagoanproject.jpg',
  defaultDescription: 'Jagoan Project - Rest Api menghadirkan dokumentasi API, monitoring, pricing, login admin, dan integrasi REST API untuk kebutuhan developer, produk, dan bisnis.',
  defaultKeywords: [
    'Jagoan Project',
    'Jagoan Project Rest Api',
    'Rest Api Jagoan Project',
    'REST API',
    'API Documentation',
    'Developer API',
    'Integrasi API',
    'Monitor API',
    'Price List API',
    'Chandra Dwi Hafiluddin',
    'Backend API',
    'Frontend API'
  ],
  themeColorLight: '#ffffff',
  themeColorDark: '#0d0d0f',
  pageMeta: {
    '*': {
      title: 'Jagoan Project - Rest Api',
      description: 'Jagoan Project - Rest Api menghadirkan dokumentasi API, monitoring, pricing, login admin, dan integrasi REST API yang mudah diakses untuk kebutuhan developer dan bisnis.',
      keywords: [
        'Jagoan Project',
        'Jagoan Project - Rest Api',
        'REST API Jagoan Project',
        'Chandra Dwi Hafiluddin',
        'Developer REST API',
        'Platform API'
      ]
    },
    '/': {
      title: 'Jagoan Project - Rest Api',
      description: 'Landing page Jagoan Project - Rest Api untuk akses dokumentasi, pricing, monitoring, dan integrasi API dalam satu tempat.'
    },
    '/home': {
      title: 'Jagoan Project - Rest Api',
      description: 'Halaman home Jagoan Project - Rest Api untuk menjelajahi fitur, dokumentasi, pricing, dan kebutuhan integrasi REST API.'
    },
    '/docs': {
      title: 'Jagoan Project - Rest Api',
      description: 'Dokumentasi resmi Jagoan Project - Rest Api untuk integrasi endpoint, autentikasi, request, response, dan workflow developer.'
    },
    '/contact': {
      title: 'Jagoan Project - Rest Api',
      description: 'Hubungi tim Jagoan Project - Rest Api untuk pertanyaan integrasi, bantuan teknis, kolaborasi, dan kebutuhan pengembangan API.'
    },
    '/pricelist': {
      title: 'Jagoan Project - Rest Api',
      description: 'Lihat price list dan paket layanan Jagoan Project - Rest Api untuk kebutuhan integrasi, penggunaan API, dan skala bisnis.'
    },
    '/monitor': {
      title: 'Jagoan Project - Rest Api',
      description: 'Pantau status, performa, dan penggunaan layanan di halaman monitor Jagoan Project - Rest Api.'
    },
    '/privacy': {
      title: 'Jagoan Project - Rest Api',
      description: 'Kebijakan privasi Jagoan Project - Rest Api terkait penggunaan layanan, data pengguna, dan keamanan integrasi API.'
    },
    '/terms': {
      title: 'Jagoan Project - Rest Api',
      description: 'Syarat dan ketentuan penggunaan Jagoan Project - Rest Api untuk akses layanan, dokumentasi, dan integrasi API.'
    },
    '/owner': {
      title: 'Jagoan Project - Rest Api',
      description: 'Profil owner Jagoan Project - Rest Api, Chandra Dwi Hafiluddin, dan identitas brand pengembangan REST API.'
    },
    '/admin-login': {
      title: 'Jagoan Project - Rest Api',
      description: 'Halaman login admin untuk mengelola akses, pengguna, dan pengaturan layanan di Jagoan Project - Rest Api.'
    },
    '/dashboard': {
      title: 'Jagoan Project - Rest Api',
      description: 'Dashboard admin Jagoan Project - Rest Api untuk monitoring pengguna, plan, dan pengelolaan layanan.'
    },
    '/dashboard/edit': {
      title: 'Jagoan Project - Rest Api',
      description: 'Halaman edit admin Jagoan Project - Rest Api untuk memperbarui data pengguna dan pengaturan layanan.'
    },
    '/dashboard/upgrade': {
      title: 'Jagoan Project - Rest Api',
      description: 'Halaman upgrade plan admin Jagoan Project - Rest Api untuk pengelolaan paket dan pembaruan layanan pengguna.'
    },
    '/access-key': {
      title: 'Access Key REST API - Jagoan Project',
      description: 'Beli access key lifetime untuk fitur eksklusif Jagoan Project dengan dukungan kode redeem promo.'
    },
    '/checkout': {
      title: 'Checkout REST API - Jagoan Project',
      description: 'Pilih metode pembayaran manual atau auto order Pakasir untuk pembelian plan REST API.'
    },
    '/order': {
      title: 'Status Order REST API - Jagoan Project',
      description: 'Pantau status pembayaran dan aktivasi plan REST API setelah checkout.'
    }
  },
  cssVariables: {
    root: {
      '--free-limit-live-dot': '#22c55e',
      '--free-limit-live-dot-glow': 'rgba(34,197,94,.16)',
      '--free-limit-progress-track': 'rgba(148,163,184,.14)',
      '--free-limit-progress-border': 'rgba(165,200,158,.42)',
      '--free-limit-progress-fill-start': 'rgba(34,197,94,.95)',
      '--free-limit-progress-fill-end': 'rgba(132,204,22,.92)',
      '--free-limit-progress-fill-shadow': 'rgba(34,197,94,.22)',
      '--free-limit-progress-knob': 'rgba(255,255,255,.92)',
      '--free-limit-progress-knob-shadow': 'rgba(255,255,255,.18)'
    },
    light: {
      '--free-limit-live-dot': '#22c55e',
      '--free-limit-live-dot-glow': 'rgba(34,197,94,.16)',
      '--free-limit-progress-track': 'rgba(148,163,184,.14)',
      '--free-limit-progress-border': 'rgba(165,200,158,.42)',
      '--free-limit-progress-fill-start': 'rgba(34,197,94,.95)',
      '--free-limit-progress-fill-end': 'rgba(132,204,22,.92)',
      '--free-limit-progress-fill-shadow': 'rgba(34,197,94,.22)',
      '--free-limit-progress-knob': 'rgba(255,255,255,.92)',
      '--free-limit-progress-knob-shadow': 'rgba(255,255,255,.18)'
    },
    dark: {
      '--free-limit-live-dot': '#4d8c6b',
      '--free-limit-live-dot-glow': 'rgba(77,140,107,.18)',
      '--free-limit-progress-track': 'rgba(255,255,255,.06)',
      '--free-limit-progress-border': 'rgba(77,140,107,.26)',
      '--free-limit-progress-fill-start': 'rgba(63,116,87,.94)',
      '--free-limit-progress-fill-end': 'rgba(92,138,110,.90)',
      '--free-limit-progress-fill-shadow': 'rgba(45,84,63,.18)',
      '--free-limit-progress-knob': 'rgba(229,236,232,.84)',
      '--free-limit-progress-knob-shadow': 'rgba(77,140,107,.14)'
    }
  }
};

(function () {
  var cfg = window.SITE_CONFIG || {};

  function onReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  function normalizePath(pathname) {
    var path = String(pathname || '/').trim();
    if (!path) return '/';
    path = path.replace(/\/+/g, '/');
    if (path !== '/' && /\/index(?:\.html)?$/i.test(path)) path = path.replace(/\/index(?:\.html)?$/i, '/');
    if (path !== '/' && /\.html$/i.test(path)) path = path.replace(/\.html$/i, '');
    if (path.length > 1) path = path.replace(/\/$/, '');
    return path || '/';
  }

  function getSiteOrigin() {
    var configured = String(cfg.siteUrl || '').trim();
    if (configured) return configured.replace(/\/$/, '');
    return String(window.location.origin || '').replace(/\/$/, '');
  }

  function absoluteUrl(path) {
    var raw = String(path || '').trim();
    if (!raw) return getSiteOrigin();
    if (/^https?:\/\//i.test(raw)) return raw;
    return getSiteOrigin() + (raw.charAt(0) === '/' ? raw : '/' + raw);
  }

  function upsertMeta(attrName, attrValue, content) {
    if (!attrValue) return null;
    var selector = 'meta[' + attrName + '="' + attrValue.replace(/"/g, '\\"') + '"]';
    var el = document.head.querySelector(selector);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attrName, attrValue);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content || '');
    return el;
  }

  function upsertLink(rel, href, extraAttrs) {
    if (!rel || !href) return null;
    var selector = 'link[rel="' + rel.replace(/"/g, '\\"') + '"]';
    var el = document.head.querySelector(selector);
    if (!el) {
      el = document.createElement('link');
      el.setAttribute('rel', rel);
      document.head.appendChild(el);
    }
    el.setAttribute('href', href);
    if (extraAttrs) {
      Object.keys(extraAttrs).forEach(function (key) {
        el.setAttribute(key, extraAttrs[key]);
      });
    }
    return el;
  }

  function mergeMeta(base, page) {
    var merged = {};
    var key;
    base = base || {};
    page = page || {};

    for (key in base) {
      if (Object.prototype.hasOwnProperty.call(base, key)) merged[key] = base[key];
    }
    for (key in page) {
      if (Object.prototype.hasOwnProperty.call(page, key)) merged[key] = page[key];
    }

    if (Array.isArray(base.keywords) || Array.isArray(page.keywords)) {
      var map = {};
      merged.keywords = [];
      (Array.isArray(base.keywords) ? base.keywords : []).concat(Array.isArray(page.keywords) ? page.keywords : []).forEach(function (item) {
        var value = String(item || '').trim();
        var token = value.toLowerCase();
        if (!value || map[token]) return;
        map[token] = true;
        merged.keywords.push(value);
      });
    }

    return merged;
  }

  function buildCssBlock(selector, vars) {
    var lines = [];
    if (!vars) return '';
    Object.keys(vars).forEach(function (key) {
      if (!String(key || '').trim()) return;
      lines.push('  ' + key + ': ' + vars[key] + ';');
    });
    if (!lines.length) return '';
    return selector + ' {\n' + lines.join('\n') + '\n}';
  }

  function applyCssVariables() {
    var cssCfg = cfg.cssVariables || {};
    var css = [
      buildCssBlock(':root', cssCfg.root),
      buildCssBlock('[data-theme="light"]', cssCfg.light),
      buildCssBlock('[data-theme="dark"]', cssCfg.dark)
    ].filter(Boolean).join('\n\n');

    if (!css) return;

    var styleId = 'site-config-css-vars';
    var styleEl = document.getElementById(styleId);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;
  }

  function currentThemeColor() {
    var theme = document.documentElement.getAttribute('data-theme') || 'light';
    return theme === 'dark' ? (cfg.themeColorDark || '#0d0d0f') : (cfg.themeColorLight || '#ffffff');
  }

  function applySeo() {
    applyCssVariables();

    var path = normalizePath(window.location.pathname);
    var pageMeta = mergeMeta(cfg.pageMeta && cfg.pageMeta['*'], cfg.pageMeta && cfg.pageMeta[path]);
    var title = pageMeta.title || cfg.appTitle || cfg.siteName || 'Jagoan Project - Rest Api';
    var description = pageMeta.description || cfg.defaultDescription || title;
    var keywords = (pageMeta.keywords && pageMeta.keywords.length ? pageMeta.keywords : (cfg.defaultKeywords || [])).join(', ');
    var canonical = absoluteUrl(path === '/' ? '/' : path);
    var imageUrl = absoluteUrl(cfg.ogImagePath || '/jagoanproject.jpg');
    var faviconUrl = cfg.faviconPath || '/favicon.ico';

    document.title = title;

    upsertMeta('name', 'description', description);
    upsertMeta('name', 'keywords', keywords);
    upsertMeta('name', 'author', cfg.authorName || cfg.siteName || 'Jagoan Project');
    upsertMeta('name', 'robots', 'index, follow, max-image-preview:large');
    upsertMeta('name', 'googlebot', 'index, follow, max-image-preview:large');
    upsertMeta('name', 'theme-color', currentThemeColor());

    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:locale', 'id_ID');
    upsertMeta('property', 'og:site_name', cfg.siteName || title);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonical);
    upsertMeta('property', 'og:image', imageUrl);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', imageUrl);

    upsertLink('canonical', canonical);
    upsertLink('icon', faviconUrl, { type: 'image/x-icon' });
    upsertLink('shortcut icon', faviconUrl, { type: 'image/x-icon' });
    if (cfg.touchIconPath) {
      upsertLink('apple-touch-icon', cfg.touchIconPath);
    }

    var structuredData = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: cfg.appTitle || title,
          alternateName: [cfg.siteName || title, cfg.authorName || ''].filter(Boolean),
          url: canonical,
          description: description,
          image: imageUrl,
          inLanguage: 'id-ID'
        },
        {
          '@type': 'SoftwareApplication',
          name: cfg.appTitle || title,
          applicationCategory: 'DeveloperApplication',
          operatingSystem: 'Web',
          creator: cfg.authorName ? {
            '@type': 'Person',
            name: cfg.authorName
          } : undefined,
          description: description,
          url: canonical
        }
      ]
    };

    var scriptId = 'site-config-structured-data';
    var scriptEl = document.getElementById(scriptId);
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.type = 'application/ld+json';
      scriptEl.id = scriptId;
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(structuredData);
  }

  function watchThemeColor() {
    var observer = new MutationObserver(function () {
      upsertMeta('name', 'theme-color', currentThemeColor());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  onReady(function () {
    applySeo();
    watchThemeColor();
  });
})();
