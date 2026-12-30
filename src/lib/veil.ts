import { onBeforeUnmount, onMounted, shallowRef } from 'vue';
// Reported messages are hidden until "Show content" is tapped. That is only remembered on this page: leaving it, or switching to another app or tab, hides everything again
type Id = number | string | undefined; // Messages not sent yet have text ids, and receipts have none
export function useVeil() {
  const seen = shallowRef(new Set<Id>()), set = (f: (s: Set<Id>) => void) => { const s = new Set(seen.value); f(s); seen.value = s; }, leave = () => { if (document.hidden) seen.value = new Set(); };
  onMounted(() => document.addEventListener('visibilitychange', leave)); onBeforeUnmount(() => document.removeEventListener('visibilitychange', leave));
  return { veiled: (m: { id?: Id; flagged?: boolean | number }) => !!m.flagged && !seen.value.has(m.id), show: (m: { id?: Id }) => set(s => s.add(m.id)), hide: (m: { id?: Id }) => set(s => s.delete(m.id)) };
}
