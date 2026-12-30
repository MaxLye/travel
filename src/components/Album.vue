<script setup lang="ts">
// 一个对话里的所有图片；团的相簿再加上收据照片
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
const bills = computed<Shot[]>(() => (p.group?.expenses || []).flatMap(e => e.photos.map(id => ({ key: 'e' + id, url: '/api' + photoUrl(p.group!.group.id, e.id, id), at: new Date(`${e.date}T${e.time || '12:00:00'}`).getTime(), day: e.date, title: tr('{title} 的照片', { title: titleOf(e) }), sub: dayText(e.date), name: `${e.date}-${titleOf(e)}-${id}` }))));
const list = computed(() => tab.value === 'chat' ? pics.value : bills.value), more = computed(() => tab.value === 'chat' && !!info.value?.more);
const days = computed(() => { const out: { day: string; text: string; items: Shot[] }[] = [], y = String(new Date().getFullYear()); list.value.forEach(x => { if (out.at(-1)?.day !== x.day) out.push({ day: x.day, text: x.day.slice(0, 4) === y ? dayText(x.day) : `${x.day.slice(0, 4)} · ${dayText(x.day)}`, items: [] }); out.at(-1)!.items.push(x); }); return out; });
const note = computed(() => { const v = info.value, g = p.group; if (!v) return ''; if (!g) return v.soon ? tr('比较早的图片会从 {date} 起自动删除，想保留的请先下载。', { date: v.keep! }) : albumKeep(v.keep); if (v.soon) return tr('这里的图片会在 {date} 自动删除，想保留的请先下载。', { date: v.keep! });
  return tripAlbum(v.keep); });

// 选择模式：on 是选到的
const on = shallowRef<Set<string> | null>(null), can = computed(() => list.value.filter(x => !x.flagged)), // 被检举的图片要一张一张点开看，不能整批下载
  busy = ref<[number, number] | null>(null), again = ref(false), picked = computed(() => on.value ? list.value.filter(x => on.value!.has(x.key)) : []);
const set = (keys: Iterable<string> | null) => { on.value = keys && new Set(keys); again.value = false; ready = null; };
const toggle = (x: Shot) => { const s = new Set(on.value); if (!s.delete(x.key)) s.add(x.key); set(s); };
const view = useViewer(() => list.value, { go: x => router.push(`${p.chat}?m=${x.id}`), more: { side: 1, has: () => more.value, load: older } }), press = (x: Shot) => { if (on.value) toggle(x); else view(x.key); };
async function all() { if (!more.value && picked.value.length === can.value.length) return set([]); while (more.value) await older(); set(can.value.map(x => x.key)); }
const swap = (t: string) => { tab.value = t; if (on.value) set([]); };
const fetchSome = async (items: Shot[]) => { busy.value = [0, items.length]; try { return await fetchAll(items, n => { busy.value = [n, items.length]; }); } finally { busy.value = null; } };
let ready: Got | null = null; // iPhone：已经抓好、等使用者再按一次的那批
const PART = 20;
function done(r: Got, asked: number) {
  const s = new Set(on.value), bad = asked - r.length; for (const x of r) s.delete(x.item.key); set(s.size ? s : null);
  ui.toast(bad ? tr('有 {n} 张没有下载成功，请再试一次', { n: bad }) : s.size ? tr('还有 {n} 张，请再按一次下载', { n: s.size }) : tr('下载好了'));
}
async function save() {
  const apple = canShare([new File(['x'], 'x.webp', { type: 'image/webp' })]), want = apple ? picked.value.slice(0, PART) : picked.value, r = ready || await fetchSome(want);
  if (!r.length) throw new Error(tr('图片下载失败，请稍后再试'));
  if (!apple) { await putAll(r.map(x => x.file), `${p.name}-${tr('相簿')}`, r.map(x => x.item.at)); return done(r, want.length); }
  try { await navigator.share({ files: r.map(x => x.file) }); } catch (e) {
    ready = r; again.value = true; if ((e as Error).name === 'AbortError' || (e as Error).name === 'NotAllowedError') return; throw e; // 抓太久就不给开选单，照片已经备好，再按一次就行
  }
  done(r, want.length);
}
</script>

<template>
  <div v-if="error" class="empty stack"><p>{{ error }}</p><div><button type="button" class="btn" @click="load">{{ tr('再试一次') }}</button></div></div>
  <div v-else-if="info" class="stack">
    <div v-if="group" class="seg" role="group" :aria-label="tr('照片来源')"><button type="button" :class="{ on: tab === 'chat' }" :aria-pressed="tab === 'chat'" @click="swap('chat')">{{ tr('聊天图片') }}</button><button type="button" :class="{ on: tab === 'bills' }" :aria-pressed="tab === 'bills'" @click="swap('bills')">{{ tr('收据照片') }}</button></div>
    <p v-if="list.length || info.keep" class="small" :class="info.soon ? 'keepbar' : 'mute'">{{ note }}</p>
    <div v-if="list.length" class="row between"><span class="small mute">{{ more ? tr('最近 {n} 张', { n: list.length }) : tr('{n} 张', { n: list.length }) }}</span><div class="row" style="gap:8px"><Btn v-if="on" class="sm" :action="all">{{ !more && picked.length === can.length ? tr('全部不选') : tr('全选') }}</Btn><button type="button" class="btn sm" @click="set(on ? null : [])">{{ on ? tr('取消') : tr('选择') }}</button></div></div>
    <div v-else class="empty">{{ tab === 'chat' ? tr('聊天里还没有图片') : tr('账目里还没有收据照片') }}</div>
    <section v-for="d in days" :key="d.day" class="stack xs"><h3 class="small">{{ d.text }}</h3><div class="album"><button v-for="x in d.items" :key="x.key" type="button" :aria-pressed="on ? on.has(x.key) : undefined" :aria-label="x.flagged ? `${tr('被检举的图片，已遮住')} ${x.sub}` : `${x.title} ${x.sub}`" :disabled="!!on && x.flagged" @click="press(x)"><span v-if="x.flagged" class="hush"><Icon n="flag" />{{ tr('被检举') }}</span><img v-else :src="x.url" alt="" loading="lazy" decoding="async"><i v-if="on && !x.flagged"><Icon n="check" /></i></button></div></section>
    <div v-if="more"><Btn :action="older">{{ tr('看更早的图片') }}</Btn></div>
    <div v-if="on" class="pickbar" :class="{ low: !group }"><span class="grow">{{ tr('已选 {n} 张', { n: picked.length }) }}</span><Btn class="main" :disabled="!picked.length || !!busy" :action="save"><Icon n="down" />{{ busy ? tr('准备中 {a}/{b}', { a: busy[0], b: busy[1] }) : again ? tr('准备好了，按这里储存') : tr('下载') }}</Btn></div>
  </div>
  <div v-else class="empty">{{ tr('读取中…') }}</div>
</template>
