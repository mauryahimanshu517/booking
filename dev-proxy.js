/* Villa Paulina — local dev CORS proxy.
 *
 * Run:  node dev-proxy.js
 *
 * Forwards http://localhost:8787/foo.php  →  https://sentive.nl/api/public/endpoints/foo.php
 * and strips the browser Origin header so the upstream origin check passes.
 * If sentive.nl still rejects (still returns "Origin not allowed"), set an
 * allowed origin explicitly:
 *
 *   VP_ORIGIN=https://your-whitelisted-domain.com node dev-proxy.js
 */

const http  = require('http');
const https = require('https');
const { URL } = require('url');

const PORT     = 8787;
const UPSTREAM = 'https://sentive.nl/api/public/endpoints';
const ORIGIN_OVERRIDE = process.env.VP_ORIGIN || '';

const server = http.createServer((req, res) => {
  // CORS for the browser calling this proxy.
  res.setHeader('Access-Control-Allow-Origin',  req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS'){
    res.writeHead(204);
    res.end();
    return;
  }

  const target = new URL(UPSTREAM + req.url);

  const headers = { ...req.headers };
  delete headers.host;
  delete headers.origin;
  delete headers.referer;
  delete headers['sec-fetch-mode'];
  delete headers['sec-fetch-site'];
  delete headers['sec-fetch-dest'];
  delete headers['sec-ch-ua'];
  delete headers['sec-ch-ua-mobile'];
  delete headers['sec-ch-ua-platform'];
  if (ORIGIN_OVERRIDE) headers.origin = ORIGIN_OVERRIDE;

  const upstreamReq = https.request({
    hostname: target.hostname,
    path:     target.pathname + target.search,
    method:   req.method,
    headers,
  }, upstreamRes => {
    // Drop upstream CORS headers — we set our own above.
    for (const [k, v] of Object.entries(upstreamRes.headers)){
      if (k.toLowerCase().startsWith('access-control-')) continue;
      res.setHeader(k, v);
    }
    res.writeHead(upstreamRes.statusCode);
    upstreamRes.pipe(res);
  });

  upstreamReq.on('error', err => {
    console.error('[VP proxy] upstream error:', err.message);
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'error', message: 'Proxy upstream error: ' + err.message }));
  });

  req.pipe(upstreamReq);
});

server.listen(PORT, () => {
  console.log(`[VP proxy] http://localhost:${PORT}  →  ${UPSTREAM}`);
  if (ORIGIN_OVERRIDE){
    console.log(`[VP proxy] forwarding Origin: ${ORIGIN_OVERRIDE}`);
  } else {
    console.log('[VP proxy] Origin header stripped. If upstream still returns');
    console.log('           "Origin not allowed", restart with:');
    console.log('             VP_ORIGIN=https://your-whitelisted-domain.com node dev-proxy.js');
  }
});
