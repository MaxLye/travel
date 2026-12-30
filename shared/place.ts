// 即时位置：画面和后端共用的规则
import type { LatLng } from './types.ts';
export const MINUTES = [15, 60, 480]; // 一次能分享多久
export const USING = 'using', LEASE = 1e5, PULSE = 4e4; // 「正在使用的时候」：每 PULSE 说一声还开着，超过 LEASE 没消息就当作关掉了
// 多久送一次：走了 STEP 公尺以上、而且离上次满 GAP 才送；没走动就每 BEAT 送一次，别人才知道资料还是新的
export const STEP = 20, GAP = 15e3, BEAT = 12e4, STALE = 3e5; // 超过 STALE 没更新，画面上变淡
// 地图图片的来源。换供应商时，public/_headers 的 img-src 要一起改
export const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', MAX_ZOOM = 19;
// 两点距离（公尺）
export function metres(a: LatLng, b: LatLng): number {
  const r = (x: number) => x * Math.PI / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742e3 * Math.asin(Math.min(1, Math.sqrt(h)));
}
// 团标在地图上的地点：类型 → [名称, 图标]
export const KINDS: Record<string, [string, string]> = { meet: ['集合点', 'flag'], stay: ['住宿', 'bed'], food: ['餐厅', 'food'], sight: ['景点', 'camera'], shop: ['购物', 'bag'], go: ['交通', 'bus'], other: ['其他', 'star'] };
export const MAX_SPOTS = 200;
// 从贴上的文字找出位置：「7.0086, 100.4747」、Google 地图或 OpenStreetMap 的完整网址；找不到是 null
export function pointOf(text: unknown): LatLng | null {
  let s = String(text).trim(); try { s = decodeURIComponent(s); } catch { /* 不是网址 */ }
  const N = '(-?\\d{1,3}(?:\\.\\d+)?)', at = [`!3d${N}!4d${N}`, `[?&]mlat=${N}&mlon=${N}`, `[?&](?:q|query|ll|center|destination)=(?:loc:)?${N},\\s*\\+?${N}`, `/(?:search|place|dir/)/?${N},\\s*\\+?${N}`, `@${N},${N}`, `#map=[\\d.]+/${N}/${N}`, `^\\(?${N}\\s*[,\\uff0c\\s]\\s*${N}\\)?$`];
  for (const r of at) { const m = new RegExp(r).exec(s); if (!m) continue; const lat = Number(m[1]), lng = Number(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }; }
  return null;
}
