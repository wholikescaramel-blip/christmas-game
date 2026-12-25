import { $, el, act, auth, saved, follow, toast, board, privatePhoto, roundPhoto, shrink, paint, setText, print } from './common.js';
import { scene, lights, confetti } from './scene.js';

const app = $('app'); scene();
const fromLink = /^#join=([\w.]+)$/.exec(location.hash);
if (fromLink) { auth.player = fromLink[1]; saved.set('player', auth.player); history.replaceState(null, '', '/'); }
let refresh = () => {}; let state; let photo = null; let tab = 'photo'; let myName = '';
const show = (key, make) => { if (paint(app, key, () => [lights(), make()])) scrollTo(0, 0); };
const closed = (s) => Boolean(s.type) && s.phase !== 'final';

const camera = () => { const n = el('span'); n.innerHTML = '<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M20 8l4-6h16l4 6h12a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V14a6 6 0 0 1 6-6z" fill="#54401f"/><circle cx="32" cy="28" r="13" fill="#ebe0c8"/><circle cx="32" cy="28" r="8" fill="#a8263b"/></svg>'; return n; };
/** A blank print you tap to fill with a photo. */
function slot(onPhoto) {
  const ask = 'Tap to add your photo'; const box = el('label', { class: 'photo' }, el('span', { class: 'ask' }, camera(), ask), el('input', { type: 'file', accept: 'image/*', 'aria-label': ask, onchange: async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { const data = await shrink(file); box.fill(data); onPhoto(data); } catch (x) { toast(x.message); }
    e.target.value = '';
  } }));
  box.fill = (src) => { box.querySelector('img')?.remove(); box.append(el('img', { src, alt: 'Your childhood photo' })); };
  return box;
}
const nameInput = () => el('input', { name: 'name', maxlength: 20, autocomplete: 'given-name', 'aria-label': 'Your name', placeholder: 'Your name', value: myName, oninput: (e) => { myName = e.target.value; } });
async function join(withPhoto) {
  const { token } = await act('join', { name: myName, photo: withPhoto }); auth.player = token; saved.set('player', token);
}
/** Runs a save with the button off, and shows any problem as a toast. */
const submit = (work) => async (e) => {
  e.preventDefault(); const form = e.currentTarget; const button = form.querySelector('.go');
  if (form.elements.name && !myName.trim()) { toast('Add your name first.'); return form.elements.name.focus(); }
  button.disabled = true;
  try { await work(form); await refresh(); } catch (x) { toast(x.message); }
  button.disabled = false;
};
const lateJoin = () => show('late', () => [el('h1', {}, 'You made it!'), el('p', { class: 'mute' }, 'Things have already started. Join in from the next round.'),
  el('form', { onsubmit: submit(() => join(null)) }, nameInput(), el('button', { type: 'submit', class: 'go' }, 'Join in'))]);

function photoTab(s, has) {
  const save = el('button', { type: 'submit', class: 'go', hidden: Boolean(has) && !photo }, 'Save my photo');
  const box = slot((d) => { photo = d; save.hidden = false; });
  if (photo) box.fill(photo); else if (has) privatePhoto('me').then((u) => { if (u && !photo) box.fill(u); });
  return el('form', { onsubmit: submit(async () => {
    if (!photo) throw new Error('Tap the frame to add your photo.');
    if (s.me) await act('entry', { kind: 'photo', photo }); else await join(photo);
    photo = null; if (!state.me?.entries.lies) tab = 'lies'; toast('Photo saved.');
  }) }, !s.me && nameInput(), el('div', { class: 'print' }, box, el('p', { class: 'hint' }, has ? 'Tap the photo to change it' : 'The one nobody here has seen')), save);
}
function liesTab(s, has) {
  const draft = JSON.parse(saved.get('lies') || 'null') || s.me?.entries.lies || {};
  const box = (key, label, hint) => el('label', { class: 'field' }, label, Object.assign(el('textarea', { name: key, rows: 2, maxlength: 100, placeholder: hint }), { value: draft[key] || '' }));
  const read = (f) => Object.fromEntries(['a', 'b', 'lie'].map((k) => [k, f.elements[k].value]));
  return el('form', { oninput: (e) => saved.set('lies', JSON.stringify(read(e.currentTarget))), onsubmit: submit(async (f) => {
    const entry = read(f); if (Object.values(entry).some((v) => !v.trim())) throw new Error('Fill in all three.');
    if (!s.me) await join(null);
    await act('entry', { kind: 'lies', ...entry });
    saved.set('lies', null); if (!state.me?.entries.photo) tab = 'photo'; toast('Truths and lie saved.');
  }) }, !s.me && nameInput(), box('a', 'A truth', 'Something true'), box('b', 'Another truth', 'Something else true'), box('lie', 'The lie', 'Something completely made up'), el('button', { type: 'submit', class: 'go' }, has ? 'Save changes' : 'Save my truths and lie'));
}
/** Before the games: one page, two tabs to fill in. */
function lobby(s) {
  const has = { photo: s.me?.entries.photo, lies: s.me?.entries.lies }; const done = has.photo && has.lies;
  show(`fill-${s.me?.id}-${has.photo}-${Boolean(has.lies)}-${tab}`, () => {
    const pick = (id, label) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; lobby(state); } }, has[id] ? `✓ ${label}` : label);
    return [el('h1', {}, done ? `You're in, ${s.me.name}!` : tab === 'photo' ? 'Share the rarest pic of you as a kid' : 'Two truths and a lie'),
      el('p', { class: 'mute' }, done ? 'Keep this page open tonight. All will be revealed.' : tab === 'photo' ? 'No questions, no spoilers.' : 'Make the lie sound just as real as the truths.'),
      el('div', { class: 'tabs', role: 'tablist' }, pick('photo', 'Childhood pic'), pick('lies', 'Two truths, one lie')),
      tab === 'photo' ? photoTab(s, has.photo) : liesTab(s, has.lies)];
  });
}
const count = (s) => el('p', { class: 'mute' }, `${s.type === 'lies' ? 'Round' : 'Photo'} ${s.round + 1} of ${s.total}`);
const message = (key, title, text, s) => show(key, () => [el('div', { class: 'push' }), count(s), el('h1', { class: 'pop' }, title), el('p', { class: 'mute' }, text)]);

function mark(choice) {
  for (const b of $('tiles')?.children || []) { b.disabled = Boolean(choice); b.classList.toggle('picked', b.dataset.id === choice); b.classList.toggle('dim', Boolean(choice) && b.dataset.id !== choice); }
  setText('note', choice ? 'Locked in. Eyes on the TV!' : 'Quicker answers score more.');
}
async function vote(choice) {
  const { run, round } = state; mark(choice);
  try { await act('move', { run, round, choice }); } catch (x) { toast(x.message); if (state.run === run && state.round === round) mark(null); }
  refresh();
}
function question(s) {
  const key = `q-${s.run}-${s.round}`;
  if (s.mine) return message(key, 'This one is you!', 'Keep a straight face. You sit this one out.', s);
  if (!s.canVote) return message(key, 'Almost there', 'You are in from the next round.', s);
  show(key, () => [count(s), el('h1', {}, s.type === 'lies' ? `Which one is ${s.prompt.who}'s lie?` : 'Who is this?'), el('div', { class: 'bar' }, el('i', { id: 'left' })), s.type === 'kid' && print(roundPhoto(s), undefined, 'shot'),
    el('div', { class: 'tiles', id: 'tiles' }, s.options.map((o) => el('button', { class: 'tile', 'data-id': o.id, onclick: () => vote(o.id) }, o.label))), el('p', { id: 'note', class: 'mute', role: 'status' })]);
  mark(s.myChoice);
}
function reveal(s) {
  const me = s.board.find((r) => r.id === s.me.id); const right = s.myChoice === s.answer;
  show(`r-${s.run}-${s.round}`, () => [right && confetti(), count(s), el('h1', { class: 'pop' }, s.mine ? 'Your secret is out!' : right ? `Yes! +${s.myPoints}` : s.myChoice ? 'Not this time' : 'Too slow!'),
    s.type === 'kid' ? print(roundPhoto(s), s.answerText) : el('div', { class: 'glass' }, el('p', { class: 'mute' }, `${s.prompt.who}'s lie was`), el('h2', {}, s.answerText)), el('p', { class: 'glass' }, `You have ${me.score.toLocaleString('en-IN')} points, number ${me.rank} so far`)]);
}
setInterval(() => { if ($('left') && state?.endsAt) $('left').style.transform = `scaleX(${Math.max(0, (state.endsAt - performance.now()) / state.duration)})`; }, 100);
refresh = follow((s) => {
  state = s;
  if (!s.me) return closed(s) ? lateJoin() : lobby(s);
  if (!s.type || (s.phase === 'final' && !s.board.some((x) => x.id === s.me.id))) return lobby(s);
  if (s.phase === 'ready') return message(`g-${s.run}-${s.round}`, 'Get ready…', 'The next one is coming up.', s);
  if (s.phase === 'question') return question(s);
  if (s.phase === 'reveal') return reveal(s);
  show(`f-${s.run}`, () => { const r = s.board.find((x) => x.id === s.me.id); return [r.rank === 1 && confetti(), el('h1', { class: 'pop' }, r.rank === 1 ? 'You won!' : `You came number ${r.rank}`), board(s.board, s.me.id)]; });
});
