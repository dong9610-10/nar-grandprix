// tiny static server for the e2e tests: node serve.cjs <root> <port>
const http = require('http'), fs = require('fs'), path = require('path');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' };
module.exports = (root, port) => http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split('?')[0].split('#')[0])); fs.readFile(p.endsWith('/') ? p + 'index.html' : p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d); }); }).listen(port);
if (require.main === module) module.exports(process.argv[2], +process.argv[3] || 8765);
