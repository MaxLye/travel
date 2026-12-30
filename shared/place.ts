// Live location: rules shared by the page and the server
import type { LatLng } from './types.ts';
export const MINUTES = [15, 60, 480]; // How long one share can last
export const USING = 'using', LEASE = 1e5, PULSE = 4e4; // "While using the app": report every PULSE that the page is still open; no news for LEASE counts as closed
// How often to send: after moving STEP metres and at least GAP since the last one; without moving, once every BEAT so others know it is still fresh
export const STEP = 20, GAP = 15e3, BEAT = 12e4, STALE = 3e5; // Fades on the page when it has not been updated for STALE
// Where map tiles come from. When changing provider, update img-src in public/_headers too
export const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', MAX_ZOOM = 19;
// Distance between two points in metres
export function metres(a: LatLng, b: LatLng): number {
  const r = (x: number) => x * Math.PI / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742e3 * Math.asin(Math.min(1, Math.sqrt(h)));
}
// Places marked on the trip map: kind → [name, icon]
export const KINDS: Record<string, [string, string]> = { meet: ['Meet-up', 'flag'], stay: ['Stay', 'bed'], food: ['Food', 'food'], sight: ['Sight', 'camera'], shop: ['Shopping', 'bag'], go: ['Transport', 'bus'], other: ['Other', 'star'] };
export const MAX_SPOTS = 200;
// Finds a position in pasted text: "7.0086, 100.4747", or a full Google Maps or OpenStreetMap address; null if there is none
export function pointOf(text: unknown): LatLng | null {
  let s = String(text).trim(); try { s = decodeURIComponent(s); } catch { /* not a web address */ }
  const N = '(-?\\d{1,3}(?:\\.\\d+)?)', at = [`!3d${N}!4d${N}`, `[?&]mlat=${N}&mlon=${N}`, `[?&](?:q|query|ll|center|destination)=(?:loc:)?${N},\\s*\\+?${N}`, `/(?:search|place|dir/)/?${N},\\s*\\+?${N}`, `@${N},${N}`, `#map=[\\d.]+/${N}/${N}`, `^\\(?${N}\\s*[,\\uff0c\\s]\\s*${N}\\)?$`];
  for (const r of at) { const m = new RegExp(r).exec(s); if (!m) continue; const lat = Number(m[1]), lng = Number(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }; }
  return null;
}
