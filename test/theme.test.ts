import test from 'node:test';
import assert from 'node:assert/strict';
(globalThis as Record<string, unknown>).matchMedia = () => ({ matches: false, addEventListener() {} });
(globalThis as Record<string, unknown>).document = { documentElement: { style: { setProperty() {} } }, querySelectorAll: () => [] };
const { palette, contrast, PRESETS } = await import('../src/lib/theme.ts');
test('readable in any colour', () => {
  const list = [...PRESETS.map(x => x[1]), '#ffffff', '#000000', '#ffff00', '#00ff00', '#0000ff', '#ff0000'];
  for (let i = 0; i < 500; i++) list.push('#' + Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, '0'));
  for (const c of list) for (const dark of [false, true]) {
    const p = palette(c, dark), ink = dark ? '#e8ecf3' : '#18212f', mute = dark ? '#a3adbd' : '#576274';
    for (const [a, b] of [[p.pri, p.bg], [p.pri, p.card], [p.pri, p.soft], [p.pri, p['on-pri']], [ink, p.soft], [mute, p.bg], [mute, p.card]]) assert.ok(contrast(a, b) >= 4.5, `${c} dark=${dark} ${a}/${b} ${contrast(a, b)}`);
  }
});
