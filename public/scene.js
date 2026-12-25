// The winter-evening backdrop, string lights and confetti. Static markup only, never user text.
const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function pine(x, y, h, fill, snow) {
  const w = h * 0.52; const tier = (top, bottom, half) => `M${x} ${y - h * top}L${x + half} ${y - h * bottom}Q${x} ${y - h * bottom + h * 0.05} ${x - half} ${y - h * bottom}Z`;
  return `<path d="${tier(1, 0.6, w * 0.27)}${tier(0.8, 0.34, w * 0.39)}${tier(0.58, 0.07, w * 0.5)}" fill="${fill}"/><rect x="${x - h * 0.025}" y="${y - h * 0.08}" width="${h * 0.05}" height="${h * 0.1}" fill="${fill}"/>
    ${snow ? `<path d="M${x} ${y - h}l${w * 0.12} ${h * 0.18}q-${w * 0.06} ${h * 0.03} -${w * 0.1} -${h * 0.02}q-${w * 0.06} ${h * 0.05} -${w * 0.14} ${h * 0.02}Z" fill="#dfe9ff" opacity=".85"/>` : ''}`;
}
export function scene() {
  const r = rnd(26); let far = ''; let near = '';
  for (let i = 0; i < 26; i++) far += pine(i * 64 + r() * 30, 236 + Math.sin(i * 0.7) * 14, 58 + r() * 48, '#1c2f5c', false);
  for (const [x, h] of [[40, 170], [128, 120], [205, 150], [1240, 128], [1330, 178], [1436, 142], [1530, 186], [330, 92], [1130, 96]]) near += pine(x, 318, h, '#0c1a38', true);
  const box = document.createElement('div');
  box.className = 'scene'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<svg viewBox="0 0 1600 400" preserveAspectRatio="xMinYMax slice">
    <defs><radialGradient id="glow"><stop offset="0" stop-color="#ffc661" stop-opacity=".42"/><stop offset="1" stop-color="#ffc661" stop-opacity="0"/></radialGradient></defs><path d="M0 250Q220 150 470 226T960 206T1600 232V400H0Z" fill="#1a2b57"/>${far}
    <path d="M0 282Q260 226 560 270T1120 262T1600 278V400H0Z" fill="#30477f"/>
    <g><path d="M890 268v-44h92v44z" fill="#3b2230"/><path d="M878 228l58-42 58 42z" fill="#e9f0ff"/><rect x="955" y="184" width="13" height="26" fill="#3b2230"/><rect x="903" y="236" width="20" height="18" rx="2" fill="#ffd27a"/><rect x="948" y="236" width="20" height="18" rx="2" fill="#ffd27a"/><circle cx="936" cy="246" r="120" fill="url(#glow)"/></g>
    ${near}<path d="M0 326Q300 268 720 320T1600 306V400H0Z" fill="#c9d8f7"/><path d="M0 356Q420 312 860 350T1600 338V400H0Z" fill="#eef4ff"/></svg>`;
  for (let i = 0; i < 34; i++) {
    const f = document.createElement('i'); const size = 3 + r() * 7;
    f.style.cssText = `left:${r() * 100}%;width:${size}px;height:${size}px;opacity:${0.25 + r() * 0.55};animation-duration:${11 + r() * 15}s;animation-delay:-${r() * 26}s`;
    box.append(f);
  }
  document.body.prepend(box);
}
export function lights() {
  const bulbs = ['#ffcf6b', '#ff6b6b', '#6fe0a8', '#7fb6ff']; const box = document.createElement('div');
  box.className = 'lights'; box.setAttribute('aria-hidden', 'true');
  let n = 0;
  box.innerHTML = [...Array(9)].map(() => `<svg viewBox="0 0 220 74"><path d="M0 5Q110 78 220 5" fill="none" stroke="#0a1430" stroke-width="3"/>${[0.1, 0.3, 0.5, 0.7, 0.9].map((t) => {
    const x = 220 * t; const y = 5 + 73 * 2 * t * (1 - t); const c = bulbs[n % 4];
    return `<g class="bulb" style="animation-delay:-${(n++ * 0.73) % 3}s"><circle cx="${x}" cy="${y + 11}" r="15" fill="${c}" opacity=".22"/><rect x="${x - 3}" y="${y - 2}" width="6" height="7" rx="1.5" fill="#0a1430"/><path d="M${x} ${y + 20}c-7-5-6-15 0-15s7 10 0 15z" fill="${c}"/></g>`;
  }).join('')}</svg>`).join('');
  return box;
}
export function confetti() {
  const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  const c = ['#ffcf6b', '#ff6b6b', '#6fe0a8', '#7fb6ff', '#fff'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%;background:${c[i % 5]};animation-delay:${Math.random() * 1.2}s;animation-duration:${2.6 + Math.random() * 2}s`;
    box.append(p);
  }
  return box;
}
