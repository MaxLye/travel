import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import { useUi } from '../stores/ui.ts';
import { tr } from './i18n.ts';
// 照片的共用入口：选档、拖进画面、剪贴簿贴上，都排队交给 action(files)。el 是所在的元件，ready() 回传现在收不收
export const DESKTOP = matchMedia('(hover:hover) and (pointer:fine)').matches, PASTE_KEY = /Mac/.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V';
const isPhoto = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp|hei[cf])$/i.test(f.name), hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
export function useDrop(el: Readonly<Ref<HTMLElement | null>>, action: (files: File[]) => unknown, ready: () => unknown = () => true) {
  const busy = ref(false), over = ref(false), ui = useUi();
  let queue = Promise.resolve(), box: Element | null | undefined = null;
  // 前一批还在处理时又加了，就排在后面
  const take = (files: File[]) => { queue = queue.then(async () => { if (!el.value) return; busy.value = true; await ui.run(action, files); busy.value = false; }); };
  function pick(e: Event) { const t = e.target as HTMLInputElement, f = [...t.files!]; t.value = ''; if (f.length) take(f); }
  // 有视窗开着时，只有最上层视窗里的收
  const mine = () => !!el.value && ready() && ([...document.querySelectorAll('dialog[open]')].at(-1) ?? null) === el.value.closest('dialog');
  function add(list: Iterable<File>) {
    const f = [...list].filter(isPhoto); if (!f.length) return ui.toast(tr('这里只能加照片'));
    el.value!.dispatchEvent(new Event('input', { bubbles: true })); // 让视窗知道内容改过，误按外面时会先问
    take(f);
  }
  function mark(v: boolean) { over.value = v; box?.removeAttribute('data-drop'); box = v ? el.value?.closest('dialog') : null; box?.setAttribute('data-drop', ''); }
  const drag = (e: DragEvent) => { if (!hasFiles(e) || !mine()) return; e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; if (!over.value) mark(true); };
  const ON = {
    dragenter: drag, dragover: drag, dragleave: (e: DragEvent) => { if (over.value && !e.relatedTarget) mark(false); },
    drop: (e: DragEvent) => { if (over.value) mark(false); if (!hasFiles(e) || !mine()) return; e.preventDefault(); add(e.dataTransfer!.files); },
    paste: (e: ClipboardEvent) => {
      const d = e.clipboardData, f = [...(d?.files || [])].filter(isPhoto); if (!f.length || !mine()) return;
      if (d!.types.includes('text/plain') && (e.target as Element).closest?.('input,textarea')) return; // 从表格或文件复制来的文字会附带图片，这时要贴的是文字
      e.preventDefault(); add(f);
    },
  };
  onMounted(() => { for (const [k, f] of Object.entries(ON)) document.addEventListener(k, f as EventListener); });
  onBeforeUnmount(() => { if (over.value) mark(false); for (const [k, f] of Object.entries(ON)) document.removeEventListener(k, f as EventListener); });
  return { busy, over, pick };
}
