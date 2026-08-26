// Local smoke test: serve the site and check every page/asset returns 200
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  let file = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  try {
    const data = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(404);
    res.end('not found');
  }
});

server.listen(8123, async () => {
  const paths = ['/', '/about.html', '/contact.html', '/privacy-policy.html', '/terms-of-use.html', '/css/styles.css', '/js/app.js'];
  for (const p of paths) {
    try {
      const r = await fetch('http://127.0.0.1:8123' + p);
      const body = await r.text();
      console.log((r.status === 200 ? 'OK  ' : 'FAIL') , String(r.status).padEnd(4), p, '(' + body.length + ' bytes)');
    } catch (e) {
      console.log('FAIL', p, e.message);
    }
  }
  // basic sanity: index references css/js and has tabs
  const idx = await (await fetch('http://127.0.0.1:8123/')).text();
  console.log('index has css link:', idx.includes('css/styles.css'));
  console.log('index has app.js :', idx.includes('js/app.js'));
  console.log('index has 6 tabs :', (idx.match(/data-category/g) || []).length === 6);
  console.log('index has consent :', idx.includes('consent-banner'));
  console.log('index has ad slot :', idx.includes('ad-banner-top'));
  console.log('subpage .page css :', (await (await fetch('http://127.0.0.1:8123/about.html')).text()).includes('class="page"'));
  server.close();
});
