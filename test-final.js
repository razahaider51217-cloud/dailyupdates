// Final verification: all six feeds through rss2json (the site's primary path)
const FEEDS = [
  ['top',      'http://rss.cnn.com/rss/cnn_topstories.rss'],
  ['politics', 'https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml'],
  ['local',    'https://abc7ny.com/feed/'],
  ['sports',   'http://www.espn.com/espn/rss/news'],
  ['business', 'http://feeds.marketwatch.com/marketwatch/topstories/'],
  ['tech',     'https://techcrunch.com/feed/']
];

async function test(id, url) {
  const api = 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(url);
  try {
    const res = await fetch(api, { signal: AbortSignal.timeout(20000) });
    const data = await res.json();
    const first = ((data.items || [{}])[0].title || '').slice(0, 60);
    return [id.padEnd(9), 'status=' + data.status, 'items=' + (data.items || []).length, '| first: ' + first].join(' ');
  } catch (e) {
    return id.padEnd(9), 'EXC', e.message;
  }
}

(async () => {
  const results = await Promise.allSettled(FEEDS.map(([id, url]) => test(id, url)));
  for (const r of results) console.log(r.status === 'fulfilled' ? r.value : 'REJECTED');
})();
