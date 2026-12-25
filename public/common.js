export const $ = (id) => document.getElementById(id);

/** el('button', { class: 'soft', onclick: fn }, 'text', child). Text is always inserted safely. */
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n[k] = v; else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(2).filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
  return n;
}
/** Repaints a container only when `key` changes, so typing and scrolling survive updates. */
export function paint(box, key, make) {
  if (box.dataset.key === key) return false;
  box.dataset.key = key;
  box.replaceChildren(...[make()].flat(2).filter(Boolean));
  return true;
}
export const setText = (id, text) => { const n = $(id); if (n && n.textContent !== text) n.textContent = text; };

export const saved = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } },
};
export const auth = { player: saved.get('player'), host: saved.get('hostKey') };
function headers() {
  const h = {};
  if (auth.player) h['x-player'] = auth.player;
  if (auth.host) h['x-host-key'] = encodeURIComponent(auth.host) === auth.host ? auth.host : 'invalid';
  return h;
}
export async function act(action, extra = {}) {
  let res;
  try {
    res = await fetch('/api/game', { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
  } catch { throw new Error('No connection. Try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'That did not work. Try again.'), { status: res.status });
  return data;
}
export async function privatePhoto(id) {
  try {
    const res = await fetch(`/api/game?photo=${id}`, { headers: headers() });
    return res.ok ? URL.createObjectURL(await res.blob()) : null;
  } catch { return null; }
}
export const roundPhoto = (s) => `/api/game?photo=round&run=${s.run}&round=${s.round}`;

let timer;
export function toast(text) {
  let t = $('toast');
  if (!t) document.body.append(t = el('div', { id: 'toast', role: 'status' }));
  t.textContent = text; t.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 3800);
}

/** Polls the party and calls render(state). Returns refresh() for an immediate update. */
export function follow(render) {
  let next; let running = null; let fails = 0;
  async function once() {
    clearTimeout(next);
    let wait = 1500; let s;
    try {
      const res = await fetch('/api/game', { headers: headers(), cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error();
      s = await res.json(); fails = 0;
    } catch { if (++fails === 3) toast('Connection is patchy. Still trying…'); wait = 2500; }
    if (s) {
      const now = performance.now();
      if (s.startsIn !== undefined) s.startsAt = now + s.startsIn;
      if (s.endsIn !== undefined) s.endsAt = now + s.endsIn;
      try { render(s); } catch (e) { console.error(e); }
      if (['hub', 'final', 'podium'].includes(s.phase)) wait = 2500;
      if (s.phase === 'ready') wait = Math.min(1500, s.startsIn + 60);
      if (s.phase === 'question' && s.endsIn < 1500) wait = 700;
    }
    if (!document.hidden) next = setTimeout(tick, wait);
  }
  // A refresh asked for mid-request runs again afterwards, so it never shows old data.
  function tick() { running = (running || Promise.resolve()).then(once); return running; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  tick();
  return tick;
}

/** Shrinks a picture in the browser. Redrawing it also drops location and other hidden details. */
export async function shrink(file, square = false) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await img.decode();
    const w0 = img.naturalWidth; const h0 = img.naturalHeight;
    for (const [side, quality] of [...(square ? [[1600, 0.82], [1400, 0.75]] : []), [1200, 0.82], [1000, 0.72], [800, 0.6]]) {
      const k = Math.min(1, side / Math.max(w0, h0));
      const w = Math.max(1, Math.round(w0 * k)); const h = Math.max(1, Math.round(h0 * k));
      const c = el('canvas'); c.width = square ? Math.max(w, h) : w; c.height = square ? Math.max(w, h) : h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
      const out = c.toDataURL('image/jpeg', quality);
      if (out.length < 850_000) return out;
    }
    throw new Error();
  } catch { throw new Error('That photo would not open. Try a screenshot of it instead.'); } finally { URL.revokeObjectURL(url); }
}

/** A print with a photo, or a face-down back when there is no src. */
export const print = (src, caption, extra) => el("figure", { class: "print " + (extra || "") }, el("div", { class: "photo" }, src ? el("img", { src, alt: "Childhood photo" }) : el("span", { class: "back" }, "?")), caption !== undefined && el("figcaption", {}, caption));

const TONES = ["#d8404f", "#1c8a63", "#a86100", "#5a62d8", "#b03a86", "#147f94"];
export const face = (name) => el("span", { class: "face", title: name, style: "background:" + TONES[[...name].reduce((n, c) => n + c.codePointAt(0), 0) % TONES.length] }, [...name].slice(0, 2).join(""));
export const board = (rows, meId) => {
  const best = Math.max(1, ...rows.map((r) => r.score));
  return el("ol", { class: "board" }, rows.map((r) => el("li", { class: r.id === meId ? "you" : null }, el("i", { style: "width:" + (r.score / best) * 100 + "%" }), el("b", {}, String(r.rank)), face(r.name), el("span", {}, r.name), el("strong", {}, r.score.toLocaleString("en-IN")))));
};
