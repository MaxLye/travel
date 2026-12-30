<script setup lang="ts">
// 讯息或成员旁边「⋯」点开的选单（在视窗里就放在视窗里，不然会被盖住）：贴着按钮放，下面不够就放上面；点外面、按 Esc 就收起来
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, type CSSProperties } from 'vue';
import { tr } from '../lib/i18n.ts';
import Icon from './Icon.vue';
export interface Act { k: string; icon: string; text: string; bad?: boolean; run: () => unknown }
const p = defineProps<{ anchor: HTMLElement; items: Act[]; label?: string }>(), emit = defineEmits<{ close: [] }>(), el = useTemplateRef('el'), at = ref<CSSProperties>({ visibility: 'hidden' });
function place() {
  const r = p.anchor.getBoundingClientRect(), v = window.visualViewport, end = v ? v.offsetTop + v.height : innerHeight, w = el.value!.offsetWidth, h = el.value!.offsetHeight;
  if (!p.anchor.isConnected || r.bottom < 0 || r.top > end) return emit('close'); // 按钮已经滑出画面
  const low = r.bottom + 4 + h > end - 8 && r.top - h - 4 >= 8;
  at.value = { left: `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8)}px`, top: `${low ? r.top - h - 4 : r.bottom + 4}px` };
}
const outside = (e: Event) => { if (!el.value!.contains(e.target as Node) && !p.anchor.contains(e.target as Node)) emit('close'); };
function key(e: KeyboardEvent) {
  const list = [...el.value!.children] as HTMLElement[], i = list.indexOf(document.activeElement as HTMLElement), step = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number | undefined>)[e.key];
  if (e.key === 'Escape') { e.preventDefault(); p.anchor.focus(); emit('close'); } else if (e.key === 'Tab') emit('close');
  else if (step) { e.preventDefault(); list.at((i + step) % list.length)!.focus(); }
}
function pick(x: Act) { p.anchor.focus({ preventScroll: true }); emit('close'); x.run(); } // 先把焦点还给按钮，视窗关掉后才回得来
onMounted(async () => { place(); await nextTick(); (el.value?.children[0] as HTMLElement | undefined)?.focus({ preventScroll: true }); document.addEventListener('pointerdown', outside, true); addEventListener('scroll', place, true); addEventListener('resize', place); });
onBeforeUnmount(() => { document.removeEventListener('pointerdown', outside, true); removeEventListener('scroll', place, true); removeEventListener('resize', place); });
</script>

<template>
  <Teleport :to="anchor.closest('dialog') || 'body'"><div ref="el" class="menu" role="menu" :aria-label="label || tr('这则讯息的选项')" :style="at" @keydown="key"><button v-for="x in items" :key="x.k" type="button" role="menuitem" tabindex="-1" :class="[x.k, { bad: x.bad }]" @click="pick(x)"><Icon :n="x.icon" />{{ x.text }}</button></div></Teleport>
</template>
