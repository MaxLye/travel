import test from 'node:test';
import assert from 'node:assert/strict';
import { audience } from '../worker/routes/chat.ts';
import { called, encode, people, pieces, spell, typing, type Callable, type Who } from '../shared/mention.ts';

const P = [{ id: 'all', label: 'everyone' }, ...people([{ id: 1, name: 'Dan' }, { id: 2, name: 'Dan Goh' }, { id: 3, name: '二哥', own: 'FK Loi' }, { id: 4, name: 'HK Lye' }, { id: 5, name: 'HK Lye' }, { id: 6, name: 'C++ (a|b)' }, { id: 7, name: '小明' }, { id: 8, name: '小明明' }, { id: 9, name: 'x', own: 'Dan' }])] as Callable[];
test('@name becomes an id', () => {
  for (const [a, b] of [['@Dan hello', '@{1} hello'], ['@Dan Goh hello', '@{2} hello'], ['@dan goh', '@{2}'], ['@Daniel', '@Daniel'], ['@Dan Gohx', '@{1} Gohx'], ['请@二哥看一下', '请@{3}看一下'], ['＠二哥', '@{3}'], ['@FK Loi', '@{3}'], ['@小明@小明明', '@{7}@{8}'], ['@小明你好', '@{7}你好'],
    ['@HK Lye', '@HK Lye'], ['@HK Lye#5 @HK Lye#4!', '@{5} @{4}!'], ['@HK Lye#55', '@HK Lye#55'], ['@C++ (a|b) $&', '@{6} $&'], ['foo@dan.com', 'foo@dan.com'], ['@everyone meet up', '@{all} meet up'], ['nobody', 'nobody'], ['@', '@']]) assert.equal(encode(a, P), b, a);
  assert.equal(encode('@Dan', []), '@Dan'); assert.equal(P.find(p => p.id === 9)!.also, null); // When an original name is the same as someone else's displayed name, the displayed one wins
});
test('displaying, and telling who is mentioned', () => {
  const name = (k: Who) => ({ 3: '二哥', all: 'everyone' } as Record<Who, string>)[k];
  assert.equal(spell('@{3} and @{99}, @{all}', name), '@二哥 and @{99}, @everyone'); assert.deepEqual([...called('@{3}@{all} @{3}')], [3, 'all']); assert.deepEqual([...called('@{} @{x} @3 {3}')], []);
  for (const cut of ['ok @{12', 'ok @{', 'ok @{al']) assert.equal(spell(cut, name), 'ok '); assert.deepEqual(pieces('a@b'), ['a@b']); assert.equal(spell('@{3}', () => '@{3} {name} $&'), '@@{3} {name} $&');
});
test('the @ being typed', () => {
  for (const [a, b] of [['@', { at: 0, q: '' }], ['hey @Da', { at: 4, q: 'da' }], ['请@小', { at: 1, q: '小' }], ['a@b', null], ['@ 5pm', null], ['@Dan\n', null], ['none', null], ['@' + 'x'.repeat(41), null], ['＠dan g', { at: 0, q: 'dan g' }]] as [string, ReturnType<typeof typing>][]) assert.deepEqual(typing(a), b, a);
});
test('who gets a notification: everything, only mentions, or nothing, and never more than one per person', () => {
  const mode = new Map([[1, 1], [2, 1], [3, 1], [4, 0], [5, 0], [6, 2], [7, 2]]), go = (to: number[], at: Who[], r: number) => audience(to, mode, new Set(at), r), all = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(go(all, [3, 4, 6], 2), { at: [3, 4], reply: [2], other: [1] }); // Those who chose nothing get nothing, even when mentioned by name
  assert.deepEqual(go(all, ['all'], 7), { at: [4, 5], reply: [], other: [1, 2, 3] }); assert.deepEqual(go(all, [], 4), { at: [], reply: [], other: [1, 2, 3] });
  assert.deepEqual(go([4], [4, 'all'], 4), { at: [4], reply: [], other: [] }); assert.deepEqual(go([], [1], 1), { at: [], reply: [], other: [] });
});
