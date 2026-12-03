// Servidor estático mínimo de la raíz del repo → http://0.0.0.0:3000/ (abrir a 1440×900)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const T = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};
http.createServer((q, s) => {
  let reqPath = '/';
  try { reqPath = decodeURIComponent((q.url || '/').split('?')[0]); } catch { s.writeHead(400).end(); return; }
  let f = path.resolve(ROOT, '.' + reqPath);
  if (!f.startsWith(ROOT)) { s.writeHead(403).end(); return; }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html');
  s.writeHead(200, { 'content-type': T[path.extname(f).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(s);
}).listen(PORT, HOST, () => console.log(`http://${HOST}:${PORT}/`));
