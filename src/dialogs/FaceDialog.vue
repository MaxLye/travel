<script setup lang="ts">
// 裁头像：拖动决定位置，滑杆、滚轮或双指放大；键盘用方向键
import { onMounted, ref, useTemplateRef, watch } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { tr } from '../lib/i18n.ts';
import { squareWebp } from '../lib/photo.ts';
const p = defineProps<{ src: HTMLCanvasElement; save: (b: Blob) => unknown }>(), emit = defineEmits<{ close: [] }>(), cv = useTemplateRef<HTMLCanvasElement>('cv'), zoom = ref(1), MAX = 5, W = p.src.width, H = p.src.height;
let x = W / 2, y = Math.min(W, H) / 2 + (H - Math.min(W, H)) * .35; // 直的照片，脸多半在上半部
const side = () => Math.min(W, H) / zoom.value, keep = (v: number, max: number) => Math.min(Math.max(v, side() / 2), max - side() / 2);
function paint() { x = keep(x, W); y = keep(y, H); const c = cv.value!, s = side(); c.getContext('2d')!.drawImage(p.src, x - s / 2, y - s / 2, s, s, 0, 0, c.width, c.height); }
const scale = (v: number) => { zoom.value = Math.min(MAX, Math.max(1, v)); }, move = (dx: number, dy: number) => { const k = side() / cv.value!.clientWidth; x -= dx * k; y -= dy * k; paint(); };
const on = new Map<number, [number, number]>();
function down(e: PointerEvent) { cv.value!.setPointerCapture(e.pointerId); on.set(e.pointerId, [e.clientX, e.clientY]); }
function drag(e: PointerEvent) {
  const was = on.get(e.pointerId); if (!was) return; const at: [number, number] = [e.clientX, e.clientY], other = [...on].find(([id]) => id !== e.pointerId)?.[1];
  if (other) scale(zoom.value * Math.hypot(at[0] - other[0], at[1] - other[1]) / Math.max(1, Math.hypot(was[0] - other[0], was[1] - other[1])));
  move((at[0] - was[0]) / on.size, (at[1] - was[1]) / on.size); on.set(e.pointerId, at);
}
const up = (e: PointerEvent) => on.delete(e.pointerId), KEYS: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
function key(e: KeyboardEvent) { const d = KEYS[e.key]; if (d) { e.preventDefault(); move(d[0] * 12, d[1] * 12); } }
async function done() { const s = side(); await p.save(await squareWebp(p.src, x - s / 2, y - s / 2, s)); emit('close'); }
watch(zoom, paint); onMounted(paint);
</script>

<template>
  <BaseModal help="me" :title="tr('调整头像')" @close="emit('close')">
    <ActForm class="stack" :action="done" :submit="tr('用这张')">
      <div class="facecut"><canvas ref="cv" width="560" height="560" tabindex="0" role="img" :aria-label="tr('头像预览，用方向键移动')" @pointerdown="down" @pointermove="drag" @pointerup="up" @pointercancel="up" @wheel.prevent="scale(zoom * (1 - Math.sign($event.deltaY) * .1))" @keydown="key"></canvas></div>
      <label class="f">{{ tr('放大') }}<input v-model.number="zoom" type="range" name="zoom" min="1" :max="MAX" step=".01"></label>
      <p class="small mute">{{ tr('拖动照片调整位置。大家看到的是圆圈里面的部分。') }}</p>
    </ActForm>
  </BaseModal>
</template>
