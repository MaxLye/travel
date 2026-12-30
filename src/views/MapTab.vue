<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { LOCKED } from '../../shared/expense.ts';
import { KINDS, STALE, metres, pointOf } from '../../shared/place.ts';
import Avatar from '../components/Avatar.vue';
import Btn from '../components/Btn.vue';
import Icon from '../components/Icon.vue';
import MapPick from '../components/MapPick.vue';
import PlaceMap from '../components/PlaceMap.vue';
import PlaceDialog from '../dialogs/PlaceDialog.vue';
import SpotDialog from '../dialogs/SpotDialog.vue';
import SpotForm from '../dialogs/SpotForm.vue';
import { api } from '../lib/api.ts';
import { homeOf } from '../lib/home.ts';
import { tr } from '../lib/i18n.ts';
import { useMaps } from '../lib/maps.ts';
import { ago, far, howlong, left, now } from '../lib/now.ts';
import { useGroup } from '../stores/group.ts';
import { usePlaces } from '../stores/places.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Spot } from '../../shared/types.ts';
const group = useGroup(), places = usePlaces(), session = useSession(), ui = useUi(), my = session.me!.user.id, gid = group.id!, follow = ref<string | number | null>('all'), error = ref(''), ready = ref(false), top = ref<HTMLElement | null>(null), { base, key, dark } = useMaps();
async function load() { try { await places.load(gid); error.value = ''; ready.value = true; } catch (e) { error.value = (e as Error).message; } }
const back = () => { if (!document.hidden) load(); };
watch(() => session.reconnects, load); onMounted(() => { load(); document.addEventListener('visibilitychange', back); }); onBeforeUnmount(() => { places.leave(); document.removeEventListener('visibilitychange', back); });
const mine = computed(() => places.live.find(s => s.id === gid));
// 时间到的、已经离团的就不显示。自己的用这台装置刚量到的，不用等送出去再绕回来
const people = computed(() => places.list.filter(p => p.until > now.value && group.member(p.id).status === 'active').map(p => ({ ...p, ...(p.id === my && mine.value?.here ? places.self : null), name: group.real(p.id), face: session.face(p.id), me: p.id === my, stale: now.value - p.at > STALE })));
const me = computed(() => people.value.find(p => p.me)), rows = computed(() => [...people.value].sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name)));
const near = (d: number) => d < 20 ? tr('在你旁边') : tr('离你 {d}', { d: far(d) });
const sub = (p: typeof people.value[number]) => [ago(p.at), p.acc >= 30 && tr('误差约 {d}', { d: far(p.acc) }), !p.me && me.value && near(metres(me.value, p))].filter(Boolean).join(' · ');
// 团标的地点。正在选位置时 aim 是 { spot }，spot 是要移动的那个；没有就是新地点
const NONE: Spot[] = [], spots = computed(() => group.data?.group.spots || NONE), may = computed(() => group.may.spots), aim = ref<{ spot: Spot | null } | null>(null), link = ref(''), map = useTemplateRef<InstanceType<typeof PlaceMap>>('map');
const place = (s: Spot) => [tr((KINDS[s.kind] || KINDS.other)[0]), s.note, me.value && near(metres(me.value, s))].filter(Boolean).join(' · ');
const up = () => top.value!.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
const start = () => top.value!.scrollIntoView({ block: 'start', behavior: 'smooth' });
const seeSpot = (s: Spot) => { follow.value = 's' + s.id; up(); };
async function take(s: Spot | null = null) { aim.value = { spot: s }; link.value = ''; follow.value = null; await nextTick(); start(); if (s) map.value!.fly(s); }
const openSpot = (id: number) => { if (!aim.value) ui.open(SpotDialog, { id, move: take }); };
// 点名单：在这里的地图上移过去并标出来，再点地图上的标记才打开；地图载入不了时就直接打开
const tapSpot = (s: Spot) => { if (aim.value) return; if (map.value?.ready()) seeSpot(s); else openSpot(s.id); };
const mineNow = async () => { map.value!.fly(await places.locate()); start(); };
function paste() {
  if (!link.value.trim()) return; const q = pointOf(link.value);
  if (q) { map.value!.fly(q); link.value = ''; (document.activeElement as HTMLElement | null)?.blur(); start(); } else ui.toast(/goo\.gl|\/\/amap|baidu/.test(link.value) ? tr('这个链接里没有坐标。请在地图 App 长按那个地点，复制坐标再贴上') : tr('读不到位置，请贴上坐标，例如 7.0086, 100.4747'));
}
async function put() {
  const c = map.value!.center(), s = aim.value!.spot; if (!c) return; if (c.zoom < 13) throw new Error(tr('请先把地图放大一点，才标得准'));
  if (!s) return ui.open(SpotForm, { at: c, done: (id: number) => { aim.value = null; follow.value = 's' + id; up(); ui.toast(tr('已加到地图上')); } });
  await api('PUT', `/groups/${gid}/spots/${s.id}`, { name: s.name, kind: s.kind, note: s.note, lat: c.lat, lng: c.lng }); await group.refresh(); aim.value = null; follow.value = 's' + s.id; up(); ui.toast(tr('已移动'));
}
// 从行程点过来的：先在地图上标出那个地点
const route = useRoute(), router = useRouter(), from = Number(route.query.spot); if (from) { if (spots.value.some(s => s.id === from)) follow.value = 's' + from; router.replace({ query: {} }); }
watch(spots, l => { if (typeof follow.value === 'string' && follow.value !== 'all' && !l.some(s => 's' + s.id === follow.value)) follow.value = 'all'; if (aim.value?.spot && !l.some(s => s.id === aim.value!.spot!.id)) { aim.value = null; ui.toast(tr('这个地点已经被删除了')); } });
watch(may, v => { if (!v && aim.value) { aim.value = null; ui.toast(group.locked ? tr(LOCKED) : tr('你没有管理行程与地图的权限了')); } });
watch(people, l => { if (typeof follow.value === 'number' && !l.some(p => p.id === follow.value)) follow.value = 'all'; }); // 跟着的人停止分享了
function see(p: { id: number }) { follow.value = p.id; up(); }
const stop = async () => { await places.stop(gid); ui.toast(tr('已停止分享位置')); };
const WHY = { denied: '没有定位权限，你的位置没有在更新。请到浏览器或手机的设定里允许。', lost: '暂时定位不到，大家看到的是你上一次的位置。', away: '暂时定位不到，大家现在看不到你。' };
</script>

<template>
  <!-- 手机上下排；电脑版左边一栏自己滚动，地图用绝对定位填满右边，顺序不变 -->
  <div class="mapview"><div class="mapside stack">
    <div v-if="mine" class="card stack sharing"><div class="row"><Icon n="map" /><div class="grow"><h3>{{ tr('正在分享你的位置') }}</h3><div class="small mute">{{ mine.using ? tr('使用同行账的时候') : left(mine.until) }}<template v-if="!mine.here"> · {{ tr('由另一台装置送出') }}</template></div></div></div>
      <p v-if="mine.here && places.problem" class="small out">{{ tr(WHY[mine.using && places.problem === 'lost' && mine.until <= now ? 'away' : places.problem]) }}</p>
      <div class="two"><button type="button" class="btn" @click="ui.open(PlaceDialog)">{{ mine.here ? tr('改时间') : tr('改用这台装置') }}</button><Btn class="danger" :action="stop">{{ tr('停止分享') }}</Btn></div></div>
    <div v-else-if="group.may.edit" class="card stack sharing"><div class="row"><Icon n="map" /><div class="grow"><h3>{{ tr('你没有分享位置') }}</h3><div class="small mute">{{ tr('照样能看地图和其他人，只是大家看不到你。') }}</div></div></div><button type="button" class="btn main" @click="ui.open(PlaceDialog)">{{ tr('分享我的位置') }}</button></div>
    <p v-if="error" class="card">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('再试一次') }}</button></p>
    <div v-if="ready || error" ref="top" class="maptop"><PlaceMap ref="map" v-model:follow="follow" :people="people" :spots="spots" :home="homeOf(group.data!.group)" :base="base" :gkey="key" :dark="dark" :aim="!!aim" @spot="openSpot" />
      <div v-if="!aim" class="mapbtns"><button v-if="may" type="button" class="btn sm" @click="take()"><Icon n="plus" />{{ tr('加地点') }}</button><button v-if="people.length + spots.length && follow !== 'all'" type="button" class="btn sm" @click="follow = 'all'">{{ tr('看全部') }}</button></div></div>
    <div v-if="aim" class="card stack aiming"><div><h3>{{ aim.spot ? tr('把「{name}」移到哪里', { name: aim.spot.name }) : tr('把地图移到要标的位置') }}</h3><p class="small mute">{{ tr('准星的尖端就是地点的位置，放大一点会更准。') }}</p></div>
      <div class="two"><button type="button" class="btn" @click="aim = null">{{ tr('取消') }}</button><Btn class="main" :action="put">{{ tr('就是这里') }}</Btn></div>
      <form class="row paste" @submit.prevent="paste"><input v-model="link" name="link" enterkeyhint="go" autocomplete="off" :aria-label="tr('贴上坐标或地图网址')" :placeholder="tr('贴上坐标或地图网址')"><button class="btn">{{ tr('前往') }}</button></form>
      <div><Btn class="sm" :action="mineNow">{{ tr('移到我现在的位置') }}</Btn></div></div>
    <section v-if="people.length" class="stack"><h2>{{ tr('{n} 人正在分享位置', { n: people.length }) }}</h2>
      <div class="list"><button v-for="p in rows" :key="p.id" type="button" :aria-pressed="follow === p.id" :class="{ stale: p.stale }" @click="see(p)"><Avatar :id="p.id" :name="p.name" /><div class="grow"><h3>{{ p.me ? tr('{name}（你）', { name: p.name }) : p.name }}</h3><div class="small mute">{{ sub(p) }}</div></div><span class="small mute num">{{ howlong(p) }}</span></button></div>
      <p class="small mute">{{ tr('点名单上的人，地图就会跟着移动。') }}</p></section>
    <p v-else-if="group.locked" class="card mute">{{ tr('锁团后不能分享位置，地图和地点还是看得到。') }}</p>
    <p v-else-if="ready" class="card mute">{{ tr('现在没有人分享位置。有人分享时，这里会列出来，地图上也看得到。') }}</p>
    <p v-else-if="!error" class="mute">{{ tr('读取中…') }}</p>
    <section class="stack spots"><h2>{{ tr('团的地点') }}</h2>
      <div v-if="spots.length" class="list"><button v-for="s in spots" :key="s.id" type="button" :aria-pressed="follow === 's' + s.id" @click="tapSpot(s)"><span class="spoticon"><Icon :n="(KINDS[s.kind] || KINDS.other)[1]" /></span><div class="grow"><h3>{{ s.name }}</h3><div class="small mute clip">{{ place(s) }}</div></div></button></div>
      <p v-else class="card mute">{{ may ? tr('还没有地点。按地图上的「加地点」，标上酒店、集合点或餐厅，全团都看得到。') : tr('还没有地点。') }}</p>
      <p v-if="spots.length" class="small mute">{{ may ? tr('点名单会在地图上标出来，再点地图上的标记可以打开、修改或删除。') : tr('点名单会在地图上标出来，再点地图上的标记可以打开。') }}</p>
      <p v-if="!may && group.may.edit" class="small mute">{{ tr('只有团主和管理行程与地图的人可以加。想加的话，请团主在「成员」给你权限。') }}</p></section>
    <section class="card"><MapPick here /></section>
  </div></div>
</template>
