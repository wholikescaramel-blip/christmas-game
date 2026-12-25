import { $, el, act, auth, saved, follow, toast, board, privatePhoto, roundPhoto, paint, setText, print, face } from './common.js';
import { scene, lights } from './scene.js';

const app = $('app'); scene();
const fromLink = /^#key=(.+)$/.exec(location.hash);
if (fromLink) { auth.host = decodeURIComponent(fromLink[1]); saved.set('hostKey', auth.host); history.replaceState(null, '', '/host'); }
let refresh = () => {}; let started = false; let state; let hide = saved.get('hide') === 'yes'; const photos = new Map();

async function send(action, extra) {
  try { await act(action, extra); } catch (x) { toast(x.message); if (x.status === 401) return login(); }
  await refresh();
}
const button = (label, action, extra, cls) => el('button', { class: cls, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; await send(action, extra); b.disabled = false; } }, label);
const sure = (label, question, action, extra) => el('button', { class: 'link', onclick: () => { if (confirm(question)) send(action, extra); } }, label);
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { prompt('Copy this link:', text); } }

function login() {
  paint(app, 'login', () => [lights(), el('form', { class: 'glass stack', style: 'max-width:420px;margin:9vh auto', onsubmit: async (e) => {
    e.preventDefault(); auth.host = $('key').value.trim();
    try { await act('check'); saved.set('hostKey', auth.host); start(); } catch (x) { auth.host = null; toast(x.message); }
  } }, el('h1', {}, 'Host dashboard'), el('label', { for: 'key' }, 'Host key'), el('input', { id: 'key', type: 'password', autocomplete: 'off' }), el('button', {}, 'Open'))]);
}
function wallItem(s, p) {
  const version = s.host.photos[p.id]; const key = `${p.id}-${version}`; const fig = print(null, p.name);
  const fill = (u) => fig.querySelector('.photo').replaceChildren(el('img', { src: u, alt: `${p.name} as a child` }));
  if (!hide) { if (photos.has(key)) fill(photos.get(key)); else privatePhoto(p.id).then((u) => { if (u) { photos.set(key, u); fill(u); } }); }
  return el('div', { class: 'item' }, fig, manage(s, p));
}
function manage(s, p) {
  return el('div', { class: 'row', style: 'gap:4px 12px;justify-content:center' }, el('small', { class: 'mute', style: 'width:100%;text-align:center;margin-top:8px' }, p.has.includes('lies') ? '✓ Truths and lie in' : 'No truths and lie yet'),
    el('button', { class: 'link', onclick: () => copy(`${location.origin}/#join=${s.host.rejoin[p.id]}`, `Rejoin link for ${p.name} copied. Send it only to them.`) }, 'Rejoin link'),
    sure('Remove', `Remove ${p.name} and their photo?`, 'remove', { id: p.id }));
}
const starter = (type, label, n, what) => el('button', { class: 'go', disabled: n < 2, onclick: () => { if (confirm(`${label} with ${n} ${what}?`)) send('start', { type, opts: { seconds: $('secs').value } }); } }, label);
function lobby(s) {
  const count = Object.values(s.host.photos).filter(Boolean).length; const sets = s.players.filter((p) => p.has.includes('lies')).length;
  paint($('body'), 'lobby', () => el('div', { class: 'dash' },
    el('aside', { class: 'sidebar' }, el('div', { class: 'glass stack', id: 'startbox' }), el('div', { class: 'glass stack' }, el('h2', {}, 'Invite everyone'), el('div', { class: 'qr' }, el('img', { src: '/api/game?qr', alt: 'QR code to join' })), el('button', { class: 'quiet', onclick: () => copy(`${location.origin}/`, 'Link copied. Paste it in your group.') }, 'Copy the link'))),
    el('section', { class: 'glass stack' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('h2', {}, 'Photos so far'), el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked: hide, onchange: (e) => { hide = e.target.checked; saved.set('hide', hide ? 'yes' : null); refresh(); } }), "Hide them, I'm playing too")), el('div', { id: 'wall' }),
      el('div', { class: 'row' }, s.players.length > 0 && sure('Delete all photos and players', 'Delete every photo, player and score? This cannot be undone.', 'wipe')))));
  paint($('startbox'), `${count}-${sets}`, () => [el('div', { class: 'stat' }, el('b', {}, String(count)), el('span', {}, count === 1 ? 'photo in' : 'photos in')),
    el('select', { id: 'secs', 'aria-label': 'Time for each photo', onchange: (e) => saved.set('seconds', e.target.value) }, [10, 15, 20, 30, 45].map((n) => el('option', { value: n, selected: String(n) === (saved.get('seconds') || '20') }, `${n} seconds per round`))),
    starter('kid', 'Start Guess the Kid', count, 'photos'), el('p', { class: 'mute' }, `${sets} of ${s.players.length} sent two truths and a lie`), starter('lies', 'Start Two Truths and a Lie', sets, 'sets'), (count < 2 || sets < 2) && el('p', { class: 'mute' }, 'Each game needs at least 2 entries.')]);
  paint($('wall'), JSON.stringify([s.players, s.host.photos, hide]), () => { const has = (p) => s.host.photos[p.id]; const without = s.players.filter((p) => !has(p)); return [count ? el('div', { class: 'wall' }, s.players.filter(has).map((p) => wallItem(s, p))) : el('div', { class: 'empty' }, el('h2', {}, 'No photos yet'), el('p', { class: 'mute' }, 'Send the link to your group. Photos appear here as they come in.')),
    without.length > 0 && el('div', { class: 'stack', style: 'margin-top:22px' }, el('h3', {}, 'Joined without a photo'), without.map((p) => el('div', { class: 'row' }, el('strong', {}, p.name), manage(s, p))))]; });
}
function live(s) {
  const step = { step: s.step }; const last = s.round + 1 === s.total;
  const stop = sure('Stop the game', 'Stop this game? Scores are cleared, photos stay.', 'hub');
  paint($('body'), `${s.run}-${s.step}-${s.phase}`, () => {
    if (s.phase === 'final') return el('section', { class: 'glass stack', style: 'max-width:720px;margin:auto' }, el('h1', {}, 'Final scores'), board(s.board), button('Back to the start', 'hub'));
    return el('section', { class: 'glass live' }, s.type === 'lies' ? el('div', { class: 'teller' }, s.prompt ? [face(s.prompt.who), el('h2', {}, s.prompt.who)] : el('h2', {}, 'Who is next?')) : print(s.phase === 'ready' ? null : roundPhoto(s)), el('div', { class: 'stack', style: 'justify-items:start' }, el('p', { class: 'mute' }, `${s.type === 'lies' ? 'Two Truths and a Lie' : 'Guess the Kid'}, ${s.round + 1} of ${s.total}`),
      el('h1', {}, s.phase === 'reveal' ? (s.type === 'lies' ? `The lie: ${s.answerText}` : `It's ${s.answerText}!`) : s.phase === 'ready' ? 'Get ready…' : 'Everyone is guessing'),
      s.phase === 'question' && el('p', { id: 'votes' }), s.phase === 'question' && el('div', { class: 'meter', style: 'width:100%' }, el('i', { id: 'meter' })),
      s.phase === 'reveal' && el('div', { style: 'width:100%' }, board(s.board.slice(0, 5))),
      s.phase === 'reveal' && button(last ? 'Show the winner' : 'Next', 'next', step, 'go'), s.phase === 'question' && button('Reveal now', 'reveal', step, 'quiet'), stop));
  });
  setText('votes', `${s.votedCount} of ${s.voterCount} have answered`); if ($('meter')) $('meter').style.width = `${(s.votedCount / Math.max(1, s.voterCount)) * 100}%`;
}
function render(s) {
  if (!s.host) return login();
  state = s;
  paint(app, 'shell', () => [lights(), el('header', {}, el('h1', {}, 'Host dashboard'), el('a', { class: 'btn quiet', href: '/tv', target: '_blank' }, 'Open the TV screen')), el('div', { id: 'body' })]);
  if (s.type) live(s); else lobby(s);
}
function start() { if (started) refresh(); else { started = true; refresh = follow((s) => { if (auth.host) render(s); }); } }
if (auth.host) start(); else login();
