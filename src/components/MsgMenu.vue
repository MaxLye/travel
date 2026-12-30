<script setup lang="ts">
// The menu behind the "⋯" next to messages and members (inside a dialog it is placed in the dialog, or it would be covered). It sits by the button, above it when there is no room below, and closes on a click outside or Esc
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, type CSSProperties } from 'vue';
import { tr } from '../lib/i18n.ts';
import Icon from './Icon.vue';
export interface Act { k: string; icon: string; text: string; bad?: boolean; run: () => unknown }
const p = defineProps<{ anchor: HTMLElement; items: Act[]; label?: string }>(), emit = defineEmits<{ close: [] }>(), el = useTemplateRef('el'), at = ref<CSSProperties>({ visibility: 'hidden' });
function place() {
  const r = p.anchor.getBoundingClientRect(), v = window.visualViewport, end = v ? v.offsetTop + v.height : innerHeight, w = el.value!.offsetWidth, h = el.value!.offsetHeight;
  if (!p.anchor.isConnected || r.bottom < 0 || r.top > end) return emit('close'); // The button has scrolled out of view
  const low = r.bottom + 4 + h > end - 8 && r.top - h - 4 >= 8;
  at.value = { left: `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8)}px`, top: `${low ? r.top - h - 4 : r.bottom + 4}px` };
}
const outside = (e: Event) => { if (!el.value!.contains(e.target as Node) && !p.anchor.contains(e.target as Node)) emit('close'); };
function key(e: KeyboardEvent) {
  const list = [...el.value!.children] as HTMLElement[], i = list.indexOf(document.activeElement as HTMLElement), step = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number | undefined>)[e.key];
  if (e.key === 'Escape') { e.preventDefault(); p.anchor.focus(); emit('close'); } else if (e.key === 'Tab') emit('close');
  else if (step) { e.preventDefault(); list.at((i + step) % list.length)!.focus(); }
}
function pick(x: Act) { p.anchor.focus({ preventScroll: true }); emit('close'); x.run(); } // Return the focus to the button first, so it can come back after a dialog closes
onMounted(async () => { place(); await nextTick(); (el.value?.children[0] as HTMLElement | undefined)?.focus({ preventScroll: true }); document.addEventListener('pointerdown', outside, true); addEventListener('scroll', place, true); addEventListener('resize', place); });
onBeforeUnmount(() => { document.removeEventListener('pointerdown', outside, true); removeEventListener('scroll', place, true); removeEventListener('resize', place); });
</script>

<template>
  <Teleport :to="anchor.closest('dialog') || 'body'"><div ref="el" class="menu" role="menu" :aria-label="label || tr('Message options')" :style="at" @keydown="key"><button v-for="x in items" :key="x.k" type="button" role="menuitem" tabindex="-1" :class="[x.k, { bad: x.bad }]" @click="pick(x)"><Icon :n="x.icon" />{{ x.text }}</button></div></Teleport>
</template>
