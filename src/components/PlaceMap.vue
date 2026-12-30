<script setup lang="ts">
// Map. people: { id, name, lat, lng, acc, stale, me }; spots: places marked in the trip; base: whose tiles to use; dark: dark map; aim: choosing a position, with a crosshair in the middle. Leaflet is only loaded when needed
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { KINDS, MAX_ZOOM, TILES } from '../../shared/place.ts';
import googleLogo from '../assets/google-maps.svg';
import { faceUrl, hue, initials } from '../lib/avatar.ts';
import { dropPass, googleMap, thrifty } from '../lib/gmap.ts';
import { tr } from '../lib/i18n.ts';
import { ICONS } from './Icon.vue';
import type * as Leaflet from 'leaflet';
import type { Home } from '../lib/home.ts';
import type { LatLng, Spot } from '../../shared/types.ts';
interface Man extends LatLng { id: number; name: string; acc: number; face?: string | null; stale?: boolean; me?: boolean }
interface Mark { ring: Leaflet.Circle; pin: Leaflet.Marker; sig: string }
const p = defineProps<{ people: Man[]; spots: Spot[]; home: Home; base: string; gkey?: string | null; dark?: boolean; aim?: boolean }>(), emit = defineEmits<{ spot: [id: number] }>(), follow = defineModel<number | string | null>('follow', { default: 'all' }), el = useTemplateRef('el'), state = ref('load'), blank = ref(false); // follow: all shows everything, someone's id follows them, s plus a place's id shows that place, null leaves it to the user
const shown = ref(''), fell = ref(false), wide = ref(false); let L: typeof Leaflet, map: Leaflet.Map | null | undefined, size: ResizeObserver | undefined, gone = false; const marks = new Map<number, Mark>(), flags = new Map<number, { pin: Leaflet.Marker; sig?: string }>(), PAD: Leaflet.FitBoundsOptions = { paddingTopLeft: [48, 84], paddingBottomRight: [48, 48], maxZoom: 16 }, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

async function load() {
  state.value = 'load';
  try { [L] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]); } catch { state.value = 'fail'; return; }
  if (gone) return; state.value = 'ok';
  map = L.map(el.value!, { zoomControl: false, maxZoom: MAX_ZOOM, zoomAnimation: !calm, fadeAnimation: !calm, markerZoomAnimation: !calm }); map.attributionControl.setPrefix(false);
  L.control.zoom({ zoomInTitle: tr('Zoom in'), zoomOutTitle: tr('Zoom out') }).addTo(map);
  map.on('dragstart', free); el.value!.addEventListener('wheel', free, { passive: true }); el.value!.addEventListener('click', e => { if ((e.target as Element).closest('.leaflet-control-zoom')) free(); }); el.value!.addEventListener('touchstart', e => { if (e.touches.length > 1) free(); }, { passive: true });
  map.on('zoomend', () => { spread(); far(); }); map.on('moveend', cite); size = new ResizeObserver(() => map!.invalidateSize({ pan: false })); size.observe(el.value!);
  if (all().length) look(true); else map.setView(p.home.slice(0, 2) as Leaflet.LatLngTuple, p.home[2]);
  paint(); draw(); plant(); far();
}
// ---------- Map tiles ----------
let tiles: Leaflet.TileLayer | undefined, credit = '', google: Awaited<ReturnType<typeof googleMap>> | null = null, turn = 0, wait: ReturnType<typeof setTimeout> | undefined;
const note = (t: string) => { if (!map) return; if (credit) map.attributionControl.removeAttribution(credit); credit = t; if (t) map.attributionControl.addAttribution(t); };
function lay(url: string, opt: Leaflet.TileLayerOptions, kind: string) {
  let bad = 0; tiles?.remove(); tiles = (kind === 'google' ? new (thrifty(L))(url, { maxZoom: MAX_ZOOM, ...opt }) : L.tileLayer(url, { maxZoom: MAX_ZOOM, ...opt })).on('tileload', () => { bad = 0; blank.value = false; });
  // When Google's quota is used up or the key does not work, several tiles fail in a row; go back to OpenStreetMap
  tiles.on('tileerror', () => { if (kind === 'google' && ++bad >= 4) { fell.value = true; if (navigator.onLine) dropPass(); paint(); } else blank.value = kind === 'osm'; }).addTo(map!); shown.value = kind;
}
async function paint() {
  const n = ++turn; google = null; note('');
  if (p.base === 'google' && !fell.value) {
    try { const g = await googleMap(p.gkey!, p.dark); if (n !== turn || !map) return; google = g; lay(g.url, g.options, 'google'); return cite(); } catch { if (n !== turn || !map) return; fell.value = true; }
  }
  // Only tell the map service our address, not which page
  lay(TILES, { referrerPolicy: 'strict-origin-when-cross-origin', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Fix the map</a>' }, 'osm');
}
function cite() {
  clearTimeout(wait); const g = google; if (!g) return;
  wait = setTimeout(async () => { const t = map && google === g && await g.credit(map.getBounds(), map.getZoom()).catch(() => ''); if (t && google === g) note(t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)); }, 400);
}
watch(() => p.base, () => { fell.value = false; if (map) paint(); });
watch(() => p.dark, () => { if (map && shown.value !== 'osm') paint(); }); // Google has separate tiles for light and dark; OpenStreetMap only changes colour and needs no reload

// ---------- Where to look ----------
const all = () => [...p.people, ...p.spots], free = () => { follow.value = null; };
function look(first?: boolean | null) {
  const l = all(), one = p.people.find(x => x.id === follow.value) || p.spots.find(x => 's' + x.id === follow.value); if (!l.length) return;
  const go = { ...PAD, animate: !first && !calm };
  if (one) { if (first || map!.getZoom() < 14) map!.setView([one.lat, one.lng], 16, go); else map!.panTo([one.lat, one.lng], go); return; }
  if (follow.value !== 'all' && first !== true) return;
  const b = L.latLngBounds(l.map((x): Leaflet.LatLngTuple => [x.lat, x.lng]));
  const s = map!.getSize(), inside = (x: LatLng) => { const k = map!.latLngToContainerPoint([x.lat, x.lng]); return k.x > 28 && k.x < s.x - 28 && k.y > 60 && k.y < s.y - 36; };
  if (first !== false || !l.every(inside)) map!.fitBounds(b, go); // Do not move while everything is still in view
}
function icon(x: Man) {
  const box = document.createElement('div'); box.className = 'pinned' + (x.stale ? ' stale' : '') + (x.me ? ' me' : '') + (x.id === follow.value ? ' on' : '');
  const a = Object.assign(document.createElement('span'), { className: 'av', textContent: initials(x.name) }), n = Object.assign(document.createElement('b'), { textContent: x.name }); a.style.background = hue(x.id); if (x.face) { const f = Object.assign(document.createElement('img'), { src: faceUrl(x.id, x.face), alt: '', draggable: false }); f.onerror = () => { a.textContent = initials(x.name); }; a.replaceChildren(f); } box.append(a, n); // Names go in through textContent, so they are never treated as HTML
  return L.divIcon({ className: 'spot', html: box, iconSize: [0, 0] });
}
function draw() {
  if (!map) return; const ids = new Set(p.people.map(x => x.id));
  for (const [id, m] of marks) if (!ids.has(id)) { m.pin.remove(); m.ring.remove(); marks.delete(id); }
  for (const x of p.people) {
    const at: Leaflet.LatLngTuple = [x.lat, x.lng], sig = JSON.stringify([x.name, x.face, x.stale, x.me, x.id === follow.value]); let m = marks.get(x.id);
    if (!m) {
      m = { ring: L.circle(at, { radius: x.acc, interactive: false, color: hue(x.id), weight: 1, opacity: .5, fillOpacity: .1 }).addTo(map), pin: L.marker(at, { icon: icon(x), title: x.name, riseOnHover: true }).addTo(map), sig };
      m.pin.on('click', () => { follow.value = x.id; }); marks.set(x.id, m);
    }
    if (m.sig !== sig) { m.pin.setIcon(icon(x)); m.sig = sig; }
    m.pin.setLatLng(at); m.ring.setLatLng(at).setRadius(x.acc); m.pin.setZIndexOffset(x.id === follow.value ? 1000 : 0);
  }
  spread();
}
// Marked places: square icons, to tell them apart from the round avatars
function plant() {
  if (!map) return; const ids = new Set(p.spots.map(s => s.id));
  for (const [id, m] of flags) if (!ids.has(id)) { m.pin.remove(); flags.delete(id); }
  for (const s of p.spots) {
    const on = 's' + s.id === follow.value, sig = JSON.stringify([s.name, s.kind, on]); let m = flags.get(s.id);
    if (!m) { m = { pin: L.marker([s.lat, s.lng], { title: s.name, icon: L.divIcon({ className: 'spot', iconSize: [0, 0] }) }).addTo(map) }; m.pin.on('click', () => { if (!p.aim) emit('spot', s.id); }); flags.set(s.id, m); }
    if (m.sig !== sig) {
      const box = document.createElement('div'), a = document.createElement('span'), n = Object.assign(document.createElement('b'), { textContent: s.name }), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      box.className = 'pinned flag' + (on ? ' on' : ''); a.className = 'av'; svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'i'); line.setAttribute('d', ICONS[(KINDS[s.kind] || KINDS.other)[1]]); svg.append(line); a.append(svg); box.append(a, n);
      m.pin.setIcon(L.divIcon({ className: 'spot', html: box, iconSize: [0, 0] })); m.sig = sig;
    }
    m.pin.setLatLng([s.lat, s.lng]); m.pin.setZIndexOffset(on ? 900 : -1000); // Avatars go on top
  }
}
const far = () => { if (map) wide.value = map.getZoom() < 13; }; // Zoomed out, the names would run into each other, so only show the icons
// Avatars of people standing together would overlap: spread them around the same point, five per row, stacking upwards
function spread() {
  if (!map) return; // The animation finished after leaving the page
  const sets: { at: Leaflet.Point; list: Mark[] }[] = [];
  for (const [, m] of [...marks].sort((a, b) => a[0] - b[0])) { const at = map.latLngToLayerPoint(m.pin.getLatLng()), s = sets.find(k => k.at.distanceTo(at) < 40); if (s) s.list.push(m); else sets.push({ at, list: [m] }); }
  for (const { list, at } of sets) list.forEach((m, i) => {
    const row = Math.floor(i / 5), n = Math.min(5, list.length - row * 5), own = map!.latLngToLayerPoint(m.pin.getLatLng()), box = m.pin.getElement()?.firstChild as HTMLElement | null | undefined; if (!box) return;
    box.classList.toggle('crowd', list.length > 1); box.style.transform = list.length > 1 ? `translate(${Math.round(at.x - own.x + (i % 5 - (n - 1) / 2) * 38)}px,${Math.round(at.y - own.y - row * 38)}px)` : '';
  });
}
watch(() => p.people, (l, was) => { draw(); if (map) look(was.length || p.spots.length ? false : null); });
watch(() => p.spots, (l, was) => { plant(); if (map) look(was.length || p.people.length ? false : null); }); // When the first person appears, zoom in on them from the whole country
watch(follow, v => { draw(); plant(); if (map && v !== null) look(v === 'all' ? null : false); });
onMounted(load);
defineExpose({ ready: () => !!map, center: () => { const c = map?.getCenter(); return c && { lat: c.lat, lng: L.Util.wrapNum(c.lng, [-180, 180], true), zoom: map!.getZoom() }; }, fly: (q: LatLng) => map?.setView([q.lat, q.lng], Math.max(map.getZoom(), 17), { animate: !calm }) });
onBeforeUnmount(() => { gone = true; clearTimeout(wait); size?.disconnect(); const m = map; map = null; if (m) setTimeout(() => m.remove(), 500); }); // Removing it during a zoom animation makes Leaflet fail
</script>

<template>
  <!-- Classes that change go on the outer element: Leaflet adds its own to the inner one, and they would be wiped out -->
  <div class="mapbox" :class="[shown, { far: wide, dark }]"><div ref="el" class="map" role="region" :aria-label="tr('Map')"></div>
    <p v-if="state === 'load'" class="cover mute">{{ tr('Loading…') }}</p>
    <div v-else-if="state === 'fail'" class="cover">{{ tr('The map didn’t load. Check your connection and try again.') }}<button type="button" class="btn sm" @click="load">{{ tr('Try again') }}</button></div>
    <p v-else-if="fell && !blank" class="blank small">{{ tr('Google Maps isn’t available right now, showing OpenStreetMap') }}</p>
    <p v-else-if="blank" class="blank small">{{ tr('Map images aren’t loading right now. The people shown are still in the right places.') }}</p>
    <img v-if="shown === 'google'" class="glogo" :src="googleLogo" alt="Google Maps">
    <div v-if="aim" class="aim" aria-hidden="true"></div>
  </div>
</template>
