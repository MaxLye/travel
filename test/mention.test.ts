import test from 'node:test';
import assert from 'node:assert/strict';
import { audience } from '../worker/routes/chat.ts';
import { called, encode, people, pieces, spell, typing, type Callable, type Who } from '../shared/mention.ts';

const P = [{ id: 'all', label: '所有人' }, ...people([{ id: 1, name: 'Dan' }, { id: 2, name: 'Dan Goh' }, { id: 3, name: '二哥', own: 'FK Loi' }, { id: 4, name: 'HK Lye' }, { id: 5, name: 'HK Lye' }, { id: 6, name: 'C++ (a|b)' }, { id: 7, name: '小明' }, { id: 8, name: '小明明' }, { id: 9, name: 'x', own: 'Dan' }])] as Callable[];
test('@名字 换成编号', () => {
  for (const [a, b] of [['@Dan 你好', '@{1} 你好'], ['@Dan Goh 你好', '@{2} 你好'], ['@dan goh', '@{2}'], ['@Daniel', '@Daniel'], ['@Dan Gohx', '@{1} Gohx'], ['请@二哥看一下', '请@{3}看一下'], ['＠二哥', '@{3}'], ['@FK Loi', '@{3}'], ['@小明@小明明', '@{7}@{8}'], ['@小明你好', '@{7}你好'],
    ['@HK Lye', '@HK Lye'], ['@HK Lye#5 @HK Lye#4!', '@{5} @{4}!'], ['@HK Lye#55', '@HK Lye#55'], ['@C++ (a|b) $&', '@{6} $&'], ['foo@dan.com', 'foo@dan.com'], ['@所有人 集合', '@{all} 集合'], ['没有人', '没有人'], ['@', '@']]) assert.equal(encode(a, P), b, a);
  assert.equal(encode('@Dan', []), '@Dan'); assert.equal(P.find(p => p.id === 9)!.also, null); // 原名跟别人显示的名字撞到时，以显示的为准
});
test('显示与判断 @ 到谁', () => {
  const name = (k: Who) => ({ 3: '二哥', all: '所有人' } as Record<Who, string>)[k];
  assert.equal(spell('@{3} 和 @{99}，@{all}', name), '@二哥 和 @{99}，@所有人'); assert.deepEqual([...called('@{3}@{all} @{3}')], [3, 'all']); assert.deepEqual([...called('@{} @{x} @3 {3}')], []);
  for (const cut of ['好 @{12', '好 @{', '好 @{al']) assert.equal(spell(cut, name), '好 '); assert.deepEqual(pieces('a@b'), ['a@b']); assert.equal(spell('@{3}', () => '@{3} {name} $&'), '@@{3} {name} $&');
});
test('正在打的 @', () => {
  for (const [a, b] of [['@', { at: 0, q: '' }], ['嗨 @Da', { at: 2, q: 'da' }], ['请@小', { at: 1, q: '小' }], ['a@b', null], ['@ 5pm', null], ['@Dan\n', null], ['没有', null], ['@' + 'x'.repeat(41), null], ['＠dan g', { at: 0, q: 'dan g' }]] as [string, ReturnType<typeof typing>][]) assert.deepEqual(typing(a), b, a);
});
test('推播分给谁：全部、只有 @ 到我、完全不收，一个人只收一则', () => {
  const mode = new Map([[1, 1], [2, 1], [3, 1], [4, 0], [5, 0], [6, 2], [7, 2]]), go = (to: number[], at: Who[], r: number) => audience(to, mode, new Set(at), r), all = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(go(all, [3, 4, 6], 2), { at: [3, 4], reply: [2], other: [1] }); // 完全不收的，指名 @ 也不送
  assert.deepEqual(go(all, ['all'], 7), { at: [4, 5], reply: [], other: [1, 2, 3] }); assert.deepEqual(go(all, [], 4), { at: [], reply: [], other: [1, 2, 3] });
  assert.deepEqual(go([4], [4, 'all'], 4), { at: [4], reply: [], other: [] }); assert.deepEqual(go([], [1], 1), { at: [], reply: [], other: [] });
});
