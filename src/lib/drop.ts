import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import { useUi } from '../stores/ui.ts';
import { tr } from './i18n.ts';
// One way in for photos: choosing files, dropping them on the page and pasting are all queued for action(files). el is the element it is in, ready() says whether it accepts files now
export const DESKTOP = matchMedia('(hover:hover) and (pointer:fine)').matches, PASTE_KEY = /Mac/.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V';
const isPhoto = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp|hei[cf])$/i.test(f.name), hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
export function useDrop(el: Readonly<Ref<HTMLElement | null>>, action: (files: File[]) => unknown, ready: () => unknown = () => true) {
  const busy = ref(false), over = ref(false), ui = useUi();
  let queue = Promise.resolve(), box: Element | null | undefined = null;
  // If more are added while a batch is being handled, they wait their turn
  const take = (files: File[]) => { queue = queue.then(async () => { if (!el.value) return; busy.value = true; await ui.run(action, files); busy.value = false; }); };
  function pick(e: Event) { const t = e.target as HTMLInputElement, f = [...t.files!]; t.value = ''; if (f.length) take(f); }
  // With dialogs open, only the top one accepts files
  const mine = () => !!el.value && ready() && ([...document.querySelectorAll('dialog[open]')].at(-1) ?? null) === el.value.closest('dialog');
  function add(list: Iterable<File>) {
    const f = [...list].filter(isPhoto); if (!f.length) return ui.toast(tr('Only photos can be added here.'));
    el.value!.dispatchEvent(new Event('input', { bubbles: true })); // Tell the dialog that something changed, so a click outside asks first
    take(f);
  }
  function mark(v: boolean) { over.value = v; box?.removeAttribute('data-drop'); box = v ? el.value?.closest('dialog') : null; box?.setAttribute('data-drop', ''); }
  const drag = (e: DragEvent) => { if (!hasFiles(e) || !mine()) return; e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; if (!over.value) mark(true); };
  const ON = {
    dragenter: drag, dragover: drag, dragleave: (e: DragEvent) => { if (over.value && !e.relatedTarget) mark(false); },
    drop: (e: DragEvent) => { if (over.value) mark(false); if (!hasFiles(e) || !mine()) return; e.preventDefault(); add(e.dataTransfer!.files); },
    paste: (e: ClipboardEvent) => {
      const d = e.clipboardData, f = [...(d?.files || [])].filter(isPhoto); if (!f.length || !mine()) return;
      if (d!.types.includes('text/plain') && (e.target as Element).closest?.('input,textarea')) return; // Text copied from a spreadsheet or document comes with a picture of itself; the text is what should be pasted
      e.preventDefault(); add(f);
    },
  };
  onMounted(() => { for (const [k, f] of Object.entries(ON)) document.addEventListener(k, f as EventListener); });
  onBeforeUnmount(() => { if (over.value) mark(false); for (const [k, f] of Object.entries(ON)) document.removeEventListener(k, f as EventListener); });
  return { busy, over, pick };
}
