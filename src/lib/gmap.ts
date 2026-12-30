// Google 地图的图片（Map Tiles API）。先换一张两星期内有效的通行证，再读图片；用多少张算在金钥主人的额度里
import type * as Leaflet from 'leaflet';
import { lang } from './i18n.ts';
interface Pass { session: string; until: number }
const HOST = 'https://tile.googleapis.com/', REF = 'strict-origin-when-cross-origin', LANG = { 'zh-cn': 'zh-CN', 'zh-tw': 'zh-TW', en: 'en-US' }; // REF：金钥限制网站时，Google 要看得到我们的网址
// 通行证存在这台装置里重复用：图片的网址不变，浏览器才会用 Google 准许保留一天的那份，不再算一张。cut 是只留金钥的尾巴，用来认是不是同一把
const SAVE = 'gmap', cut = (key: string) => key.slice(-6), read = (): Record<string, Pass> => { try { return JSON.parse(localStorage.getItem(SAVE)!) || {}; } catch { return {}; } }, write = (v: Record<string, Pass>) => { try { localStorage.setItem(SAVE, JSON.stringify(v)); } catch { /* 无痕模式：只是下次重新换一张 */ } };
export const dropPass = () => { passes.clear(); try { localStorage.removeItem(SAVE); } catch { /* 同上 */ } }; // 图片读不到时丢掉，下次重新换
const passes = new Map<string, Pass>();
async function ask(url: string, opt?: RequestInit): Promise<any> { const r = await fetch(HOST + url, { referrerPolicy: REF, credentials: 'omit', signal: AbortSignal.timeout(8000), ...opt }); if (!r.ok) throw new Error('google ' + r.status); return r.json(); }
// 深色：用 Google 自己的样式参数换颜色，图片本身不另外加工
const ink = (color: string, ...at: string[]) => at.map(a => { const [featureType, elementType] = a.split(' '); return { ...(featureType !== 'all' && { featureType }), elementType, stylers: [{ color }] }; });
const NIGHT = [...ink('#242f3e', 'all geometry', 'all labels.text.stroke'), ...ink('#a3adbd', 'all labels.text.fill'), ...ink('#e0ad7a', 'administrative.locality labels.text.fill', 'poi labels.text.fill', 'transit.station labels.text.fill'),
  ...ink('#263c3f', 'poi.park geometry'), ...ink('#7fae8b', 'poi.park labels.text.fill'), ...ink('#38414e', 'road geometry'), ...ink('#212a37', 'road geometry.stroke'), ...ink('#b3bccb', 'road labels.text.fill'),
  ...ink('#746855', 'road.highway geometry'), ...ink('#1f2835', 'road.highway geometry.stroke'), ...ink('#f3d19c', 'road.highway labels.text.fill'), ...ink('#2f3948', 'transit geometry'), ...ink('#17263c', 'water geometry', 'water labels.text.stroke'), ...ink('#7f8ca3', 'water labels.text.fill')];
export async function googleMap(key: string, dark: boolean) {
  const k = `key=${encodeURIComponent(key)}`, sharp = devicePixelRatio > 1, id = `${cut(key)} ${lang.value} ${sharp}${dark ? ' dark' : ''}`; let s = passes.get(id) || read()[id];
  if (!(s?.until! > Date.now())) {
    const r = await ask('v1/createSession?' + k, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mapType: 'roadmap', language: LANG[lang.value], region: 'MY', ...(dark && { styles: NIGHT }), ...(sharp && { scale: 'scaleFactor2x', highDpi: true }) }) });
    s = { session: r.session, until: Number(r.expiry) * 1000 - 36e5 }; write({ ...Object.fromEntries(Object.entries(read()).filter(([, v]) => v.until > Date.now())), [id]: s });
  }
  passes.set(id, s); const pass = `session=${encodeURIComponent(s.session)}&${k}`;
  const deg = (v: number) => v.toFixed(5), lng = (v: number) => deg(((v + 180) % 360 + 360) % 360 - 180);
  return { url: `${HOST}v1/2dtiles/{z}/{x}/{y}?${pass}`, options: { referrerPolicy: REF as Leaflet.ReferrerPolicy },
    // 目前画面要标示的资料来源，Google 规定不能写死
    credit: async (b: Leaflet.LatLngBounds, zoom: number): Promise<string> => (await ask(`tile/v1/viewport?${pass}&zoom=${zoom}&north=${deg(Math.min(b.getNorth(), 85))}&south=${deg(Math.max(b.getSouth(), -85))}&east=${lng(b.getEast())}&west=${lng(b.getWest())}`)).copyright || '' };
}
// 每张图片都算额度，所以省着读：停下来才读，滚轮或双指缩放一路经过的层级不读，移出画面的多留几圈
type Tile = HTMLImageElement & { _wait?: ReturnType<typeof setTimeout> };
export const thrifty = (L: typeof Leaflet): new (url: string, options?: Leaflet.TileLayerOptions) => Leaflet.TileLayer => L.TileLayer.extend({
  options: { updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 6 },
  createTile(this: Leaflet.TileLayer & { _calm?: boolean }, coords: Leaflet.Coords, done: Leaflet.DoneCallback) {
    const img: Tile = document.createElement('img'), src = this.getTileUrl(coords); img.alt = ''; img.referrerPolicy = REF;
    img.addEventListener('load', () => done(undefined, img)); img.addEventListener('error', () => done(new Error('tile'), img));
    if (this._calm === undefined) { this._calm = false; this.on('tileunload', e => clearTimeout((e.tile as Tile)._wait)); this.once('load', () => { this._calm = true; }); }
    if (this._calm) img._wait = setTimeout(() => { img.src = src; }, 250); else img.src = src; // 第一次打开不用等
    return img;
  },
});
