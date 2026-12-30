import { shallowRef, watch, type Ref } from 'vue';
// Swipe a message left or right to reply. Touch only: a mouse is for selecting text, and on a computer replying is in the "⋯" menu
const FAR = 52, MAX = 76, EDGE = 24; // How far counts, and how far it moves at most; the screen edges are left for the phone's own back gesture
export interface Pull { id: number; x: number; ready: boolean }
export function usePull(box: Readonly<Ref<HTMLElement | null>>, may: (id: number) => boolean, done: (id: number) => void) {
  const pull = shallowRef<Pull | null>(null); let from: { id: number; x: number; y: number; on: boolean } | null = null, quiet = false;
  const stop = () => { from = null; pull.value = null; };
  function down(e: PointerEvent) {
    quiet = false; stop(); if (e.pointerType !== 'touch' || !e.isPrimary || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return; // A second finger cancels it
    const t = e.target as Element, id = Number(t.closest<HTMLElement>('.msg')?.dataset.id); if (id && may(id) && !t.closest('input')) from = { id, x: e.clientX, y: e.clientY, on: false };
  }
  function move(e: PointerEvent) {
    if (!from || !e.isPrimary) return; const dx = e.clientX - from.x, dy = e.clientY - from.y, far = Math.abs(dx);
    if (!from.on) { if (Math.abs(dy) > 10 && Math.abs(dy) >= far) from = null; else if (far > 12 && far > Math.abs(dy) * 1.5) { from.on = quiet = true; box.value!.setPointerCapture(e.pointerId); } if (!from?.on) return; }
    const ready = far - 12 >= FAR; if (ready && !pull.value?.ready) navigator.vibrate?.(12);
    pull.value = { id: from.id, x: Math.sign(dx) * Math.min(MAX, Math.max(0, far - 12)), ready };
  }
  function up() { const p = pull.value; stop(); if (p?.ready) done(p.id); }
  const click = (e: Event) => { if (quiet) { quiet = false; e.preventDefault(); e.stopPropagation(); } }; // Letting go after a swipe is not a tap on a photo or button
  const hold = (e: TouchEvent) => { if (from?.on && e.cancelable) e.preventDefault(); }; // Do not let the browser treat it as scrolling too, or it thinks scrolling is still going on and ignores the next tap
  const ON: [string, (e: never) => void, AddEventListenerOptions][] = [['pointerdown', down, {}], ['pointermove', move, {}], ['pointerup', up, {}], ['pointercancel', stop, {}], ['click', click, { capture: true }], ['touchmove', hold, { passive: false }]];
  watch(box, (el, was) => { for (const [k, f, c] of ON) { was?.removeEventListener(k, f as EventListener, c); el?.addEventListener(k, f as EventListener, c); } }, { immediate: true, flush: 'post' }); // After a failed load is retried, the message area is a new element
  return pull;
}
