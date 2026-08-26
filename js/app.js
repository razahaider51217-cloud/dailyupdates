/* ============ Daily News Updates — app logic ============ */
/*
 * Free news sources (public RSS feeds, no API key required):
 *  - Primary converter : rss2json.com free tier  (https://rss2json.com)
 *  - Fallback converter: allorigins.win raw proxy + browser XML parser
 */

const CATEGORIES = [
  { id: 'top',      label: 'Top Stories',        source: 'CNN',                 feed: 'http://rss.cnn.com/rss/cnn_topstories.rss' },
  { id: 'politics', label: 'Politics',           source: 'The New York Times',  feed: 'https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml' },
  { id: 'local',    label: 'Local News',         source: 'ABC7 New York',       feed: 'https://abc7ny.com/feed/' },
  { id: 'sports',   label: 'Sports',             source: 'ESPN',                feed: 'http://www.espn.com/espn/rss/news' },
  { id: 'business', label: 'Business & Finance', source: 'MarketWatch',         feed: 'http://feeds.marketwatch.com/marketwatch/topstories/' },
  { id: 'tech',     label: 'Tech',               source: 'TechCrunch',          feed: 'https://techcrunch.com/feed/' }
];

const ICONS = {
  top: '<path d="M4 4h16v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  politics: '<path d="M3 21h18M4 18h16M6 18v-8M10 18v-8M14 18v-8M18 18v-8M3 10l9-5 9 5H3z"/>',
  local: '<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  sports: '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1"/>',
  business: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  tech: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/>'
};

const MAX_ITEMS = 12;
const FETCH_TIMEOUT_MS = 15000;
const fetchOpts = () => ({ cache: 'no-store', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
const cache = {}; // category id -> items (per session)

let activeCategory = CATEGORIES[0].id;

/* ---------- DOM refs ---------- */
const gridEl     = document.getElementById('articles');
const loadingEl  = document.getElementById('loading-state');
const errorEl    = document.getElementById('error-state');
const sourceEl   = document.getElementById('category-source');
const updatedEl  = document.getElementById('last-updated');
const tabs       = Array.from(document.querySelectorAll('.tab'));

/* ---------- Fetching ---------- */
async function fetchViaRss2Json(feedUrl) {
  const api = 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feedUrl);
  const res = await fetch(api, fetchOpts());
  if (!res.ok) throw new Error('rss2json HTTP ' + res.status);
  const data = await res.json();
  if (data.status !== 'ok') throw new Error(data.message || 'rss2json error');
  const items = (data.items || []).slice(0, MAX_ITEMS).map(item => ({
    title: item.title || '',
    link: item.link || '#',
    snippet: stripHtml(item.description || ''),
    image: item.thumbnail || (item.enclosure && item.enclosure.link) || firstImageUrl(item.description) || '',
    publishedAt: item.pubDate ? new Date(item.pubDate) : null
  }));
  if (!items.length) throw new Error('rss2json returned no items');
  return items;
}

// Multiple CORS proxies tried in order (in case one is slow or down)
const CORS_PROXIES = [
  u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
  u => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
  u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u)
];

async function fetchFeedXml(feedUrl) {
  let lastErr = null;
  for (const build of CORS_PROXIES) {
    try {
      const res = await fetch(build(feedUrl), fetchOpts());
      if (!res.ok) throw new Error('proxy HTTP ' + res.status);
      const text = await res.text();
      if (text && /<\?xml|<rss|<feed/i.test(text)) return text;
      throw new Error('proxy returned non-XML content');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('all proxies failed');
}

async function fetchViaAllOrigins(feedUrl) {
  const xmlText = await fetchFeedXml(feedUrl);
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('XML parse error');

  // RSS 2.0 (<item>)
  const rssItems = Array.from(doc.querySelectorAll('item'));
  if (rssItems.length) {
    return rssItems.slice(0, MAX_ITEMS).map(item => ({
      title: textOf(item, 'title'),
      link: textOf(item, 'link'),
      snippet: stripHtml(textOf(item, 'description')),
      image: firstImageInItem(item) || firstImageUrl(textOf(item, 'description')),
      publishedAt: parseDate(textOf(item, 'pubDate'))
    }));
  }

  // Atom (<entry>) fallback
  const entries = Array.from(doc.querySelectorAll('entry'));
  return entries.slice(0, MAX_ITEMS).map(entry => {
    const linkEl = entry.querySelector("link[rel='alternate']") || entry.querySelector('link');
    const dateEl = entry.querySelector('published') || entry.querySelector('updated');
    const textEl = entry.querySelector('summary') || entry.querySelector('content');
    return {
      title: (entry.querySelector('title') ? entry.querySelector('title').textContent : '').trim(),
      link: linkEl ? (linkEl.getAttribute('href') || '') : '',
      snippet: stripHtml(textEl ? textEl.textContent : ''),
      image: firstImageUrl(textEl ? textEl.textContent : ''),
      publishedAt: parseDate(dateEl ? dateEl.textContent : '')
    };
  });
}

async function loadCategory(id) {
  const cat = CATEGORIES.find(c => c.id === id);
  if (!cat) return;
  sourceEl.textContent = 'Headlines sourced from ' + cat.source + ' (public RSS feed).';
  loadingEl.hidden = false;
  errorEl.hidden = true;
  renderSkeleton();

  try {
    let items = null;
    try {
      items = await fetchViaRss2Json(cat.feed);
    } catch (e) {
      items = await fetchViaAllOrigins(cat.feed); // fallback path
    }
    if (!items.length) throw new Error('No items returned');
    cache[id] = { items, fetchedAt: Date.now() };
    renderItems(items);
  } catch (err) {
    errorEl.textContent = 'Could not load the latest headlines right now. Please check your connection and try again in a moment.';
    errorEl.hidden = false;
  } finally {
    loadingEl.hidden = true;
  }
}

/* ---------- Rendering ---------- */
function renderItems(items) {
  gridEl.innerHTML = items.map((item, idx) => {
    const safeTitle = escapeHtml(item.title);
    const safeSnippet = escapeHtml(item.snippet);
    const featured = idx === 0 ? ' card--featured' : '';
    const cat = getActiveCat();
    const imgUrl = sanitizeImage(item.image);
    const media = imgUrl
      ? '<div class="card-img-wrap"><img class="card-img" src="' + escapeAttr(imgUrl) + '" alt="" loading="lazy" onerror="this.remove()"></div>'
      : '<div class="card-img-wrap card-img-placeholder">' +
          '<span class="placeholder-svg"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[cat.id] || '') + '</svg></span>' +
          '<span class="placeholder-label">' + escapeHtml(cat.label) + '</span>' +
        '</div>';
    return (
      '<article class="card' + featured + '">' +
        media +
        '<div class="card-accent"></div>' +
        '<div class="card-body">' +
          '<div class="card-meta">' +
            '<span class="card-source">' + escapeHtml(sourceName(item)) + '</span>' +
            '<time datetime="' + (item.publishedAt ? item.publishedAt.toISOString() : '') + '">' + relTime(item.publishedAt) + '</time>' +
          '</div>' +
          '<h2 class="card-title"><a href="' + escapeAttr(item.link) + '" target="_blank" rel="noopener">' + safeTitle + '</a></h2>' +
          (safeSnippet ? '<p class="card-snippet">' + safeSnippet + '…</p>' : '') +
          '<a class="card-link" href="' + escapeAttr(item.link) + '" target="_blank" rel="noopener">Read at ' + escapeHtml(sourceName(item)) + ' &rarr;</a>' +
        '</div>' +
      '</article>'
    );
  }).join('');

  updatedEl.textContent = 'Last updated: ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function renderSkeleton(count) {
  const n = count || 8;
  let html = '';
  for (let i = 0; i < n; i++) {
    html += '<div class="skeleton"><div class="sk-img"></div><div class="sk-line"></div><div class="sk-line short"></div></div>';
  }
  gridEl.innerHTML = html;
}

function sourceName(item) {
  const cat = CATEGORIES.find(c => c.id === activeCategory);
  return (cat && cat.source) || 'Source';
}

/* ---------- Helpers ---------- */
function stripHtml(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  return (div.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 240);
}

function textOf(item, tag) {
  const el = item.getElementsByTagName(tag)[0];
  return el ? (el.textContent || '').trim() : '';
}

function firstImageInItem(item) {
  const media = item.getElementsByTagName('media:content')[0] || item.getElementsByTagName('media:thumbnail')[0];
  if (media && media.getAttribute('url')) return media.getAttribute('url');
  const enc = item.getElementsByTagName('enclosure')[0];
  if (enc && /^https?:\/\/.+\.(jpe?g|png|gif|webp)(\?|$)/i.test(enc.getAttribute('url') || '')) {
    return enc.getAttribute('url');
  }
  return '';
}

function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function relTime(date) {
  if (!date) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + ' min ago';
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + ' hr' + (hrs > 1 ? 's' : '') + ' ago';
  const days = Math.floor(hrs / 24);
  if (days < 7) return days + ' day' + (days > 1 ? 's' : '') + ' ago';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function escapeAttr(str) {
  return escapeHtml(str);
}

/* Grab the first http(s) image URL that appears in HTML */
function firstImageUrl(html) {
  const m = (html || '').match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : '';
}

function getActiveCat() {
  return CATEGORIES.find(c => c.id === activeCategory) || CATEGORIES[0];
}

/* Keep image URLs http(s) only; upgrade http->https to avoid mixed-content blocking */
function sanitizeImage(url) {
  if (!/^https?:\/\//i.test(url)) return '';
  return url.replace(/^http:\/\//i, 'https://');
}

/* ---------- Tabs & refresh ---------- */
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    const id = tab.dataset.category;
    if (id === activeCategory) return;
    activeCategory = id;
    tabs.forEach(t => {
      t.classList.toggle('active', t === tab);
      t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
    });
    const cached = cache[id];
    if (cached && Date.now() - cached.fetchedAt < 10 * 60 * 1000) {
      const cat = CATEGORIES.find(c => c.id === id);
      sourceEl.textContent = 'Headlines sourced from ' + cat.source + ' (public RSS feed).';
      renderItems(cached.items);
    } else {
      loadCategory(id);
    }
  });
});

const refreshBtn = document.getElementById('refresh-btn');
if (refreshBtn) refreshBtn.addEventListener('click', () => loadCategory(activeCategory));

/* ---------- Consent banner ---------- */
(function initConsent() {
  const banner = document.getElementById('consent-banner');
  if (!banner) return;
  if (localStorage.getItem('dnu-consent') === 'accepted') banner.style.display = 'none';
  const accept = () => { localStorage.setItem('dnu-consent', 'accepted'); banner.style.display = 'none'; };
  document.getElementById('consent-accept').addEventListener('click', accept);
  document.getElementById('consent-dismiss').addEventListener('click', () => { location.href = 'privacy-policy.html'; });
})();

/* ---------- Footer year ---------- */
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

/* ---------- Dark mode toggle ---------- */
(function initTheme() {
  const toggle = document.getElementById('theme-toggle');
  if (!toggle) return;
  const root = document.documentElement;
  const saved = localStorage.getItem('dnu-theme');
  if (saved) { root.setAttribute('data-theme', saved); toggle.textContent = saved === 'dark' ? '☀️' : '🌙'; }
  toggle.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    localStorage.setItem('dnu-theme', next);
    toggle.textContent = next === 'dark' ? '☀️' : '🌙';
  });
})();

/* ---------- Initial load (home page only) ---------- */
if (gridEl && loadingEl && errorEl && sourceEl && updatedEl) {
  loadCategory(activeCategory);
}

