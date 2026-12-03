// Captures du README : node docs/captures/capturer.cjs app docs/captures (nécessite playwright).
// Prix carburant simulés (3 stations fictives à Paris), bornes = app/data/bornes.json (exemple).
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.argv[2], OUT = process.argv[3];
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json' };
const srv = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': types[path.extname(p)] || 'text/plain'}); r.end(d); }); }).listen(8099);
const now = new Date().toISOString();
const st = (id, a, v, lat, lon, p) => ({ id, adresse: a, ville: v, geom: { lat, lon }, sp95_prix: p, gazole_prix: p - 0.08, e10_prix: p - 0.05, sp95_maj: now, gazole_maj: now, e10_maj: now });
const fuel = { results: [ st(1,'12 rue de Rivoli','Paris',48.857,2.345,1.94), st(2,'3 quai de la Tournelle','Paris',48.851,2.354,1.99), st(3,'40 bd Sébastopol','Paris',48.862,2.350,1.97) ] };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, geolocation: { latitude: 48.8566, longitude: 2.3422 }, permissions: ['geolocation'], locale: 'fr-FR', serviceWorkers: 'block' });
  await ctx.route('**/data.economie.gouv.fr/**', (r) => r.fulfill({ json: fuel, headers: { 'access-control-allow-origin': '*' } }));
  const pg = await ctx.newPage();
  pg.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
  for (const v of ['verdict', 'autour', 'reglages']) {
    await pg.goto(`http://localhost:8099/#${v}`); await pg.waitForTimeout(1500);
    if (v === 'verdict') { await pg.fill('#prix-borne', '0.44'); await pg.locator('#prix-borne').dispatchEvent('input'); await pg.waitForTimeout(800); await pg.locator('#carte-verdict').scrollIntoViewIfNeeded(); await pg.evaluate(() => window.scrollBy(0, 120)); await pg.waitForTimeout(300); }
    await pg.screenshot({ path: `${OUT}/${v}.png`, fullPage: false });
  }
  await b.close(); srv.close();
})();
