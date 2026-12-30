import { tr } from './i18n.ts';
export const MAX_PHOTOS = 10;
// Shrink and encode again before uploading: saves data and removes the location from photos. The original never leaves this device
async function draw(file: File, max: number, bg?: string) {
  const img = new Image(), src = URL.createObjectURL(file);
  try {
    img.src = src;
    try { await img.decode(); } catch { throw new Error(tr('Can’t read “{name}”. Please use JPG or PNG.', { name: file.name })); }
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext('2d')!; if (bg) { x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); } x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(src); }
}
const blobOf = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>(r => c.toBlob(r, type, q)), failed = () => new Error(tr('Couldn’t process the photo. Please try again.'));
async function encodeWebp(c: HTMLCanvasElement) {
  const { default: encode } = await import('@jsquash/webp/encode.js');
  return new Blob([await encode(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), { quality: 85 })], { type: 'image/webp' });
}
// For browsers that cannot make WebP themselves, load the converter in advance (stored by src/sw.ts) so photos can be added offline later
export async function readyWebp() {
  const c = document.createElement('canvas'), sw = navigator.serviceWorker; c.width = c.height = 1; c.getContext('2d');
  if ((await blobOf(c, 'image/webp', .85))?.type === 'image/webp' || !sw) return;
  await sw.ready; if (!sw.controller) await new Promise(r => { sw.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 5000); });
  await encodeWebp(c);
}
// Always store WebP. Safari cannot make it (it quietly returns PNG), so load the converter only when needed
async function webpOf(c: HTMLCanvasElement) {
  const b = await blobOf(c, 'image/webp', .85); if (b?.type === 'image/webp') return b;
  try { return await encodeWebp(c); } catch (e) { console.error(e); throw failed(); }
}
// Receipts: keep them larger so small print is readable, with white behind transparent parts
export const shrink = async (file: File) => webpOf(await draw(file, 2000, '#fff'));
// Chat photos
export async function toWebp(file: File) { const c = await draw(file, 1600); return { blob: await webpOf(c), w: c.width, h: c.height }; }
// Avatars: load it for cropping, then save at 512 square so the large view is sharp, or 256 if the selected area is small
export const openPhoto = (file: File) => draw(file, 1600, '#fff');
export function squareWebp(src: HTMLCanvasElement, x: number, y: number, s: number) { const c = document.createElement('canvas'), g = c.getContext('2d')!, n = c.width = c.height = s > 256 ? 512 : 256; g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, s, s, 0, 0, n, n); return webpOf(c); }
export const photoUrl = (gid: number, eid: number, id?: number) => `/groups/${gid}/expenses/${eid}/photos${id ? '/' + id : ''}`;
