import { once } from 'node:events';
import assert from 'node:assert/strict';
process.env.PORT = '0'; process.env.READY_MS = '250';
const { server } = await import('../dev.js');
if (!server.listening) await once(server, 'listening');
export const base = `http://localhost:${server.address().port}/api/game`;
export const HOST = { 'x-host-key': 'local-host' };
export const jpg = (n) => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`photo-${n}`)]).toString('base64');
export const post = async (body, headers = {}) => { const r = await fetch(base, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
export const get = async (headers = {}) => (await fetch(base, { headers })).json();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const close = () => server.close();
export const host = async (action, extra = {}) => { const r = await post({ action, ...extra }, HOST); assert.equal(r.status, 200, `${action}: ${r.error}`); return r; };
export const step = async (action, extra = {}) => host(action, { ...extra, step: (await get()).step });
export async function crowd(n = 10) {
  return Promise.all([...Array(n)].map(async (_, i) => {
    const r = await post({ action: 'join', name: `P${i}` });
    return { i, id: r.token.split('.')[0], secret: r.token.split('.')[1], h: { 'x-player': r.token } };
  }));
}
export async function open() { let s = await get(); if (s.phase === 'ready') { await sleep(s.startsIn + 25); s = await get(); } assert.equal(s.phase, 'question'); return s; }
