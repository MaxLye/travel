<script setup lang="ts">
// Large view: pinch to zoom, drag to look around, double-tap to zoom in or reset. Only the picture moves and never the whole page, so the gestures are handled here
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { zoomTo, type View } from '../lib/zoom.ts';
const p = defineProps<{ src: string; alt: string; w?: number | null; h?: number | null }>(), emit = defineEmits<{ zoomed: [on: boolean] }>();
const box = useTemplateRef('box'), img = useTemplateRef('img'), at = ref<View>({ s: 1, x: 0, y: 0 }), ease = ref(false);
type Spot = [number, number];
// Where the picture is and how big, without zoom, measured from the top left of the frame
const size = () => { const b = box.value!, i = img.value!; return { W: b.clientWidth, H: b.clientHeight, l: i.offsetLeft, t: i.offsetTop, w: i.offsetWidth, h: i.offsetHeight }; };
const spot = (e: { clientX: number; clientY: number }): Spot => { const r = box.value!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function set(from: View, a: Spot, b: Spot, s: number, soft = false) { const was = at.value.s > 1; ease.value = soft; at.value = zoomTo(from, size(), a, b, s); if (was !== at.value.s > 1) emit('zoomed', !was); }
const flip = (c: Spot) => { set(at.value, c, c, at.value.s > 1 ? 1 : 2.5, true); };
// Fingers: two to zoom (and move at the same time), one to drag once zoomed in
let from: View | null = null, start: Spot = [0, 0], gap = 0, still = false, tap: { t: number; c: Spot } | null = null;
const mid = (l: TouchList): Spot => { const a = spot(l[0]!), b = l[1] ? spot(l[1]) : a; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }, far = (l: TouchList) => l[1] ? Math.hypot(l[0]!.clientX - l[1].clientX, l[0]!.clientY - l[1].clientY) : 0;
const mine = (e: Event) => box.value!.contains(e.target as Node);
function grab(l: TouchList) { from = at.value; start = mid(l); gap = far(l); }
function down(e: TouchEvent) {
  still = e.touches.length === 1 && mine(e);
  if (e.touches.length > 1) { e.preventDefault(); grab(e.touches); } else if (at.value.s > 1 && mine(e)) grab(e.touches); else { from = null; start = spot(e.touches[0]!); }
}
function move(e: TouchEvent) {
  const c = mid(e.touches); if (Math.hypot(c[0] - start[0], c[1] - start[1]) > 8) still = false;
  if (!from) return; if (e.cancelable) e.preventDefault();
  set(from, start, c, gap ? from.s * far(e.touches) / gap : from.s);
}
function up(e: TouchEvent) {
  if (e.touches.length) { from = null; if (at.value.s > 1) grab(e.touches); return; }
  from = null; if (at.value.s < 1.06 && at.value.s !== 1) set(at.value, [0, 0], [0, 0], 1, true);
  const now = Date.now(), c = spot(e.changedTouches[0]!); if (!still) { tap = null; return; }
  if (tap && now - tap.t < 320 && Math.hypot(c[0] - tap.c[0], c[1] - tap.c[1]) < 32) { e.preventDefault(); tap = null; flip(c); } else tap = { t: now, c };
}
// Computer: double-click, pinch on the trackpad (browsers report it as a wheel with Ctrl), and drag once zoomed in
function wheel(e: WheelEvent) { if (!e.ctrlKey) return; e.preventDefault(); const c = spot(e); set(at.value, c, c, at.value.s * Math.exp(-e.deltaY / 120)); }
let hold: { v: View; c: Spot } | null = null;
const press = (e: PointerEvent) => { if (e.pointerType !== 'mouse' || e.button || at.value.s === 1) return; hold = { v: at.value, c: spot(e) }; box.value!.setPointerCapture(e.pointerId); }, drag = (e: PointerEvent) => { if (hold) set(hold.v, hold.c, spot(e), hold.v.s); };
const fit = () => { if (img.value) set(at.value, [0, 0], [0, 0], at.value.s); }, no = (e: Event) => { e.preventDefault(); }, OPT = { passive: false } as const;
// Listen on the whole dialog: the second finger often lands outside the picture, and that must not zoom the page either. gesturestart is Safari's own
let host: HTMLElement | null = null;
const ON: [string, (e: never) => void][] = [['touchstart', down], ['touchmove', move], ['touchend', up], ['touchcancel', up], ['gesturestart', no], ['wheel', wheel]];
onMounted(() => { host = box.value!.closest('dialog') || box.value!; for (const [k, f] of ON) host.addEventListener(k, f as EventListener, OPT); addEventListener('resize', fit); });
onBeforeUnmount(() => { for (const [k, f] of ON) host?.removeEventListener(k, f as EventListener); removeEventListener('resize', fit); if (at.value.s > 1) emit('zoomed', false); });
</script>

<template>
  <div ref="box" class="zoom" :class="{ on: at.s > 1 }" @dblclick="flip(spot($event))" @pointerdown="press" @pointermove="drag" @pointerup="hold = null" @pointercancel="hold = null">
    <img ref="img" class="photo" :class="{ ease }" :src="p.src" :width="p.w ?? undefined" :height="p.h ?? undefined" :alt="p.alt" draggable="false" :style="at.s === 1 ? undefined : { transform: `translate(${at.x}px,${at.y}px) scale(${at.s})` }">
  </div>
</template>
