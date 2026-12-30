// 可以选的地图。open：点地点时用它打开，不用金钥；坐标是 WGS84，高德、百度由它们自己换算
// 高德的「导航」链接不会换算坐标（在中国会偏几百公尺），所以一律用「标记」链接，进去之后再按导航
const q = encodeURIComponent;
import type { LatLng } from './types.ts';
export type MapId = 'osm' | 'google' | 'amap' | 'baidu';
type Spot = LatLng & { name: string };
export const MAPS: Record<MapId, { name: string; go: string; open: (p: Spot) => string }> = {
  osm: { name: 'OpenStreetMap', go: '用 OpenStreetMap 打开', open: p => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}` },
  google: { name: 'Google 地图', go: '用 Google 地图打开', open: p => `https://www.google.com/maps/search/?api=1&query=${p.lat}%2C${p.lng}` },
  amap: { name: '高德地图', go: '用高德地图打开', open: p => `https://uri.amap.com/marker?position=${p.lng},${p.lat}&name=${q(p.name)}&src=easy-travel&coordinate=wgs84&callnative=1` },
  baidu: { name: '百度地图', go: '用百度地图打开', open: p => `https://api.map.baidu.com/marker?location=${p.lat},${p.lng}&title=${q(p.name)}&content=${q(p.name)}&output=html&coord_type=wgs84&src=webapp.easytravel.map` },
};
export const isMap = (v: unknown): v is MapId => typeof v === 'string' && Object.hasOwn(MAPS, v);
// 直接显示在页面里的：Google 要有金钥；高德、百度的海外地图要另外付费申请，而且条款原则上只给中国大陆使用，所以只用来打开
export const baseOf = (map: MapId, key: string | null | undefined): 'google' | 'osm' => map === 'google' && key ? 'google' : 'osm';
