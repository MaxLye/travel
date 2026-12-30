import { onBeforeUnmount } from 'vue';
import type { Item } from './item.ts';
// 还没同步的照片与录音：把待送清单里的内容变成可以显示的网址，离开画面时收掉
export function useBlobs() {
  const urls = new Map<number, string>(); onBeforeUnmount(() => urls.forEach(u => URL.revokeObjectURL(u)));
  return (i: Item) => { if (!urls.has(i.id)) urls.set(i.id, URL.createObjectURL(new Blob([i.file!], { type: i.mime }))); return urls.get(i.id)!; };
}
