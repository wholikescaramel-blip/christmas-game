// The regal backdrop, garland and confetti. Static markup only, never user text.
const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const both = (d) => `<path d="${d}"/><path d="${d}" transform="scale(-1 1)"/>`;
const motif = (x, y) => `<g transform="translate(${x} ${y})"><path d="M0-56C13-40 15-24 0-9C-15-24-13-40 0-56Z"/>${both('M4-3C18-12 32-14 36-33C47-15 35 6 6 6Z')}${both('M4 11C24 9 41 21 31 37C26 46 13 42 18 32C10 39 4 27 4 11Z')}<path d="M0 15C8 28 8 42 0 56C-8 42-8 28 0 15Z"/><circle cy="1" r="3.4"/></g>`;
/** Emerald damask, velvet drapes on wide screens, and a little falling gold dust. */
export function scene() {
  const r = rnd(26); const box = document.createElement('div');
  box.className = 'scene'; box.setAttribute('aria-hidden', 'true');
  const drape = (side) => `<svg class="drape ${side}" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="v-${side}" x2=".17" spreadMethod="repeat"><stop stop-color="#4a0a16"/><stop offset=".45" stop-color="#8f1c2e"/><stop offset=".62" stop-color="#a52a3b"/><stop offset="1" stop-color="#4a0a16"/></linearGradient></defs>
    <path d="M0 0H100C94 34 58 54 30 63L30 67C42 76 50 88 52 100H0Z" fill="url(#v-${side})"/><path d="M100 0C94 34 58 54 30 63M30 67C42 76 50 88 52 100" fill="none" stroke="#d9b45f" stroke-width="3" vector-effect="non-scaling-stroke"/><path d="M0 60Q18 67 33 62V68Q18 73 0 66Z" fill="#d9b45f"/></svg>`;
  box.innerHTML = `<svg class="damask"><defs><pattern id="damask" width="120" height="176" patternUnits="userSpaceOnUse"><g fill="#e3bf6c">${motif(60, 88)}${[[0, 0], [120, 0], [0, 176], [120, 176]].map(([x, y]) => motif(x, y)).join('')}</g><path d="M60 0C60 38 0 50 0 88C0 126 60 138 60 176M60 0C60 38 120 50 120 88C120 126 60 138 60 176" fill="none" stroke="#e3bf6c" stroke-width="1.6"/></pattern></defs><rect width="100%" height="100%" fill="url(#damask)"/></svg><div class="glow"></div>${drape('left')}${drape('right')}`;
  for (let i = 0; i < 22; i++) {
    const f = document.createElement('i'); const size = 2 + r() * 3;
    f.style.cssText = `left:${r() * 100}%;width:${size}px;height:${size}px;opacity:${0.25 + r() * 0.5};animation-duration:${14 + r() * 16}s;animation-delay:-${r() * 30}s`;
    box.append(f);
  }
  document.body.prepend(box);
}
/** A pine garland with gold and burgundy baubles, tied with bows. */
export function lights() {
  const r = rnd(7); const box = document.createElement('div');
  box.className = 'lights'; box.setAttribute('aria-hidden', 'true');
  const at = (t) => [240 * t, 8 + 88 * t * (1 - t)];
  let pine = '';
  for (let i = 0; i <= 230; i++) {
    const [x, y] = at(i / 230); const a = r() * Math.PI * 2; const l = 8 + r() * 8;
    pine += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l).toFixed(1)}" stroke="${['#0c3a26', '#175236', '#2a7049'][i % 3]}"/>`;
  }
  const ball = (t, size, tone) => { const [x, y] = at(t); return `<circle cx="${x}" cy="${y + 7}" r="${size}" fill="url(#b-${tone})"/><rect x="${x - 2}" y="${y + 4 - size}" width="4" height="4" fill="#f3dc9b"/>`; };
  const light = (t, i) => { const [x, y] = at(t); return `<circle class="bulb" style="animation-delay:-${i * 0.7}s" cx="${x}" cy="${y + (i % 2 ? 5 : -3)}" r="2.6" fill="#ffe9ae"/>`; };
  const bow = (x) => `<g transform="translate(${x} 12)" fill="#9c2236" stroke="#d9b45f" stroke-width="1.2"><path d="M-3 4L-15 36L-7 32L-2 38L2 6ZM3 4L15 36L7 32L2 38L-2 6Z"/><path d="M0 0C-10-15-28-13-27 0C-28 13-10 12 0 0ZM0 0C10-15 28-13 27 0C28 13 10 12 0 0Z"/><circle r="5.500" fill="#b93148"/></g>`;
  const swag = `<svg viewBox="0 0 240 62"><g stroke-width="2.4" stroke-linecap="round">${pine}</g>${ball(0.24, 7, 'gold')}${ball(0.38, 5.5, 'red')}${ball(0.5, 9, 'gold')}${ball(0.62, 5.5, 'red')}${ball(0.76, 7, 'gold')}${[0.16, 0.31, 0.44, 0.56, 0.69, 0.84].map(light).join('')}${bow(0)}${bow(240)}</svg>`;
  box.innerHTML = `<svg width="0" height="0" style="position:absolute"><defs><radialGradient id="b-gold" cx=".35" cy=".3"><stop stop-color="#fff3c9"/><stop offset=".4" stop-color="#e3b84f"/><stop offset="1" stop-color="#8a5f14"/></radialGradient><radialGradient id="b-red" cx=".35" cy=".3"><stop stop-color="#f08b98"/><stop offset=".4" stop-color="#a8263b"/><stop offset="1" stop-color="#4f0b18"/></radialGradient></defs></svg>${swag.repeat(11)}`;
  return box;
}
export function confetti() {
  const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  const c = ['#e9c46a', '#b93148', '#fff3c9', '#c99a3a', '#fbf6e9'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%;background:${c[i % 5]};animation-delay:${Math.random() * 1.2}s;animation-duration:${2.6 + Math.random() * 2}s`;
    box.append(p);
  }
  return box;
}
