import { defineStore } from 'pinia';
import { markRaw, ref, shallowRef, type Component, type VNodeProps } from 'vue';
import ConfirmDialog from '../dialogs/ConfirmDialog.vue';
import { tr } from '../lib/i18n.ts';

// The props of a dialog are checked against its own declaration, so missing or wrong ones are errors
type Props<C> = C extends new (...a: any[]) => { $props: infer P } ? Omit<P, keyof VNodeProps | 'class' | 'style' | 'onClose'> : object;
export const useUi = defineStore('ui', () => {
  const message = ref(''), dialogs = shallowRef<{ id: number; comp: Component; props: object }[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined, seq = 0;
  function toast(m: string) { message.value = ''; clearTimeout(timer); queueMicrotask(() => { message.value = m; }); timer = setTimeout(() => { message.value = ''; }, 3500); }
  // Dialogs stack on top of each other; a component emits close to close itself
  function open<C extends Component>(comp: C, ...[props]: {} extends Props<C> ? [props?: Props<C>] : [props: Props<C>]) { dialogs.value = [...dialogs.value, { id: ++seq, comp: markRaw(comp), props: props ?? {} }]; }
  function close(id: number) { dialogs.value = dialogs.value.filter(d => d.id !== id); }
  function closeAll() { dialogs.value = []; }
  const confirm = (title: string, text: string, yes: string, action: () => unknown) => open(ConfirmDialog, { title, text, yes, action });
  // Runs an action and shows the reason if it fails
  async function run<A extends unknown[]>(fn: (...a: A) => unknown, ...a: A) { try { await fn(...a); return true; } catch (e) { toast((e as Error).message); return false; } }
  async function copy(t: string) { try { await navigator.clipboard.writeText(t); toast(tr('Copied')); } catch { prompt(tr('Press and hold to copy'), t); } }
  return { message, dialogs, toast, open, close, closeAll, confirm, run, copy };
});
