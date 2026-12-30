<script setup lang="ts">
// The large view used by the whole app (opened from lib/viewer.ts): swipe, arrows or keyboard to change, pinch to zoom
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import Icon from '../components/Icon.vue';
import SaveImage from '../components/SaveImage.vue';
import Veil from '../components/Veil.vue';
import ZoomImage from '../components/ZoomImage.vue';
import { tr } from '../lib/i18n.ts';
import { useVeil } from '../lib/veil.ts';
import { useUi } from '../stores/ui.ts';
import type { Shot, ViewerOptions } from '../lib/viewer.ts';
const p = defineProps<{ list: () => Shot[]; start: string } & ViewerOptions>(), emit = defineEmits<{ close: [] }>(), ui = useUi(), box = useTemplateRef('box'), { veiled, show } = p.veil || useVeil();
// Looking at key. If it disappears (removed here, or deleted by someone else), stay in place and show the next one; close only when none are left
const list = computed(() => p.list()), key = ref(p.start), last = ref(0), at = computed(() => { const i = list.value.findIndex(x => x.key === key.value); return i < 0 ? Math.min(last.value, list.value.length - 1) : i; }), x = computed<Shot | undefined>(() => list.value[at.value]);
watch([() => x.value?.key, at], ([k, i]) => { if (!k) return emit('close'); key.value = k; last.value = i; }, { immediate: true });
// Change picture. At the end, if more can be loaded, load them first
const side = ref(0), loading = ref(false), more = computed(() => !!p.more?.has()), can = (n: number) => !!list.value[at.value + n] || (n === p.more?.side && more.value);
async function move(n: number) {
  if (loading.value || !can(n)) return;
  if (!list.value[at.value + n]) { loading.value = true; await ui.run(p.more!.load); loading.value = false; }
  const to = list.value[at.value + n]; if (to) { side.value = n; key.value = to.key; }
}
const near = computed(() => [1, -1].map(n => list.value[at.value + n]).filter(y => y && !y.flagged).map(y => y.url).join('\n')); // Load the previous and next ones in advance
watch(near, s => { for (const u of s.split('\n')) if (u) new Image().src = u; }, { immediate: true });
const top = () => [...document.querySelectorAll('dialog')].at(-1)?.contains(box.value), press = (e: KeyboardEvent) => { if (!top()) return; if (e.key === 'ArrowLeft') move(-1); else if (e.key === 'ArrowRight') move(1); }; // Do not change while another dialog is on top (confirming a removal, for example)
onMounted(() => addEventListener('keydown', press)); onBeforeUnmount(() => removeEventListener('keydown', press));
// Swiping: the picture follows the finger and changes only if it went far enough. With a second finger, or when zoomed in, the gesture zooms and moves the picture instead
let from: [number, number] | null = null; const big = ref(false), dx = ref(0);
const far = (e: PointerEvent) => { const a = e.clientX - from![0], b = e.clientY - from![1]; return Math.abs(a) > Math.abs(b) * 1.5 ? a : 0; }, stop = () => { from = null; dx.value = 0; };
const down = (e: PointerEvent) => { stop(); if (e.isPrimary && !big.value && e.pointerType !== 'mouse') from = [e.clientX, e.clientY]; };
const drag = (e: PointerEvent) => { if (!from || !e.isPrimary) return; if (big.value) return stop(); const a = far(e); dx.value = Math.abs(a) < 10 ? 0 : can(a < 0 ? 1 : -1) ? a : a / 4; };
const up = (e: PointerEvent) => { const a = from && !big.value ? far(e) : 0; stop(); if (Math.abs(a) > 48) move(a < 0 ? 1 : -1); };
const hold = (e: TouchEvent) => { if (dx.value && e.cancelable) e.preventDefault(); }; // Do not let the browser treat it as scrolling too, or it thinks scrolling is still going on and ignores a tap on close right after
const look = computed(() => ({ class: ['slide', { drag: dx.value, right: side.value > 0, left: side.value < 0 }], style: dx.value ? { transform: `translateX(${dx.value}px)` } : undefined }));
const many = computed(() => list.value.length > 1 || more.value), note = computed(() => loading.value ? tr('Loading…') : [list.value.length > 1 && !more.value && `${at.value + 1} / ${list.value.length}`, x.value?.sub].filter(Boolean).join(' · ')); // Until everything is loaded we do not know how many there are
</script>

<template>
  <BaseModal v-if="x" :title="x.title" @close="emit('close')">
    <div ref="box" class="viewer" :class="{ many }" @pointerdown="down" @pointermove="drag" @pointerup="up" @pointercancel="stop" @touchmove="hold">
      <Veil v-if="veiled(x)" :key="'v' + x.key" v-bind="look" @show="show(x)" />
      <ZoomImage v-else :key="x.key" v-bind="look" :src="x.url" :w="x.w" :h="x.h" :alt="x.alt || x.title" @zoomed="big = $event" />
      <button type="button" class="icon" :aria-label="tr('Previous photo')" :disabled="!can(-1)" @click="move(-1)"><Icon n="back" /></button>
      <button type="button" class="icon next" :aria-label="tr('Next photo')" :disabled="!can(1)" @click="move(1)"><Icon n="back" /></button>
    </div>
    <p v-if="note" class="small mute num" style="text-align:center;white-space:normal" aria-live="polite">{{ note }}</p>
    <div v-if="(go && x.id) || (x.name && !veiled(x))" class="two"><button v-if="go && x.id" type="button" class="btn" @click="go(x)">{{ tr('Show in chat') }}</button><SaveImage v-if="x.name && !veiled(x)" :key="x.key" :url="x.url" :name="x.name" :style="go && x.id ? undefined : 'grid-column:1/-1'" /></div>
    <Btn v-if="x.remove" :key="'r' + x.key" class="bad" :action="x.remove.run">{{ x.remove.text }}</Btn>
  </BaseModal>
</template>
