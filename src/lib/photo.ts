import { tr } from './i18n.ts';
export const MAX_PHOTOS = 10;
// 上传前先缩小再重新编码：省流量，也会去掉照片里的拍摄地点；原图不会离开这台装置
async function draw(file: File, max: number, bg?: string) {
  const img = new Image(), src = URL.createObjectURL(file);
  try {
    img.src = src;
    try { await img.decode(); } catch { throw new Error(tr('「{name}」无法读取，请改用 JPG 或 PNG', { name: file.name })); }
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext('2d')!; if (bg) { x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); } x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(src); }
}
const blobOf = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>(r => c.toBlob(r, type, q)), failed = () => new Error(tr('照片处理失败，请再试一次'));
async function encodeWebp(c: HTMLCanvasElement) {
  const { default: encode } = await import('@jsquash/webp/encode.js');
  return new Blob([await encode(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), { quality: 85 })], { type: 'image/webp' });
}
// 自己不会产生 WebP 的浏览器，先把转换程序载好存在 src/sw.ts，之后没网络也能传图片
export async function readyWebp() {
  const c = document.createElement('canvas'), sw = navigator.serviceWorker; c.width = c.height = 1; c.getContext('2d');
  if ((await blobOf(c, 'image/webp', .85))?.type === 'image/webp' || !sw) return;
  await sw.ready; if (!sw.controller) await new Promise(r => { sw.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 5000); });
  await encodeWebp(c);
}
// 一律存成 WebP。Safari 不会自己产生（会偷偷给 PNG），用到时才载入转换程序
async function webpOf(c: HTMLCanvasElement) {
  const b = await blobOf(c, 'image/webp', .85); if (b?.type === 'image/webp') return b;
  try { return await encodeWebp(c); } catch (e) { console.error(e); throw failed(); }
}
// 收据照片：要看得清小字，留大一点；透明的地方补白底
export const shrink = async (file: File) => webpOf(await draw(file, 2000, '#fff'));
// 聊天图片
export async function toWebp(file: File) { const c = await draw(file, 1600); return { blob: await webpOf(c), w: c.width, h: c.height }; }
// 头像：先读进来给人裁，再存成 512 见方，点开看大图才清楚；选的范围很小就存 256
export const openPhoto = (file: File) => draw(file, 1600, '#fff');
export function squareWebp(src: HTMLCanvasElement, x: number, y: number, s: number) { const c = document.createElement('canvas'), g = c.getContext('2d')!, n = c.width = c.height = s > 256 ? 512 : 256; g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, s, s, 0, 0, n, n); return webpOf(c); }
export const photoUrl = (gid: number, eid: number, id?: number) => `/groups/${gid}/expenses/${eid}/photos${id ? '/' + id : ''}`;
