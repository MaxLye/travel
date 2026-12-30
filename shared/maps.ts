// The maps to choose from. open: opens a place, no key needed. Coordinates are WGS84; Amap and Baidu convert them themselves
// Amap's directions links do not convert coordinates (in China they are off by hundreds of metres), so always link to a marker and let people start directions from there
const q = encodeURIComponent;
import type { LatLng } from './types.ts';
export type MapId = 'osm' | 'google' | 'amap' | 'baidu';
type Spot = LatLng & { name: string };
export const MAPS: Record<MapId, { name: string; go: string; open: (p: Spot) => string }> = {
  osm: { name: 'OpenStreetMap', go: 'Open in OpenStreetMap', open: p => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}` },
  google: { name: 'Google Maps', go: 'Open in Google Maps', open: p => `https://www.google.com/maps/search/?api=1&query=${p.lat}%2C${p.lng}` },
  amap: { name: 'Amap', go: 'Open in Amap', open: p => `https://uri.amap.com/marker?position=${p.lng},${p.lat}&name=${q(p.name)}&src=easy-travel&coordinate=wgs84&callnative=1` },
  baidu: { name: 'Baidu Maps', go: 'Open in Baidu Maps', open: p => `https://api.map.baidu.com/marker?location=${p.lat},${p.lng}&title=${q(p.name)}&content=${q(p.name)}&output=html&coord_type=wgs84&src=webapp.easytravel.map` },
};
export const isMap = (v: unknown): v is MapId => typeof v === 'string' && Object.hasOwn(MAPS, v);
// Shown inside the page: Google needs a key. Amap and Baidu charge extra for maps outside China and their terms are meant for mainland China, so they are only used for opening places
export const baseOf = (map: MapId, key: string | null | undefined): 'google' | 'osm' => map === 'google' && key ? 'google' : 'osm';
