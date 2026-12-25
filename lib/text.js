// Forgiving word matching for typed answers.
export const clean = (s, max = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').replace(/^(a|an|the) /, '').trim();

function distance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const singular = (w) => (w.length > 3 ? w.replace(/(?<=[sxz]|ch|sh)es$|(?<!s)s$/, '') : w);

/** True when `said` is `want`, a near-miss spelling of it, or a phrase that contains it. */
export function matches(want, said) {
  const a = norm(want).split(' ').map(singular).join(' ');
  const b = norm(said).split(' ').map(singular).join(' ');
  if (!a || !b) return false;
  if (a === b || ` ${b} `.includes(` ${a} `)) return true;
  const x = a.replaceAll(' ', ''); const y = b.replaceAll(' ', '');
  if (x === y) return true;
  const n = Math.min(x.length, y.length);
  return distance(x, y) <= (n >= 8 ? 2 : n >= 5 ? 1 : 0);
}
/** Commas separate alternatives, such as "sofa, couch". */
export const matchesAny = (wants, said) => String(wants).split(',').some((w) => matches(w, said));
