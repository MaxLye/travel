import { shallowRef, watch, type Ref } from 'vue';
// 手指把一则讯息往左或往右拉一下就回复。只管触控：滑鼠要用来选文字，电脑还是用「⋯」里的回复
const FAR = 52, MAX = 76, EDGE = 24; // 拉多远才算、最多移动多少；画面边缘留给手机自己的「上一页」手势
export interface Pull { id: number; x: number; ready: boolean }
export function usePull(box: Readonly<Ref<HTMLElement | null>>, may: (id: number) => boolean, done: (id: number) => void) {
  const pull = shallowRef<Pull | null>(null); let from: { id: number; x: number; y: number; on: boolean } | null = null, quiet = false;
  const stop = () => { from = null; pull.value = null; };
  function down(e: PointerEvent) {
    quiet = false; stop(); if (e.pointerType !== 'touch' || !e.isPrimary || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return; // 第二只手指放上来就取消
    const t = e.target as Element, id = Number(t.closest<HTMLElement>('.msg')?.dataset.id); if (id && may(id) && !t.closest('input')) from = { id, x: e.clientX, y: e.clientY, on: false };
  }
  function move(e: PointerEvent) {
    if (!from || !e.isPrimary) return; const dx = e.clientX - from.x, dy = e.clientY - from.y, far = Math.abs(dx);
    if (!from.on) { if (Math.abs(dy) > 10 && Math.abs(dy) >= far) from = null; else if (far > 12 && far > Math.abs(dy) * 1.5) { from.on = quiet = true; box.value!.setPointerCapture(e.pointerId); } if (!from?.on) return; }
    const ready = far - 12 >= FAR; if (ready && !pull.value?.ready) navigator.vibrate?.(12);
    pull.value = { id: from.id, x: Math.sign(dx) * Math.min(MAX, Math.max(0, far - 12)), ready };
  }
  function up() { const p = pull.value; stop(); if (p?.ready) done(p.id); }
  const click = (e: Event) => { if (quiet) { quiet = false; e.preventDefault(); e.stopPropagation(); } }; // 拉完放开不算按到图片或按钮
  const hold = (e: TouchEvent) => { if (from?.on && e.cancelable) e.preventDefault(); }; // 不让浏览器也当成滑动，不然放开后会以为还在滑，马上再按一下会没反应
  const ON: [string, (e: never) => void, AddEventListenerOptions][] = [['pointerdown', down, {}], ['pointermove', move, {}], ['pointerup', up, {}], ['pointercancel', stop, {}], ['click', click, { capture: true }], ['touchmove', hold, { passive: false }]];
  watch(box, (el, was) => { for (const [k, f, c] of ON) { was?.removeEventListener(k, f as EventListener, c); el?.addEventListener(k, f as EventListener, c); } }, { immediate: true, flush: 'post' }); // 载入失败再试一次时，讯息区会是新的
  return pull;
}
