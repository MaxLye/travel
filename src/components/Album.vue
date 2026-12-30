<script setup lang="ts">
// Every photo in a conversation; a trip's album also has the receipts
import { computed, onMounted, ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../lib/api.ts';
import { dayText, titleOf, ymd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { albumKeep, tripAlbum } from '../lib/keep.ts';
import { photoUrl } from '../lib/photo.ts';
import { canShare, fetchAll, putAll, type Img } from '../lib/save.ts';
import { chatShot, useViewer, type Shot as One } from '../lib/viewer.ts';
import { useUi } from '../stores/ui.ts';
import Btn from './Btn.vue';
import Icon from './Icon.vue';
import type { GroupData, Photo, Photos } from '../../shared/types.ts';
type Shot = One & Img & { at: number; day: string };
type Got = { item: Shot; file: File }[];
const p = defineProps<{ room: string; name: string; chat: string; group?: GroupData | null }>(), ui = useUi(), router = useRouter();
const got = shallowRef<Photo[]>([]), info = ref<Photos | null>(null), error = ref(''), tab = ref('chat'), url = `/rooms/${encodeURIComponent(p.room)}/photos`;
async function load() { error.value = ''; try { const r = await api<Photos>('GET', url); got.value = r.items; info.value = r; } catch (e) { error.value = (e as Error).message; } }
async function older() { const r = await api<Photos>('GET', `${url}?before=${got.value.at(-1)!.id}`); got.value = [...got.value, ...r.items]; info.value!.more = r.more; }
onMounted(load);
const pics = computed<Shot[]>(() => got.value.map(m => { const x = chatShot(m), day = ymd(new Date(m.at)); return { ...x, at: m.at, day, name: `${day}-${x.name}` }; }));
const bills = computed<Shot[]>(() => (p.group?.expenses || []).flatMap(e => e.photos.map(id => ({ key: 'e' + id, url: '/api' + photoUrl(p.group!.group.id, e.id, id), at: new Date(`${e.date}T${e.time || '12:00:00'}`).getTime(), day: e.date, title: tr('Photo for {title}', { title: titleOf(e) }), sub: dayText(e.date), name: `${e.date}-${titleOf(e)}-${id}` }))));
const list = computed(() => tab.value === 'chat' ? pics.value : bills.value), more = computed(() => tab.value === 'chat' && !!info.value?.more);
const days = computed(() => { const out: { day: string; text: string; items: Shot[] }[] = [], y = String(new Date().getFullYear()); list.value.forEach(x => { if (out.at(-1)?.day !== x.day) out.push({ day: x.day, text: x.day.slice(0, 4) === y ? dayText(x.day) : `${x.day.slice(0, 4)} · ${dayText(x.day)}`, items: [] }); out.at(-1)!.items.push(x); }); return out; });
const note = computed(() => { const v = info.value, g = p.group; if (!v) return ''; if (!g) return v.soon ? tr('Older photos will be deleted automatically from {date}. Download any you want to keep.', { date: v.keep! }) : albumKeep(v.keep); if (v.soon) return tr('Photos here will be deleted automatically on {date}. Download any you want to keep.', { date: v.keep! });
  return tripAlbum(v.keep); });

// Selection mode: on holds what is selected
const on = shallowRef<Set<string> | null>(null), can = computed(() => list.value.filter(x => !x.flagged)), // Reported photos have to be opened one by one and cannot be downloaded in bulk
  busy = ref<[number, number] | null>(null), again = ref(false), picked = computed(() => on.value ? list.value.filter(x => on.value!.has(x.key)) : []);
const set = (keys: Iterable<string> | null) => { on.value = keys && new Set(keys); again.value = false; ready = null; };
const toggle = (x: Shot) => { const s = new Set(on.value); if (!s.delete(x.key)) s.add(x.key); set(s); };
const view = useViewer(() => list.value, { go: x => router.push(`${p.chat}?m=${x.id}`), more: { side: 1, has: () => more.value, load: older } }), press = (x: Shot) => { if (on.value) toggle(x); else view(x.key); };
async function all() { if (!more.value && picked.value.length === can.value.length) return set([]); while (more.value) await older(); set(can.value.map(x => x.key)); }
const swap = (t: string) => { tab.value = t; if (on.value) set([]); };
const fetchSome = async (items: Shot[]) => { busy.value = [0, items.length]; try { return await fetchAll(items, n => { busy.value = [n, items.length]; }); } finally { busy.value = null; } };
let ready: Got | null = null; // iPhone: the batch that is ready and waiting for another tap
const PART = 20;
function done(r: Got, asked: number) {
  const s = new Set(on.value), bad = asked - r.length; for (const x of r) s.delete(x.item.key); set(s.size ? s : null);
  ui.toast(bad ? tr('{n} photo didn’t download. Please try again || {n} photos didn’t download. Please try again', { n: bad }) : s.size ? tr('{n} photo left. Tap Download again || {n} photos left. Tap Download again', { n: s.size }) : tr('Downloaded'));
}
async function save() {
  const apple = canShare([new File(['x'], 'x.webp', { type: 'image/webp' })]), want = apple ? picked.value.slice(0, PART) : picked.value, r = ready || await fetchSome(want);
  if (!r.length) throw new Error(tr('Couldn’t download the photo. Please try again later.'));
  if (!apple) { await putAll(r.map(x => x.file), `${p.name}-${tr('Album')}`, r.map(x => x.item.at)); return done(r, want.length); }
  try { await navigator.share({ files: r.map(x => x.file) }); } catch (e) {
    ready = r; again.value = true; if ((e as Error).name === 'AbortError' || (e as Error).name === 'NotAllowedError') return; throw e; // If fetching took too long the share sheet is refused; the photos are ready, so one more tap does it
  }
  done(r, want.length);
}
</script>

<template>
  <div v-if="error" class="empty stack"><p>{{ error }}</p><div><button type="button" class="btn" @click="load">{{ tr('Try again') }}</button></div></div>
  <div v-else-if="info" class="stack">
    <div v-if="group" class="seg" role="group" :aria-label="tr('Photo source')"><button type="button" :class="{ on: tab === 'chat' }" :aria-pressed="tab === 'chat'" @click="swap('chat')">{{ tr('Chat photos') }}</button><button type="button" :class="{ on: tab === 'bills' }" :aria-pressed="tab === 'bills'" @click="swap('bills')">{{ tr('Receipt photos') }}</button></div>
    <p v-if="list.length || info.keep" class="small" :class="info.soon ? 'keepbar' : 'mute'">{{ note }}</p>
    <div v-if="list.length" class="row between"><span class="small mute">{{ more ? tr('Latest {n} photo || Latest {n} photos', { n: list.length }) : tr('{n} photo || {n} photos#short', { n: list.length }) }}</span><div class="row" style="gap:8px"><Btn v-if="on" class="sm" :action="all">{{ !more && picked.length === can.length ? tr('Deselect all') : tr('Select all') }}</Btn><button type="button" class="btn sm" @click="set(on ? null : [])">{{ on ? tr('Cancel') : tr('Select') }}</button></div></div>
    <div v-else class="empty">{{ tab === 'chat' ? tr('No photos in this chat yet') : tr('No receipt photos yet') }}</div>
    <section v-for="d in days" :key="d.day" class="stack xs"><h3 class="small">{{ d.text }}</h3><div class="album"><button v-for="x in d.items" :key="x.key" type="button" :aria-pressed="on ? on.has(x.key) : undefined" :aria-label="x.flagged ? `${tr('Reported image (hidden)')} ${x.sub}` : `${x.title} ${x.sub}`" :disabled="!!on && x.flagged" @click="press(x)"><span v-if="x.flagged" class="hush"><Icon n="flag" />{{ tr('Reported') }}</span><img v-else :src="x.url" alt="" loading="lazy" decoding="async"><i v-if="on && !x.flagged"><Icon n="check" /></i></button></div></section>
    <div v-if="more"><Btn :action="older">{{ tr('Show older photos') }}</Btn></div>
    <div v-if="on" class="pickbar" :class="{ low: !group }"><span class="grow">{{ tr('{n} selected#photos', { n: picked.length }) }}</span><Btn class="main" :disabled="!picked.length || !!busy" :action="save"><Icon n="down" />{{ busy ? tr('Preparing {a}/{b}', { a: busy[0], b: busy[1] }) : again ? tr('Ready. Tap to save') : tr('Download') }}</Btn></div>
  </div>
  <div v-else class="empty">{{ tr('Loading…') }}</div>
</template>
