# Daily News Updates

An independent, ad-supported daily digest of top USA headlines across politics, local news, sports, business & finance, and tech.

Built with vanilla HTML, CSS, and JavaScript (no build step) — deployable to any static host (e.g., DigitalOcean App Platform, Netlify, GitHub Pages).

## Features
- Six categories (Top Stories, Politics, Local News, Sports, Business & Finance, Tech)
- Auto-updated from **free public RSS feeds** (no API key required)
- Source attribution on every story (links back to the original publisher)
- Light / dark mode, responsive layout, fast static delivery
- Google AdSense-compliant structure (consent banner, ad slot, privacy policy, terms, about, contact)

## How the news loads
1. Primary: [rss2json.com](https://rss2json.com) free tier converts RSS → JSON.
2. Fallback (if the primary is slow/down): multiple CORS proxies plus a built-in XML parser.

> For production, grab a free API key from rss2json.com and append `&api_key=YOUR_KEY` in `js/app.js` → `fetchViaRss2Json`.

## Run locally
Open `index.html` in a browser, or serve it:
```
node test-serve.js   # serves on http://127.0.0.1:8123 and runs a smoke test
```

## Google AdSense setup
1. Get your ad code from Google AdSense.
2. Replace the contents of `#ad-banner-top` in `index.html` with your `<ins class="adsbygoogle" ...>` snippet.
3. Update the placeholder canonical URL / contact email / mailing address in the HTML to your real values.

## Sources
CNN · The New York Times · ABC7 New York · ESPN · MarketWatch · TechCrunch
