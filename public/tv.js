import { $, el, act, auth, saved, follow, toast, board, roundPhoto, paint, setText, print, face } from './common.js';
import { scene, lights, confetti } from './scene.js';

const app = $('app'); scene();
let state; let refresh = () => {}; let busy = false;
const show = (key, make) => paint(app, key, () => [lights(), make()]);

// The laptop that opened the dashboard can run the game from here, with the button or the space bar.
async function forward() {
  if (!auth.host || busy || !state) return;
  const action = { question: 'reveal', reveal: 'next', final: 'hub' }[state.phase];
  if (!action) return;
  busy = true;
  try { await act(action, { step: state.step }); await refresh(); } catch (x) { toast(x.message); }
  busy = false;
}
addEventListener('keydown', (e) => { if ((e.code === 'Space' || e.code === 'ArrowRight') && !e.repeat) { e.preventDefault(); forward(); } });
const control = (label, cls) => auth.host && el('button', { class: cls, onclick: forward }, label);
const roundName = (s) => `${s.type === 'lies' ? 'Two Truths and a Lie' : 'Guess the Kid'}, ${s.round + 1} of ${s.total}`;
const top = (s, right) => el('div', { class: 'top' }, el('span', { class: 'pill' }, roundName(s)), right);
const start = (type, label) => auth.host && el('button', { onclick: async () => {
  if (!confirm(`Start ${label}?`)) return;
  try { await act('start', { type, opts: { seconds: saved.get('seconds') || 20 } }); await refresh(); } catch (x) { toast(x.message); }
} }, label);
function hero(s, caption, cls) {
  if (s.type === 'lies') return el('div', { class: 'glass teller' }, face(s.prompt.who), el('h1', {}, s.prompt.who), el('h2', { class: 'mute' }, s.phase === 'reveal' ? 'was lying about this one' : 'Two are true. Which one is the lie?')); const p = print(roundPhoto(s), caption, `hero ${cls}`); p.querySelector('.photo').classList.add('whole'); return p; }
function ring() { const n = el('div', { class: 'ring' }); n.innerHTML = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle class="fill" id="fill" cx="50" cy="50" r="44" pathLength="1"/></svg><b id="clock"></b>'; return n; }

function lobby(s) {
  const count = s.players.filter((p) => p.has.includes('photo')).length; const sets = s.players.filter((p) => p.has.includes('lies')).length;
  show(`lobby-${JSON.stringify(s.players)}`, () => el('div', { class: 'stage lobby' },
    el('div', { class: 'col' }, el('h1', {}, 'Share the rarest pic of you as a kid'), el('p', { class: 'mute' }, count ? `${count} ${count === 1 ? 'photo' : 'photos'} in. No questions, no spoilers.` : 'Scan the code. No questions, no spoilers.'),
      el('div', { class: 'line' }, s.players.filter((p) => p.has.includes('photo')).slice(0, 14).map((p) => print(null, p.name))),
      el('div', { class: 'row' }, count >= 2 && start('kid', 'Guess the Kid'), sets >= 2 && start('lies', 'Two Truths and a Lie'), !document.fullscreenElement && el('button', { class: 'quiet', onclick: (e) => { e.target.hidden = true; document.documentElement.requestFullscreen?.().catch(() => {}); } }, 'Full screen'))),
    el('div', { class: 'glass join' }, el('h2', {}, 'Scan to join'), el('div', { class: 'qr' }, el('img', { src: '/api/game?qr', alt: 'QR code to join' })), el('strong', {}, location.host))));
}
setInterval(() => {
  if (!state) return; const now = performance.now();
  if (state.phase === 'question' && $('fill')) { const left = Math.max(0, state.endsAt - now); setText('clock', String(Math.ceil(left / 1000))); $('fill').style.strokeDashoffset = 1 - left / state.duration; }
  if (state.phase === 'ready') setText('count', String(Math.max(1, Math.ceil((state.startsAt - now) / 1000))));
}, 100);
refresh = follow((s) => {
  state = s;
  if (!s.type) return lobby(s);
  if (s.phase === 'ready') return show(`g-${s.run}-${s.round}`, () => el('div', { class: 'center' }, el('h2', {}, roundName(s)), el('div', { class: 'count', id: 'count' }, '3'), el('h2', {}, 'Phones ready')));
  if (s.phase === 'question') {
    show(`q-${s.run}-${s.round}`, () => [top(s, ring()), el('div', { class: 'stage' }, hero(s, 'Who is this?', 'develop'), el('div', { class: 'col' }, el('div', { class: 'tiles' }, s.options.map((o) => el('div', { class: 'tile' }, o.label))), el('p', { id: 'votes', class: 'mute' })))]);
    return setText('votes', `${s.votedCount} of ${s.voterCount} have answered`);
  }
  if (s.phase === 'reveal') return show(`r-${s.run}-${s.round}`, () => [confetti(), top(s, control(s.round + 1 === s.total ? 'Show the winner' : 'Next')), el('div', { class: 'stage' }, hero(s, `It's ${s.answerText}!`, 'pop'),
    el('div', { class: 'col' }, el('div', { class: 'tiles' }, s.options.map((o) => el('div', { class: `tile ${o.id === s.answer ? 'win' : 'dim'}` }, o.label, el('span', { class: 'faces' }, o.voters.map(face))))), board(s.board.slice(0, 3))))]);
  const won = s.board.filter((r) => r.rank === 1 && r.score).map((r) => r.name);
  show(`f-${s.run}`, () => [confetti(), el('div', { class: 'center' }, el('h1', { class: 'pop' }, won.length ? `${won.join(' and ')} ${won.length > 1 ? 'win' : 'wins'}!` : 'Nobody scored!'), el('div', { class: 'finish' }, board(s.board.slice(0, 10))), control('Back to the start', 'quiet'))]);
});
