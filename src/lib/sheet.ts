import { computed, nextTick, onBeforeUnmount, ref, type Ref } from 'vue';
// On a phone a dialog is a sheet at the bottom of the screen: pulling it down closes it. Touch only, and not on wider screens, where the dialog is in the middle
const PHONE = matchMedia('(max-width:639.98px)'), START = 6, FAR = 140, FLICK = .5, LEAST = 24, TIME = 180; // Pixels before it counts as pulling; how far closes it; how fast (px/ms) closes it sooner, after at least so many pixels; how long the sheet takes to slide (as in style.css)
// may(): whether it can be closed now. asks(): done() will ask first, so the sheet goes back up instead of away
export function useSheet(el: Readonly<Ref<HTMLElement | null>>, may: () => boolean, asks: () => boolean, done: () => void) {
  const y = ref(0), held = ref(false); let from: { x: number; y: number } | null = null, trail: { y: number; t: number }[] = [], gone: ReturnType<typeof setTimeout> | undefined;
  const back = () => { from = null; held.value = false; y.value = 0; };
  // Not when something above the finger can still scroll back up, or wants the finger itself (a map, cropping a photo, moving the cursor in a text). The title bar always works
  function free(t: Element) {
    if (t.closest('dialog') !== el.value) return false;
    for (let n: Element | null = t; n && n !== el.value; n = n.parentElement) if (n.scrollTop > 0 || getComputedStyle(n).touchAction === 'none' || n.matches(':is(input,textarea):focus')) return false;
    return el.value!.scrollTop <= 0 || !!t.closest('.head');
  }
  function down(e: TouchEvent) {
    if (gone) return; back(); const a = e.touches[0]!; if (e.touches.length > 1 || !PHONE.matches || !may()) return; // A second finger cancels it
    if (a.clientY >= el.value!.getBoundingClientRect().top && free(e.target as Element)) from = { x: a.clientX, y: a.clientY };
  }
  function move(e: TouchEvent) {
    if (!from) return; const a = e.touches[0]!, dx = a.clientX - from.x, dy = a.clientY - from.y;
    if (!held.value) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < START) return; if (dy <= Math.abs(dx) || !e.cancelable) { from = null; return; } // Scrolling, or a swipe to the side
      held.value = true; from.y = a.clientY; trail = [];
      e.target!.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })); // As when the browser starts scrolling: what is under the finger (changing photos) lets go
    }
    e.preventDefault(); y.value = Math.max(0, a.clientY - from.y);
    trail = [...trail.slice(-9), { y: a.clientY, t: e.timeStamp }];
  }
  function up(e: TouchEvent) {
    if (!held.value) { from = null; return; }
    const h = el.value!.offsetHeight, b = trail.at(-1)!, a = trail.findLast(p => b.t - p.t >= 30) ?? trail[0]!, v = e.timeStamp - b.t < 100 && b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0; // Speed just before letting go. Stopped first: no longer a flick
    if (!(v > FLICK && y.value > LEAST) && !(v > -.1 && y.value > Math.min(FAR, h * .4))) return back(); // Moving back up at the end means no
    if (asks()) { back(); return done(); }
    from = null; held.value = false; y.value = h; gone = setTimeout(() => { gone = undefined; done(); void nextTick(back); }, TIME); // If it is still there after that, show it again
  }
  onBeforeUnmount(() => clearTimeout(gone));
  const look = computed(() => ({ class: { held: held.value }, style: y.value ? { transform: `translateY(${y.value}px)`, '--dim': Math.max(0, 1 - y.value / el.value!.offsetHeight) } : undefined }));
  return { look, on: { touchstart: down, touchmove: move, touchend: up, touchcancel: back } };
}
