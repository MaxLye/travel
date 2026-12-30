import { onBeforeUnmount } from 'vue';
import type { Item } from './item.ts';
// Photos and recordings not synced yet: turns what is in the queue into addresses that can be shown, and cleans up when leaving the page
export function useBlobs() {
  const urls = new Map<number, string>(); onBeforeUnmount(() => urls.forEach(u => URL.revokeObjectURL(u)));
  return (i: Item) => { if (!urls.has(i.id)) urls.set(i.id, URL.createObjectURL(new Blob([i.file!], { type: i.mime }))); return urls.get(i.id)!; };
}
