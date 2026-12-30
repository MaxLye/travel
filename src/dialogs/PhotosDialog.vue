<script setup lang="ts">
// 看大图，整个 App 都用这一个（从 lib/viewer.ts 打开）：左右滑、按箭头或键盘换张，双指放大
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
// 正在看 key 那一张。它不见了（自己移除、对方删掉）就留在原位看下一张，全部没有了才关
const list = computed(() => p.list()), key = ref(p.start), last = ref(0), at = computed(() => { const i = list.value.findIndex(x => x.key === key.value); return i < 0 ? Math.min(last.value, list.value.length - 1) : i; }), x = computed<Shot | undefined>(() => list.value[at.value]);
watch([() => x.value?.key, at], ([k, i]) => { if (!k) return emit('close'); key.value = k; last.value = i; }, { immediate: true });
// 换张。滑到底但还有没载入的，就先载入
const side = ref(0), loading = ref(false), more = computed(() => !!p.more?.has()), can = (n: number) => !!list.value[at.value + n] || (n === p.more?.side && more.value);
async function move(n: number) {
  if (loading.value || !can(n)) return;
  if (!list.value[at.value + n]) { loading.value = true; await ui.run(p.more!.load); loading.value = false; }
  const to = list.value[at.value + n]; if (to) { side.value = n; key.value = to.key; }
}
const near = computed(() => [1, -1].map(n => list.value[at.value + n]).filter(y => y && !y.flagged).map(y => y.url).join('\n')); // 先载好前后两张
watch(near, s => { for (const u of s.split('\n')) if (u) new Image().src = u; }, { immediate: true });
const top = () => [...document.querySelectorAll('dialog')].at(-1)?.contains(box.value), press = (e: KeyboardEvent) => { if (!top()) return; if (e.key === 'ArrowLeft') move(-1); else if (e.key === 'ArrowRight') move(1); }; // 上面又开了视窗（例如确认移除）就不换
onMounted(() => addEventListener('keydown', press)); onBeforeUnmount(() => removeEventListener('keydown', press));
// 手指滑：图片跟着手指走，放开时够远才换张；第二只手指放上来、或已经放大时，是在缩放和移动图片，不换张
let from: [number, number] | null = null; const big = ref(false), dx = ref(0);
const far = (e: PointerEvent) => { const a = e.clientX - from![0], b = e.clientY - from![1]; return Math.abs(a) > Math.abs(b) * 1.5 ? a : 0; }, stop = () => { from = null; dx.value = 0; };
const down = (e: PointerEvent) => { stop(); if (e.isPrimary && !big.value && e.pointerType !== 'mouse') from = [e.clientX, e.clientY]; };
const drag = (e: PointerEvent) => { if (!from || !e.isPrimary) return; if (big.value) return stop(); const a = far(e); dx.value = Math.abs(a) < 10 ? 0 : can(a < 0 ? 1 : -1) ? a : a / 4; };
const up = (e: PointerEvent) => { const a = from && !big.value ? far(e) : 0; stop(); if (Math.abs(a) > 48) move(a < 0 ? 1 : -1); };
const hold = (e: TouchEvent) => { if (dx.value && e.cancelable) e.preventDefault(); }; // 不让浏览器也当成滑动，不然放开后会以为还在滑，马上按关闭会没反应
const look = computed(() => ({ class: ['slide', { drag: dx.value, right: side.value > 0, left: side.value < 0 }], style: dx.value ? { transform: `translateX(${dx.value}px)` } : undefined }));
const many = computed(() => list.value.length > 1 || more.value), note = computed(() => loading.value ? tr('读取中…') : [list.value.length > 1 && !more.value && `${at.value + 1} / ${list.value.length}`, x.value?.sub].filter(Boolean).join(' · ')); // 还没全部载入时不知道总共几张
</script>

<template>
  <BaseModal v-if="x" :title="x.title" @close="emit('close')">
    <div ref="box" class="viewer" :class="{ many }" @pointerdown="down" @pointermove="drag" @pointerup="up" @pointercancel="stop" @touchmove="hold">
      <Veil v-if="veiled(x)" :key="'v' + x.key" v-bind="look" @show="show(x)" />
      <ZoomImage v-else :key="x.key" v-bind="look" :src="x.url" :w="x.w" :h="x.h" :alt="x.alt || x.title" @zoomed="big = $event" />
      <button type="button" class="icon" :aria-label="tr('上一张')" :disabled="!can(-1)" @click="move(-1)"><Icon n="back" /></button>
      <button type="button" class="icon next" :aria-label="tr('下一张')" :disabled="!can(1)" @click="move(1)"><Icon n="back" /></button>
    </div>
    <p v-if="note" class="small mute num" style="text-align:center;white-space:normal" aria-live="polite">{{ note }}</p>
    <div v-if="(go && x.id) || (x.name && !veiled(x))" class="two"><button v-if="go && x.id" type="button" class="btn" @click="go(x)">{{ tr('在聊天里看') }}</button><SaveImage v-if="x.name && !veiled(x)" :key="x.key" :url="x.url" :name="x.name" :style="go && x.id ? undefined : 'grid-column:1/-1'" /></div>
    <Btn v-if="x.remove" :key="'r' + x.key" class="bad" :action="x.remove.run">{{ x.remove.text }}</Btn>
  </BaseModal>
</template>
