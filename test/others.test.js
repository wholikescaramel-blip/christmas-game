import test from 'node:test'; import assert from 'node:assert/strict';
import { HOST, jpg, base, post, get, host, step, crowd, open, close, sleep } from './helpers.js';
import { matches, matchesAny } from '../lib/text.js';
import { MOVIES } from '../lib/content.js';
test.after(close);
let people;
test('answer matching', () => {
  for (const [a, b] of [['pineapple', 'Pine apple'], ['zebra', 'zebras!'], ['doughnut', 'dougnut'], ['octopus', 'an octopus'], ['momos', 'I love momo'], ['Pokémon', 'pokemon'], ['चाय', 'चाय'], ['dress', 'dresses']]) assert.ok(matches(a, b), `${a} / ${b}`);
  for (const [a, b] of [['cat', 'car'], ['pizza', 'pasta'], ['tea', 'steak'], ['zebra', '']]) assert.ok(!matches(a, b), `${a} / ${b}`);
  assert.ok(matchesAny('sofa, couch', 'Couch')); assert.ok(!matchesAny('sofa,', '?'));
  for (const list of Object.values(MOVIES)) assert.equal(new Set(list.map((m) => m[1])).size, list.length);
  assert.ok(!/\p{Regional_Indicator}/u.test(JSON.stringify(MOVIES)), 'Windows cannot show flag emojis');
});
test('two truths and a lie', async () => {
  people = await crowd();
  assert.match((await post({ action: 'entry', kind: 'lies', a: 'x', b: 'X', lie: 'y' }, people[0].h)).error, /different/);
  for (const p of people) await post({ action: 'entry', kind: 'lies', a: `true a${p.i}`, b: `true b${p.i}`, lie: `LIE ${p.i}` }, p.h);
  assert.ok(!JSON.stringify(await get(people[1].h)).includes('LIE 0'));
  await host('start', { type: 'lies' });
  for (let round = 0; round < 10; round++) {
    let s = await open();
    assert.equal(s.options.length, 3); assert.equal(s.answer, undefined);
    const lie = s.options.find((o) => o.label.startsWith('LIE')).id;
    const owner = people.find((p) => `P${p.i}` === s.prompt.who);
    await Promise.all(people.filter((p) => p !== owner).map((p) => post({ action: 'move', run: s.run, round, choice: p.i < 3 ? lie : s.options.find((o) => o.id !== lie).id }, p.h)));
    s = await get(); assert.equal(s.phase, 'reveal'); assert.equal(s.answer, lie);
    await step('next');
  }
  const s = await get(); assert.equal(s.phase, 'final'); assert.equal(s.board.filter((r) => r.score).length, 3);
});
test('emoji movies', async () => {
  await host('start', { type: 'emoji', opts: { pack: 'bollywood', count: 4 } });
  for (let round = 0; round < 4; round++) {
    const s = await open();
    assert.equal(s.total, 4); assert.equal(s.options.length, 4); assert.equal(s.answer, undefined);
    const right = MOVIES.bollywood.find((m) => m[0] === s.prompt.emoji)[1];
    await Promise.all(people.map((p) => post({ action: 'move', run: s.run, round, choice: s.options.find((o) => (o.label === right) === (p.i === 7)).id }, p.h)));
    assert.equal((await get()).answerText, right); await step('next');
  }
  assert.equal((await get()).board[0].name, 'P7');
});
test('zoom it', async () => {
  assert.match((await post({ action: 'start', type: 'zoom', opts: { pack: 'mine' } }, HOST)).error, /Add a picture/);
  await host('zoomAdd', { photo: jpg('z'), answer: 'sofa, couch', focus: [0.2, 0.9] });
  await host('zoomAdd', { photo: jpg('y'), answer: 'sofa, couch', focus: [2, -1] });
  await host('start', { type: 'zoom', opts: { pack: 'mine', count: 8, seconds: 3 } });
  let s = await open();
  assert.equal(s.total, 2); assert.equal(s.answerText, undefined); assert.ok((await get(HOST)).answerText);
  assert.equal((await fetch(`${base}?photo=round&run=${s.run}&round=0`)).status, 200);
  const guess = (p, text, round) => post({ action: 'move', run: s.run, round, text }, p.h);
  assert.equal((await guess(people[1], 'table', 0)).right, false);
  await sleep(3100);
  const both = await Promise.all([guess(people[2], 'a couch', 0), guess(people[3], 'cuoch', 0)]);
  assert.equal(both[0].right, true);
  s = await get(); assert.equal(s.phase, 'reveal'); assert.equal(s.winner.name, 'P2'); assert.equal(s.winner.points, 850);
  await step('next'); await open();
  await guess(people[4], 'settee', 1);
  await step('accept', { id: people[4].id });
  s = await get(); assert.equal(s.winner.name, 'P4'); assert.equal(s.winner.points, 1000);
  await step('next'); assert.equal((await get()).board[0].name, 'P4');
  await host('start', { type: 'zoom', opts: { count: 5 } }); assert.equal((await get()).total, 5); await host('hub');
});
test('bingo', async () => {
  assert.match((await post({ action: 'start', type: 'bingo' }, HOST)).error, /category/);
  await post({ action: 'entry', kind: 'cat', cat: 'Food' }, people[0].h); await post({ action: 'entry', kind: 'cat', cat: 'Films' }, people[1].h);
  await host('start', { type: 'bingo' });
  const first = (await get()).category; await step('redraw'); assert.notEqual((await get()).category, first);
  await step('next');
  let s = await get(); assert.equal(s.phase, 'build');
  const card = (p, words) => post({ action: 'move', run: s.run, words }, p.h);
  assert.match((await card(people[0], ['a'])).error, /all 9/);
  assert.match((await card(people[0], Array(9).fill('a'))).error, /different/);
  const A = ['pizza', 'momos', 'biryani', 'noodles', 'curry', 'bread', 'butter', 'cheese', 'mango'];
  await card(people[0], [...A].reverse()); await card(people[0], A);
  await card(people[1], ['pizza', 'tomato', 'onion', 'momos', 'grape', 'papaya', 'garlic', 'pepper', 'salad']);
  await step('next'); s = await get(people[0].h); assert.equal(s.phase, 'play');
  assert.match((await card(people[2], A)).error, /locked/);
  const t1 = s.turn.id;
  await step('call', { word: 'I love pizza' }); assert.notEqual((await get()).turn.id, t1);
  await step('call', { word: 'momo' }); await step('call', { word: 'oops butter' }); await step('undo'); await step('skip');
  await step('call', { word: 'Biriyani, rice' });
  s = await get(people[0].h);
  assert.deepEqual(s.card.marks, [true, true, true, false, false, false, false, false, false]);
  assert.equal(s.card.lines, 1); assert.equal(s.card.lineAt, 3); assert.equal(s.progress[0].name, 'P0'); assert.equal(s.progress[1].marked, 2);
  await step('next'); s = await get();
  assert.equal(s.phase, 'final'); assert.equal(s.board[0].name, 'P0'); assert.equal(s.board[1].party, 8); assert.equal(s.board[2].party, 0);
  assert.deepEqual(Object.keys(s.played).sort(), ['bingo', 'emoji', 'lies', 'zoom']);
  await host('resetScores'); s = await get(); assert.deepEqual(s.played, {}); assert.equal(s.phase, 'hub');
});
