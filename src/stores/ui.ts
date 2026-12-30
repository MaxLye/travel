import { defineStore } from 'pinia';
import { markRaw, ref, shallowRef, type Component, type VNodeProps } from 'vue';
import ConfirmDialog from '../dialogs/ConfirmDialog.vue';
import { tr } from '../lib/i18n.ts';

// 视窗的 props 照它自己的宣告检查，漏给或给错会报错
type Props<C> = C extends new (...a: any[]) => { $props: infer P } ? Omit<P, keyof VNodeProps | 'class' | 'style' | 'onClose'> : object;
export const useUi = defineStore('ui', () => {
  const message = ref(''), dialogs = shallowRef<{ id: number; comp: Component; props: object }[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined, seq = 0;
  function toast(m: string) { message.value = ''; clearTimeout(timer); queueMicrotask(() => { message.value = m; }); timer = setTimeout(() => { message.value = ''; }, 3500); }
  // 视窗一层一层叠上去；元件发出 close 就关掉自己
  function open<C extends Component>(comp: C, ...[props]: {} extends Props<C> ? [props?: Props<C>] : [props: Props<C>]) { dialogs.value = [...dialogs.value, { id: ++seq, comp: markRaw(comp), props: props ?? {} }]; }
  function close(id: number) { dialogs.value = dialogs.value.filter(d => d.id !== id); }
  function closeAll() { dialogs.value = []; }
  const confirm = (title: string, text: string, yes: string, action: () => unknown) => open(ConfirmDialog, { title, text, yes, action });
  // 执行动作，失败时显示原因
  async function run<A extends unknown[]>(fn: (...a: A) => unknown, ...a: A) { try { await fn(...a); return true; } catch (e) { toast((e as Error).message); return false; } }
  async function copy(t: string) { try { await navigator.clipboard.writeText(t); toast(tr('已复制')); } catch { prompt(tr('请长按复制'), t); } }
  return { message, dialogs, toast, open, close, closeAll, confirm, run, copy };
});
