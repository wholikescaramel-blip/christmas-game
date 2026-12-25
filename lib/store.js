// Tiny Redis client: Upstash over HTTP when deployed, in-memory for local play and tests.
const env = process.env;
const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;

const mem = new Map();
const hash = (k) => mem.get(k) || mem.set(k, new Map()).get(k);
const memory = {
  GET: (k) => mem.get(k) ?? null,
  SET: (k, v) => (mem.set(k, String(v)), 'OK'),
  DEL: (...ks) => ks.filter((k) => mem.delete(k)).length,
  HGETALL: (k) => [...(mem.get(k) || [])].flat(),
  HSET: (k, f, v) => (hash(k).set(f, String(v)), 1),
  HSETNX: (k, f, v) => (hash(k).has(f) ? 0 : (hash(k).set(f, String(v)), 1)),
  HDEL: (k, ...fs) => fs.filter((f) => mem.get(k)?.delete(f)).length,
  EXPIRE: () => 1,
};

/** Run several commands in one round trip: run(['GET','a'], ['HGETALL','b']) */
export async function run(...cmds) {
  if (!url || !token) {
    if (env.VERCEL) throw new Error('Database is not connected');
    return cmds.map(([op, ...args]) => memory[op](...args));
  }
  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!res.ok) throw new Error(`Database error ${res.status}`);
  return (await res.json()).map((r) => {
    if (r.error) throw new Error(`Database error: ${r.error}`);
    return r.result;
  });
}

export function toObject(flat) {
  const out = {};
  for (let i = 0; i < (flat || []).length; i += 2) out[flat[i]] = flat[i + 1];
  return out;
}
