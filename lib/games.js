// Rules for every game. Nothing here touches the network or the database.
import { randomInt } from 'node:crypto';
import { MOVIES, PICTURES } from './content.js';
import { matches, matchesAny } from './text.js';

export const READY_MS = Number(process.env.READY_MS ?? 3000);
export const GRACE_MS = 600;
export class Oops extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const between = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || d));
const nameOf = (players, id) => players.find((p) => p.id === id)?.name ?? 'Someone';

/** Splits this run's moves, keyed "round:who", down to one round. */
const inRound = (moves, round) => Object.fromEntries(Object.entries(moves)
  .filter(([k]) => k.startsWith(`${round}:`)).map(([k, v]) => [k.slice(String(round).length + 1), v]));

export function openRound(s, players, round) {
  const startsAt = Date.now() + READY_MS;
  return {
    ...s, phase: 'question', round, startsAt, endsAt: startsAt + s.duration,
    eligible: players.map((p) => p.id).filter((id) => id !== s.rounds[round].owner),
  };
}
function timed(s, done, now) {
  if (s.phase !== 'question') return s.phase;
  if (now < s.startsAt) return 'ready';
  return done || now >= s.endsAt + GRACE_MS ? 'reveal' : 'question';
}
function advance(s, players) {
  return s.round === s.rounds.length - 1 ? { ...s, phase: 'final' } : openRound(s, players, s.round + 1);
}
function checkOpen(s, body, now) {
  if (s.phase !== 'question' || body.round !== s.round || now < s.startsAt || now > s.endsAt + GRACE_MS) throw new Oops('Too late for this one!');
}

/* ---------- Multiple choice: childhood photos, two truths and a lie, emoji movies ---------- */
const speedPoints = (r, vote, duration) => (vote?.choice !== r.answer ? 0
  : 500 + Math.round(500 * (1 - Math.min(1, Math.max(0, vote.ms / duration)))));

const quiz = {
  phase(s, moves, now) {
    const cast = inRound(moves, s.round);
    return timed(s, s.eligible?.length > 0 && s.eligible.every((id) => cast[id]), now);
  },
  move(s, moves, me, body, now) {
    checkOpen(s, body, now);
    if (!s.eligible.includes(me.id)) throw new Oops('You are sitting this one out.');
    if (!s.rounds[s.round].options.some((o) => o.id === body.choice)) throw new Oops('Pick one of the answers.');
    return [['HSETNX', `${s.round}:${me.id}`, { choice: body.choice, ms: now - s.startsAt }]];
  },
  next: advance,
  scores(s, moves) {
    const out = {};
    for (const [k, vote] of Object.entries(moves)) {
      const [r, id] = k.split(':');
      if (Number(r) <= s.round) out[id] = (out[id] || 0) + speedPoints(s.rounds[r], vote, s.duration);
    }
    return out;
  },
  view(s, moves, players, me, phase) {
    const r = s.rounds[s.round]; const cast = inRound(moves, s.round); const out = {};
    if (me) {
      out.mine = r.owner === me.id;
      out.canVote = s.eligible.includes(me.id);
      out.myChoice = cast[me.id]?.choice ?? null;
    }
    if (phase === 'question' || phase === 'reveal') {
      out.prompt = r.prompt; out.options = r.options;
      out.votedCount = Object.keys(cast).length; out.voterCount = s.eligible.length;
    }
    if (phase === 'reveal') {
      out.answer = r.answer;
      out.answerText = r.options.find((o) => o.id === r.answer).label;
      out.options = r.options.map((o) => ({ ...o, voters: Object.keys(cast).filter((v) => cast[v].choice === o.id).map((v) => nameOf(players, v)) }));
      if (me) out.myPoints = speedPoints(r, cast[me.id], s.duration);
    }
    return out;
  },
};

const kid = {
  ...quiz,
  setup({ players, entries }, opts) {
    const owners = shuffle(players.filter((p) => entries[p.id]?.photo).map((p) => p.id));
    if (owners.length < 2) throw new Oops('You need at least 2 childhood photos.');
    const others = players.filter((p) => !owners.includes(p.id)).map((p) => p.id);
    // Wrong options favour people not revealed yet, so elimination helps less.
    const rounds = owners.map((owner, i) => {
      const wrong = [...shuffle(owners.slice(i + 1)), ...shuffle(owners.slice(0, i)), ...shuffle(others)].slice(0, 3);
      return { owner, answer: owner, prompt: { photo: true }, options: shuffle([owner, ...wrong]).map((id) => ({ id, label: nameOf(players, id) })) };
    });
    return { rounds, duration: between(opts.seconds, 5, 60, 20) * 1000 };
  },
};

const lies = {
  ...quiz,
  setup({ players, entries }, opts) {
    const authors = shuffle(players.filter((p) => entries[p.id]?.lies));
    if (authors.length < 2) throw new Oops('You need at least 2 people with two truths and a lie.');
    const rounds = authors.map((p) => {
      const { a, b, lie } = entries[p.id].lies;
      const mixed = shuffle([a, b, lie].map((label, i) => ({ label, lie: i === 2 })));
      return { owner: p.id, prompt: { who: p.name }, options: mixed.map((o, i) => ({ id: `s${i}`, label: o.label })), answer: `s${mixed.findIndex((o) => o.lie)}` };
    });
    return { rounds, duration: between(opts.seconds, 5, 90, 30) * 1000 };
  },
};

const emoji = {
  ...quiz,
  setup(_, opts) {
    const kinds = MOVIES[opts.pack] ? [opts.pack] : ['bollywood', 'hollywood'];
    const count = between(opts.count, 3, 20, 10);
    const pools = kinds.map((k) => shuffle(MOVIES[k]).slice(0, Math.ceil(count / kinds.length)).map(([clue, title]) => ({ k, clue, title })));
    const rounds = shuffle(pools.flat()).slice(0, count).map(({ k, clue, title }) => {
      const wrong = shuffle(MOVIES[k].filter((m) => m[1] !== title)).slice(0, 3).map((m) => m[1]);
      const options = shuffle([title, ...wrong]).map((label, i) => ({ id: `m${i}`, label }));
      return { prompt: { emoji: clue, pack: k }, options, answer: options.find((o) => o.label === title).id };
    });
    return { rounds, duration: between(opts.seconds, 5, 60, 20) * 1000 };
  },
};

/* ---------- Zoom It ---------- */
export const SCALES = [9, 6.5, 4.6, 3.2, 2.2, 1.5];
const zoomPoints = (ms, stageMs) => 1000 - 150 * Math.min(SCALES.length - 1, Math.max(0, Math.floor(ms / stageMs)));

const zoom = {
  setup({ zooms }, opts) {
    const mine = shuffle(zooms).map((z) => ({ pic: z.id, focus: z.focus, answer: z.answer }));
    const starters = shuffle(PICTURES).map(([glyph, answer], i) => ({ glyph, answer, tint: i % 5, focus: [0.36 + randomInt(28) / 100, 0.36 + randomInt(28) / 100] }));
    const rounds = shuffle((opts.pack === 'mine' ? mine : [...mine, ...starters]).slice(0, between(opts.count, 1, 20, 8)));
    if (!rounds.length) throw new Oops('Add a picture first, or include the starter pictures.');
    const stageMs = between(opts.seconds, 3, 20, 7) * 1000;
    return { rounds, stageMs, duration: stageMs * SCALES.length };
  },
  phase: (s, moves, now) => timed(s, Boolean(moves[`${s.round}:win`]), now),
  move(s, moves, me, body, now) {
    checkOpen(s, body, now);
    if (moves[`${s.round}:win`]) throw new Oops('Someone just got it!');
    const text = String(body.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!text) throw new Oops('Type a guess first.');
    const guess = { id: me.id, text, ms: now - s.startsAt };
    const right = matchesAny(s.rounds[s.round].answer, text);
    return Object.assign([
      ['HSET', `${s.round}:${me.id}`, guess],
      ...(right ? [['HSETNX', `${s.round}:win`, guess]] : []),
    ], { reply: { right } });
  },
  accept(s, moves, id) {
    const guess = moves[`${s.round}:${id}`];
    return guess ? [['HSETNX', `${s.round}:win`, guess]] : [];
  },
  next: advance,
  scores(s, moves) {
    const out = {};
    for (let r = 0; r <= s.round; r++) {
      const w = moves[`${r}:win`];
      if (w) out[w.id] = (out[w.id] || 0) + zoomPoints(w.ms, s.stageMs);
    }
    return out;
  },
  view(s, moves, players, me, phase, host) {
    const r = s.rounds[s.round]; const cast = inRound(moves, s.round);
    if (phase === 'ready') return {};
    const out = { stageMs: s.stageMs, scales: SCALES, picture: { glyph: r.glyph, tint: r.tint, photo: Boolean(r.pic), focus: r.focus } };
    out.guesses = Object.entries(cast).filter(([k]) => k !== 'win').map(([, g]) => g).sort((a, b) => b.ms - a.ms)
      .slice(0, 8).map((g) => ({ id: g.id, name: nameOf(players, g.id), text: g.text }));
    if (host || phase === 'reveal') out.answerText = r.answer.split(',')[0].trim();
    if (phase === 'reveal') {
      const w = cast.win;
      out.winner = w ? { id: w.id, name: nameOf(players, w.id), points: zoomPoints(w.ms, s.stageMs) } : null;
    }
    return out;
  },
};

/* ---------- Make your own bingo ---------- */
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
/** Marks a card against the host's answers. lineAt = how many answers it took to get the first line. */
export function markCard(words, calls) {
  const hitAt = words.map((w) => calls.findIndex((c) => c.split(',').some((part) => matches(w, part))));
  const done = LINES.filter((l) => l.every((i) => hitAt[i] >= 0));
  return {
    marks: hitAt.map((h) => h >= 0),
    marked: hitAt.filter((h) => h >= 0).length,
    lines: done.length,
    lineAt: done.length ? Math.min(...done.map((l) => Math.max(...l.map((i) => hitAt[i])))) + 1 : null,
  };
}
const cardsOf = (moves) => Object.entries(moves).filter(([k]) => k.startsWith('card:')).map(([k, words]) => ({ id: k.slice(5), words }));

const bingo = {
  setup({ players, entries }) {
    const all = players.filter((p) => entries[p.id]?.cat).map((p) => entries[p.id].cat);
    if (!all.length) throw new Oops('Nobody has added a bingo category yet.');
    return { phase: 'category', all, category: all[randomInt(all.length)], calls: [], order: [], turn: 0 };
  },
  phase: (s) => s.phase,
  move(s, _moves, me, body) {
    if (s.phase !== 'build') throw new Oops('Cards are locked now.');
    const words = Array.isArray(body.words) ? body.words.map((w) => String(w ?? '').replace(/[\s,]+/g, ' ').trim().slice(0, 24)) : [];
    if (words.length !== 9 || words.some((w) => !w)) throw new Oops('Fill in all 9 squares.');
    if (new Set(words.map((w) => w.toLowerCase())).size !== 9) throw new Oops('Each square needs a different word.');
    return [['HSET', `card:${me.id}`, words]];
  },
  next(s, _players, moves) {
    if (s.phase === 'category') return { ...s, phase: 'build' };
    if (s.phase === 'build') {
      const order = shuffle(cardsOf(moves).map((c) => c.id));
      if (!order.length) throw new Oops('Nobody has finished a card yet.');
      return { ...s, phase: 'play', order };
    }
    return { ...s, phase: 'final' };
  },
  host(s, action, body) {
    if (action === 'redraw' && s.phase === 'category') {
      const other = s.all.filter((c) => c !== s.category);
      return { ...s, category: other.length ? other[randomInt(other.length)] : s.category };
    }
    if (s.phase !== 'play') return null;
    if (action === 'call') {
      const word = String(body.word ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!word) throw new Oops('Type the answer you gave.');
      return { ...s, calls: [...s.calls, word], turn: s.turn + 1 };
    }
    if (action === 'skip') return { ...s, turn: s.turn + 1 };
    if (action === 'undo' && s.calls.length) return { ...s, calls: s.calls.slice(0, -1), turn: Math.max(0, s.turn - 1) };
    return null;
  },
  scores(s, moves) {
    return Object.fromEntries(cardsOf(moves).map(({ id, words }) => {
      const m = markCard(words, s.calls);
      return [id, m.marked * 50 + (m.lineAt ? Math.max(500, 1000 - 25 * m.lineAt) + (m.lines - 1) * 100 : 0)];
    }));
  },
  view(s, moves, players, me, phase) {
    const cards = cardsOf(moves).filter((c) => players.some((p) => p.id === c.id));
    const out = { category: s.category, all: s.all, ready: cards.map((c) => nameOf(players, c.id)) };
    const mine = me && cards.find((c) => c.id === me.id);
    if (mine) out.card = { words: mine.words, ...markCard(mine.words, s.calls) };
    if (phase === 'play') {
      out.calls = s.calls;
      const order = s.order.filter((id) => players.some((p) => p.id === id));
      const id = order[s.turn % order.length];
      out.turn = { id, name: nameOf(players, id) };
      out.progress = cards.map((c) => { const { marked, lines, lineAt } = markCard(c.words, s.calls); return { id: c.id, name: nameOf(players, c.id), marked, lines, lineAt }; })
        .sort((a, b) => (a.lineAt ?? 999) - (b.lineAt ?? 999) || b.marked - a.marked || a.name.localeCompare(b.name));
    }
    return out;
  },
};

export const GAMES = { kid, bingo, zoom, lies, emoji };

/* ---------- Scoring across the party ---------- */
const PLACES = [10, 8, 6, 5, 4, 3, 2];
export function rank(rows, key = 'score') {
  const sorted = [...rows].sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name));
  sorted.forEach((r, i) => { r.rank = i && sorted[i - 1][key] === r[key] ? sorted[i - 1].rank : i + 1; });
  return sorted;
}
/** Every game is worth the same: party points come from your place, not the raw score. */
export function gameBoard(s, moves, players) {
  const pts = GAMES[s.type].scores(s, moves);
  return rank(players.map((p) => ({ id: p.id, name: p.name, score: pts[p.id] || 0 })))
    .map((r) => ({ ...r, party: r.score ? PLACES[r.rank - 1] ?? 1 : 0 }));
}
export function partyBoard(players, results) {
  return rank(players.map((p) => ({
    id: p.id, name: p.name,
    score: Object.values(results).reduce((sum, r) => sum + (r.party[p.id] || 0), 0),
  })));
}
