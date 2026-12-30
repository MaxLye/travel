// 把图片存到这台装置
import { isIOS } from './device.ts';
import { download } from './format.ts';
import { tr } from './i18n.ts';
import { zip } from './zip.ts';
export interface Img { url: string; name: string }
const clean = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
// name 不含副档名（以前的收据是 JPEG，其他图片都是 WebP；使用指南是 PDF）
export async function fetchImage({ url, name }: Img) {
  const r = await fetch(url).catch(() => null); if (!r?.ok) throw new Error(url.endsWith('.pdf') ? tr('下载失败，请稍后再试') : tr('图片下载失败，请稍后再试'));
  const b = await r.blob(), type = b.type.split(';')[0]; return new File([b], `${clean(name)}.${{ 'image/jpeg': 'jpg', 'application/pdf': 'pdf' }[type!] || 'webp'}`, { type });
}
// iPhone 直接下载只会存进「档案」，要用分享选单才能存进相册
export const canShare = (files: File[]) => isIOS && !!navigator.canShare?.({ files });
export const put = (f: File) => download(f.name, f, f.type);
const phone = () => matchMedia('(pointer: coarse)').matches;
// 一次很多张：手机一张一张存（才会进相册），电脑包成一个 zip
export async function putAll(files: File[], name: string, times: number[]) {
  if (files.length === 1) return put(files[0]);
  if (!phone()) return download(`${clean(name)}.zip`, await zip(files.map((f, i) => ({ name: f.name, blob: f, at: times[i] }))), 'application/zip');
  for (const f of files) { put(f); await new Promise(r => setTimeout(r, 350)); } // 太快的话浏览器会漏掉
}
// 同时抓四张；抓不到的跳过，回传 [{ item, file }]
export async function fetchAll<T extends Img>(items: T[], step: (n: number) => void) {
  const out: { item: T; file: File }[] = [], left = items.map((item, i): [T, number] => [item, i]); let n = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { for (let x: [T, number] | undefined; (x = left.shift());) { try { out[x[1]] = { item: x[0], file: await fetchImage(x[0]) }; } catch { /* 留在选取里，可以再试 */ } step(++n); } }));
  return out.filter(Boolean);
}
