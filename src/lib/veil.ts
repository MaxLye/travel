import { onBeforeUnmount, onMounted, shallowRef } from 'vue';
// 被检举的讯息预设遮住，要自己按「显示内容」。解锁只记在画面上：离开这个画面、切到别的 app 或分页就全部遮回去
type Id = number | string | undefined; // 还没送出的讯息编号是文字，收据照片没有编号
export function useVeil() {
  const seen = shallowRef(new Set<Id>()), set = (f: (s: Set<Id>) => void) => { const s = new Set(seen.value); f(s); seen.value = s; }, leave = () => { if (document.hidden) seen.value = new Set(); };
  onMounted(() => document.addEventListener('visibilitychange', leave)); onBeforeUnmount(() => document.removeEventListener('visibilitychange', leave));
  return { veiled: (m: { id?: Id; flagged?: boolean | number }) => !!m.flagged && !seen.value.has(m.id), show: (m: { id?: Id }) => set(s => s.add(m.id)), hide: (m: { id?: Id }) => set(s => s.delete(m.id)) };
}
