// Local server: `npm run dev`, then open http://localhost:3000. Data lives in memory only.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

process.env.HOST_KEY ||= 'local-host';
const { GET, POST } = await import('./api/game.js');
const root = fileURLToPath(new URL('./public', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/api/game') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined });
    const out = await (req.method === 'POST' ? POST : GET)(request);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(Buffer.from(await out.arrayBuffer()));
  }
  let file = path.join(root, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!path.extname(file)) file += '.html';
  try {
    if (!file.startsWith(root)) throw new Error('outside');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404).end('Not found'); }
});
const port = Number(process.env.PORT ?? 3000);
server.listen(port, () => console.log(`Players: http://localhost:${port}/   Host: /host   TV: /tv   (host key: ${process.env.HOST_KEY})`));
