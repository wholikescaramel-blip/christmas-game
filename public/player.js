import { $, el, act, auth, saved, follow, toast, board, privatePhoto, roundPhoto, shrink, paint, setText, print } from './common.js';
import { scene, lights, confetti } from './scene.js';

const app = $('app'); scene();
const fromLink = /^#join=([\w.]+)$/.exec(location.hash);
if (fromLink) { auth.player = fromLink[1]; saved.set('player', auth.player); history.replaceState(null, '', '/'); }
let refresh = () => {}; let state; let photo = null; let editing = false;
const show = (key, make) => { if (paint(app, key, () => [lights(), make()])) scrollTo(0, 0); };
const closed = (s) => Boolean(s.type) && s.phase !== 'final';

const camera = () => { const n = el('span'); n.innerHTML = '<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M20 8l4-6h16l4 6h12a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V14a6 6 0 0 1 6-6z" fill="#3a4774"/><circle cx="32" cy="28" r="13" fill="#e2e6f2"/><circle cx="32" cy="28" r="8" fill="#d8404f"/></svg>'; return n; };
/** A blank print you tap to fill with a photo. */
function slot(onPhoto, label) {
  const box = el('label', { class: 'photo' }, el('span', { class: 'ask' }, camera(), label), el('input', { type: 'file', accept: 'image/*', 'aria-label': label, onchange: async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { const data = await shrink(file); box.querySelector('img')?.remove(); box.append(el('img', { src: data, alt: 'Your childhood photo' })); await onPhoto(data); } catch (x) { toast(x.message); }
    e.target.value = '';
  } }));
  return box;
}

function join(s) {
  const late = closed(s);
  show(`join-${late}`, () => {
    const name = el('input', { name: 'name', maxlength: 20, autocomplete: 'given-name', 'aria-label': 'Your name', placeholder: 'Write your name here' });
    const send = el('button', { type: 'submit', class: 'go' }, late ? 'Join in' : 'Next');
    async function go() {
      if (!late && !photo) return toast('Tap the frame to add your photo.');
      if (!name.value.trim()) { toast('Write your name under the photo.'); return name.focus(); }
      send.disabled = true;
      try { const { token } = await act('join', { name: name.value, photo: late ? null : photo }); auth.player = token; saved.set('player', token); photo = null; await refresh(); } catch (x) { toast(x.message); }
      send.disabled = false;
    }
    return [el('h1', {}, late ? 'You made it!' : 'Share the rarest pic of you as a kid'), el('p', { class: 'mute' }, late ? 'Things have already started. Join in from the next round.' : 'The one nobody here has seen. No questions, no spoilers.'),
      el('form', { onsubmit: (e) => { e.preventDefault(); go(); } },
        el('div', { class: 'print' }, !late && slot((d) => { photo = d; }, 'Tap to add your photo'), name), send)];
  });
}
function lies(s) {
  show('lies', () => {
    const draft = JSON.parse(saved.get('lies') || 'null') || s.me.entries.lies || {};
    const box = (key, label, hint) => el('label', { class: 'field' }, label, Object.assign(el('textarea', { name: key, rows: 2, maxlength: 100, placeholder: hint }), { value: draft[key] || '' }));
    const read = (f) => Object.fromEntries(['a', 'b', 'lie'].map((k) => [k, f.elements[k].value]));
    return [el('h1', {}, 'Two truths and a lie'), el('p', { class: 'mute' }, 'About you. Make the lie sound just as real as the truths.'),
      el('form', { oninput: (e) => saved.set('lies', JSON.stringify(read(e.currentTarget))), onsubmit: async (e) => {
        e.preventDefault(); const f = e.currentTarget; const b = f.querySelector('.go'); b.disabled = true;
        try { await act('entry', { kind: 'lies', ...read(f) }); saved.set('lies', null); editing = false; await refresh(); } catch (x) { toast(x.message); }
        b.disabled = false;
      } }, box('a', 'A truth', 'Something true'), box('b', 'Another truth', 'Something else true'), box('lie', 'The lie', 'Something completely made up'), el('button', { type: 'submit', class: 'go' }, 'Send'))];
  });
}
function waiting(s) {
  if (editing || !s.me.entries.lies) return lies(s);
  const has = s.me.entries.photo;
  show(`wait-${has}`, () => {
    const mine = print(null, s.me.name); const swap = el('form', { hidden: Boolean(has) }, el('div', { class: 'print' }, slot(async (d) => { await act('entry', { kind: 'photo', photo: d }); toast('Photo saved.'); await refresh(); }, has ? 'Tap to choose a new photo' : 'Tap to add your photo')));
    if (has) privatePhoto('me').then((u) => { if (u) mine.querySelector('.photo').replaceChildren(el('img', { src: u, alt: 'Your childhood photo' })); });
    return [el('h1', {}, `You're in, ${s.me.name}!`), el('p', { class: 'mute' }, 'Keep this page open tonight. All will be revealed.'), has && mine, swap,
      has && el('button', { class: 'link', style: 'align-self:center', onclick: (e) => { swap.hidden = false; mine.hidden = true; e.target.hidden = true; } }, 'Use a different photo'), el('button', { class: 'link', style: 'align-self:center;margin-top:-14px', onclick: () => { editing = true; refresh(); } }, 'Edit my truths and lie'), el('p', { id: 'joined', class: 'glass' })];
  });
  setText('joined', `${s.players.length} ${s.players.length === 1 ? 'person is' : 'people are'} in`);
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
  if (!s.me) return join(s);
  if (!s.type) return waiting(s);
  editing = false;
  if (s.phase === 'ready') return message(`g-${s.run}-${s.round}`, 'Get ready…', 'The next one is coming up.', s);
  if (s.phase === 'question') return question(s);
  if (s.phase === 'reveal') return reveal(s);
  show(`f-${s.run}`, () => { const r = s.board.find((x) => x.id === s.me.id); return [r.rank === 1 && confetti(), el('h1', { class: 'pop' }, r.rank === 1 ? 'You won!' : `You came number ${r.rank}`), board(s.board, s.me.id)]; });
});
