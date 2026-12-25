import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { run, toObject } from '../lib/store.js';
import { GAMES, GRACE_MS, Oops, openRound, gameBoard, partyBoard } from '../lib/games.js';
import { clean } from '../lib/text.js';

// Everything except pictures lives in one hash, so each poll costs a single database command.
const DB = 'mg:party';
const picKey = (id) => `mg:pic:${id}`;
const KEEP = 7 * 24 * 3600; // everything deletes itself after a week
const MAX_PHOTO = 900_000;
const MAX_PLAYERS = 40;
const ENTRY_GAME = { photo: 'kid', lies: 'lies', cat: 'bingo' };

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const id = (n) => randomBytes(n).toString('hex');
const same = (a, b) => {
  const h = (s) => createHash('sha256').update(String(s)).digest();
  return timingSafeEqual(h(a), h(b));
};
const set = (field, value) => ['HSET', DB, field, JSON.stringify(value)];
const save = (...cmds) => run(...cmds, ['EXPIRE', DB, KEEP]);

function isHost(request) {
  const want = process.env.HOST_KEY; const got = request.headers.get('x-host-key');
  return Boolean(want && got && same(want, got));
}

async function load() {
  const [flat] = await run(['HGETALL', DB]);
  const all = toObject(flat);
  const d = { state: null, players: [], entries: {}, results: {}, zooms: [], prizes: [], moves: {}, moveFields: [] };
  if (all.state) d.state = JSON.parse(all.state);
  if (all.prizes) d.prizes = JSON.parse(all.prizes);
  for (const [k, raw] of Object.entries(all)) {
    const [kind, a, ...rest] = k.split(':');
    if (kind === 'p') d.players.push(JSON.parse(raw));
    else if (kind === 'e') (d.entries[a] ||= {})[rest[0]] = JSON.parse(raw);
    else if (kind === 'r') d.results[a] = JSON.parse(raw);
    else if (kind === 'z') d.zooms.push(JSON.parse(raw));
    else if (kind === 'm') { d.moveFields.push(k); if (a === d.state?.run) d.moves[rest.join(':')] = JSON.parse(raw); }
  }
  d.players.sort((x, y) => x.at - y.at);
  d.zooms.sort((x, y) => x.at - y.at);
  return d;
}

function whoami(request, players) {
  const [pid, secret] = (request.headers.get('x-player') || '').split('.');
  const me = players.find((p) => p.id === pid);
  return me && secret && same(me.secret, secret) ? me : null;
}
const phaseOf = (d, now = Date.now()) => (!d.state ? 'hub' : d.state.type === 'podium' ? 'podium' : GAMES[d.state.type].phase(d.state, d.moves, now));

function view(d, me, host) {
  const now = Date.now(); const { state: s, players, entries } = d; const phase = phaseOf(d, now);
  const out = {
    phase,
    players: players.map((p) => ({ id: p.id, name: p.name, has: Object.keys(ENTRY_GAME).filter((k) => entries[p.id]?.[k]) })),
    me: me && { id: me.id, name: me.name, entries: entries[me.id] || {} },
    party: partyBoard(players, d.results),
    played: Object.fromEntries(Object.entries(d.results).map(([type, r]) => [type, players.filter((p) => r.winners.includes(p.id)).map((p) => p.name)])),
    prizes: d.prizes,
  };
  if (host) {
    out.host = {
      rejoin: Object.fromEntries(players.map((p) => [p.id, `${p.id}.${p.secret}`])),
      photos: Object.fromEntries(players.map((p) => [p.id, entries[p.id]?.photo || null])),
      zooms: d.zooms.map((z) => ({ id: z.id, answer: z.answer })),
    };
  }
  if (phase === 'hub' || phase === 'podium') return out;
  Object.assign(out, { type: s.type, run: s.run, step: s.step, round: s.round, total: s.rounds?.length, duration: s.duration });
  if (phase === 'ready') out.startsIn = s.startsAt - now;
  if (phase === 'question') out.endsIn = Math.max(0, s.endsAt - now);
  if (phase !== 'final') Object.assign(out, GAMES[s.type].view(s, d.moves, players, me, phase, host));
  if (phase === 'reveal' || phase === 'final') out.board = gameBoard(s, d.moves, players);
  return out;
}

async function sendPhoto(key) {
  const [data] = await run(['GET', picKey(key)]);
  if (!data) throw new Oops('No photo', 404);
  return new Response(Buffer.from(data, 'base64'), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
function readPhoto(value) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(value || '');
  if (!m || m[1].length > MAX_PHOTO || !m[1].startsWith('/9j/')) throw new Oops('That photo could not be used. Try another one.');
  return m[1];
}
const storePic = (key, data) => [['SET', picKey(key), data], ['EXPIRE', picKey(key), KEEP]];

const photosClosed = (d) => d.state?.type === 'kid' && d.state.phase !== 'final';

const playerActions = {
  async join({ body, d }) {
    const name = clean(body.name, 20);
    if (!name) throw new Oops('Please type your name.');
    if (d.players.length >= MAX_PLAYERS) throw new Oops('The party is full.');
    if (body.photo && photosClosed(d)) throw new Oops('The game has started, so photos are closed. Join without one.');
    const photo = body.photo ? readPhoto(body.photo) : null;
    const pid = id(5);
    const [free] = await run(['HSETNX', DB, `n:${name.toLowerCase()}`, JSON.stringify(pid)]);
    if (!free) throw new Oops('Someone already joined with that name. Add an initial, or ask the host for your rejoin link.');
    const player = { id: pid, name, secret: id(12), at: Date.now() };
    await save(...(photo ? [...storePic(pid, photo), set(`e:${pid}:photo`, id(4))] : []), set(`p:${pid}`, player));
    return { token: `${pid}.${player.secret}` };
  },
  async entry({ body, d, me }) {
    const { kind } = body;
    if (!Object.hasOwn(ENTRY_GAME, kind)) throw new Oops('Unknown entry');
    if (d.state?.type === ENTRY_GAME[kind] && d.state.phase !== 'final') throw new Oops('That game is on right now, so entries are closed.');
    if (kind === 'photo') {
      const photo = readPhoto(body.photo);
      return void await save(...storePic(me.id, photo), set(`e:${me.id}:photo`, id(4)));
    }
    if (kind === 'cat') {
      const cat = clean(body.cat, 30);
      if (!cat) throw new Oops('Type a category first.');
      return void await save(set(`e:${me.id}:cat`, cat));
    }
    const [a, b, lie] = [body.a, body.b, body.lie].map((x) => clean(x, 100));
    if (!a || !b || !lie) throw new Oops('Fill in both truths and the lie.');
    if (new Set([a, b, lie].map((x) => x.toLowerCase())).size < 3) throw new Oops('Those need to be three different things.');
    await save(set(`e:${me.id}:lies`, { a, b, lie }));
  },
  async move({ body, d, me }) {
    const { state: s } = d;
    if (!s || body.run !== s.run || !GAMES[s.type]) throw new Oops('That game is over.');
    const writes = GAMES[s.type].move(s, d.moves, me, body, Date.now());
    await save(...writes.map(([op, field, value]) => [op, DB, `m:${s.run}:${field}`, JSON.stringify(value)]));
    return writes.reply;
  },
};

/** Saves the new state. When a game reaches its end, its party points are saved with it. */
async function commit(d, next) {
  const state = { ...next, step: (d.state?.step ?? 0) + 1 };
  const cmds = [set('state', state)];
  if (state.phase === 'final') {
    const board = gameBoard(state, d.moves, d.players);
    cmds.push(set(`r:${state.type}`, {
      party: Object.fromEntries(board.map((r) => [r.id, r.party])),
      winners: board.filter((r) => r.rank === 1 && r.score).map((r) => r.id),
    }));
  }
  await save(...cmds);
}
// `step` is what the host was looking at, so a double tap cannot skip anything.
const current = (d, body) => d.state && GAMES[d.state.type] && body.step === d.state.step;
const tweak = (action) => async ({ body, d }) => {
  if (!current(d, body)) return;
  const next = GAMES[d.state.type].host?.(d.state, action, body);
  if (next) await commit(d, next);
};

const hostActions = {
  async check() {},
  async start({ body, d }) {
    if (!['hub', 'final', 'podium'].includes(phaseOf(d))) throw new Oops('Finish or stop the current game first.');
    if (!Object.hasOwn(GAMES, body.type)) throw new Oops('Unknown game');
    if (!d.players.length) throw new Oops('Nobody has joined yet.');
    const s = { type: body.type, run: id(4), ...GAMES[body.type].setup(d, body.opts || {}) };
    if (d.moveFields.length) await run(['HDEL', DB, ...d.moveFields]);
    await commit(d, s.rounds ? openRound(s, d.players, 0) : s);
  },
  async next({ body, d }) {
    if (!current(d, body)) return;
    if (!['reveal', 'category', 'build', 'play'].includes(phaseOf(d))) return;
    await commit(d, GAMES[d.state.type].next(d.state, d.players, d.moves));
  },
  async reveal({ body, d }) {
    if (current(d, body) && phaseOf(d) === 'question') await commit(d, { ...d.state, endsAt: Date.now() - GRACE_MS });
  },
  async accept({ body, d }) {
    if (!current(d, body) || d.state.type !== 'zoom' || phaseOf(d) !== 'question') return;
    const writes = GAMES.zoom.accept(d.state, d.moves, body.id);
    await save(...writes.map(([op, f, v]) => [op, DB, `m:${d.state.run}:${f}`, JSON.stringify(v)]));
  },
  call: tweak('call'), skip: tweak('skip'), undo: tweak('undo'), redraw: tweak('redraw'),
  async hub() { await run(['HDEL', DB, 'state']); },
  async podium({ d }) {
    if (!['hub', 'final'].includes(phaseOf(d))) throw new Oops('Finish the current game first.');
    if (!Object.keys(d.results).length) throw new Oops('Play at least one game first.');
    await commit(d, { type: 'podium' });
  },
  async prizes({ body }) { await save(set('prizes', [0, 1, 2].map((i) => clean(body.prizes?.[i], 40)))); },
  async zoomAdd({ body, d }) {
    const answer = clean(body.answer, 80);
    if (!answer.replace(/[\s,]/g, '')) throw new Oops('Type what the picture is.');
    if (d.zooms.length >= 25) throw new Oops('That is plenty of pictures. Remove one first.');
    const focus = [0, 1].map((i) => Math.min(1, Math.max(0, Number(body.focus?.[i] ?? 0.5) || 0)));
    const z = { id: `z${id(4)}`, answer, focus, at: Date.now() };
    await save(...storePic(z.id, readPhoto(body.photo)), set(`z:${z.id}`, z));
  },
  async zoomRemove({ body, d }) {
    if (d.state?.type === 'zoom' && d.state.phase !== 'final') throw new Oops('Finish Zoom It first.');
    if (d.zooms.some((z) => z.id === body.id)) await run(['HDEL', DB, `z:${body.id}`], ['DEL', picKey(body.id)]);
  },
  async remove({ body, d }) {
    if (!['hub', 'final', 'podium'].includes(phaseOf(d))) throw new Oops('Finish or stop the current game first.');
    const p = d.players.find((x) => x.id === body.id);
    if (p) await run(['HDEL', DB, `p:${p.id}`, `n:${p.name.toLowerCase()}`, ...Object.keys(ENTRY_GAME).map((k) => `e:${p.id}:${k}`)], ['DEL', picKey(p.id)]);
  },
  async resetScores({ d }) {
    if (!['hub', 'final', 'podium'].includes(phaseOf(d))) throw new Oops('Finish or stop the current game first.');
    await run(['HDEL', DB, 'state', ...Object.keys(GAMES).map((t) => `r:${t}`)]);
  },
  async wipe({ d }) { await run(['DEL', DB, ...d.players.map((p) => picKey(p.id)), ...d.zooms.map((z) => picKey(z.id))]); },
};

async function guard(work) {
  try { return await work(); } catch (e) {
    if (e instanceof Oops) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong. Try again in a moment.' }, 500);
  }
}

export const GET = (request) => guard(async () => {
  const q = new URL(request.url).searchParams;
  if (q.has('qr')) {
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
    const proto = request.headers.get('x-forwarded-proto') || 'http';
    const svg = await QRCode.toString(`${proto}://${host}/`, { type: 'svg', margin: 1, color: { dark: '#0b2a1e', light: '#f8efd8' } });
    return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
  }
  const d = await load();
  const me = whoami(request, d.players);
  const host = isHost(request);
  if (q.has('photo')) {
    const want = q.get('photo');
    if (want === 'me' && me) return sendPhoto(me.id);
    if (want === 'round') {
      const s = d.state; const r = s?.rounds?.[s.round];
      const key = s?.type === 'kid' ? r?.owner : r?.pic;
      if (!key || !['question', 'reveal'].includes(phaseOf(d)) || q.get('run') !== s.run || Number(q.get('round')) !== s.round) throw new Oops('Not yet', 403);
      return sendPhoto(key);
    }
    if (host && (d.players.some((p) => p.id === want) || d.zooms.some((z) => z.id === want))) return sendPhoto(want);
    throw new Oops('Not allowed', 403);
  }
  return json(view(d, me, host));
});

export const POST = (request) => guard(async () => {
  let body;
  try { body = await request.json(); } catch { throw new Oops('Bad request'); }
  const own = (o) => (Object.hasOwn(o, String(body?.action)) ? o[body.action] : null);
  const forHost = own(hostActions);
  const work = forHost || own(playerActions);
  if (!work) throw new Oops('Unknown action');
  if (forHost && !isHost(request)) throw new Oops('Wrong host key.', 401);
  const d = await load();
  const me = whoami(request, d.players);
  if (!forHost && body.action !== 'join' && !me) throw new Oops('Please join again.', 401);
  return json({ ok: true, ...(await work({ body, d, me })) });
});
