// Save photos to this device
import { isIOS } from './device.ts';
import { download } from './format.ts';
import { tr } from './i18n.ts';
import { zip } from './zip.ts';
export interface Img { url: string; name: string }
const clean = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
// name has no extension (old receipts are JPEG, all other photos WebP, the guide is a PDF)
export async function fetchImage({ url, name }: Img) {
  const r = await fetch(url).catch(() => null); if (!r?.ok) throw new Error(url.endsWith('.pdf') ? tr('Download failed. Please try again later.') : tr('Couldn’t download the photo. Please try again later.'));
  const b = await r.blob(), type = b.type.split(';')[0]; return new File([b], `${clean(name)}.${{ 'image/jpeg': 'jpg', 'application/pdf': 'pdf' }[type!] || 'webp'}`, { type });
}
// A plain download on iPhone only goes to Files; the share sheet is needed to get it into Photos
export const canShare = (files: File[]) => isIOS && !!navigator.canShare?.({ files });
export const put = (f: File) => download(f.name, f, f.type);
const phone = () => matchMedia('(pointer: coarse)').matches;
// Several at once: phones save them one by one (so they go into the photo library), computers get a zip
export async function putAll(files: File[], name: string, times: number[]) {
  if (files.length === 1) return put(files[0]);
  if (!phone()) return download(`${clean(name)}.zip`, await zip(files.map((f, i) => ({ name: f.name, blob: f, at: times[i] }))), 'application/zip');
  for (const f of files) { put(f); await new Promise(r => setTimeout(r, 350)); } // Too fast and the browser skips some
}
// Fetch four at a time and skip those that fail; returns [{ item, file }]
export async function fetchAll<T extends Img>(items: T[], step: (n: number) => void) {
  const out: { item: T; file: File }[] = [], left = items.map((item, i): [T, number] => [item, i]); let n = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { for (let x: [T, number] | undefined; (x = left.shift());) { try { out[x[1]] = { item: x[0], file: await fetchImage(x[0]) }; } catch { /* stays selected, so it can be tried again */ } step(++n); } }));
  return out.filter(Boolean);
}
