<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { LOCKED } from '../../shared/expense.ts';
import { KINDS, STALE, metres, pointOf } from '../../shared/place.ts';
import Avatar from '../components/Avatar.vue';
import Btn from '../components/Btn.vue';
import Extra from '../components/Extra.vue';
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
// Leave out those whose time is up and people who left. For my own, use what this device just measured instead of waiting for it to come back from the server
const people = computed(() => places.list.filter(p => p.until > now.value && group.member(p.id).status === 'active').map(p => ({ ...p, ...(p.id === my && mine.value?.here ? places.self : null), name: group.real(p.id), face: session.face(p.id), me: p.id === my, stale: now.value - p.at > STALE })));
const me = computed(() => people.value.find(p => p.me)), rows = computed(() => [...people.value].sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name)));
const near = (d: number) => d < 20 ? tr('right next to you') : tr('{d} from you', { d: far(d) });
const sub = (p: typeof people.value[number]) => [ago(p.at), p.acc >= 30 && tr('accurate to about {d}', { d: far(p.acc) }), !p.me && me.value && near(metres(me.value, p))].filter(Boolean).join(' · ');
// Marked places. While choosing a position, aim is { spot }, where spot is the one being moved; without it, it is a new place
const NONE: Spot[] = [], spots = computed(() => group.data?.group.spots || NONE), may = computed(() => group.may.spots), aim = ref<{ spot: Spot | null } | null>(null), link = ref(''), map = useTemplateRef<InstanceType<typeof PlaceMap>>('map');
const place = (s: Spot) => [tr((KINDS[s.kind] || KINDS.other)[0]), s.note, me.value && near(metres(me.value, s))].filter(Boolean).join(' · ');
const up = () => top.value!.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
const start = () => top.value!.scrollIntoView({ block: 'start', behavior: 'smooth' });
const seeSpot = (s: Spot) => { follow.value = 's' + s.id; up(); };
async function take(s: Spot | null = null) { aim.value = { spot: s }; link.value = ''; follow.value = null; await nextTick(); start(); if (s) map.value!.fly(s); }
const openSpot = (id: number) => { if (!aim.value) ui.open(SpotDialog, { id, move: take }); };
// Tapping the list moves the map here and marks it, and tapping the marker opens it; if the map cannot load, open it directly
const tapSpot = (s: Spot) => { if (aim.value) return; if (map.value?.ready()) seeSpot(s); else openSpot(s.id); };
const mineNow = async () => { map.value!.fly(await places.locate()); start(); };
function paste() {
  if (!link.value.trim()) return; const q = pointOf(link.value);
  if (q) { map.value!.fly(q); link.value = ''; (document.activeElement as HTMLElement | null)?.blur(); start(); } else ui.toast(/goo\.gl|\/\/amap|baidu/.test(link.value) ? tr('That link has no coordinates in it. Press and hold the place in your map app, copy its coordinates and paste them here') : tr('No location found. Paste coordinates, e.g. 7.0086, 100.4747'));
}
async function put() {
  const c = map.value!.center(), s = aim.value!.spot; if (!c) return; if (c.zoom < 13) throw new Error(tr('Zoom in a bit first so the spot is precise'));
  if (!s) return ui.open(SpotForm, { at: c, done: (id: number) => { aim.value = null; follow.value = 's' + id; up(); ui.toast(tr('Added to the map')); } });
  await api('PUT', `/groups/${gid}/spots/${s.id}`, { name: s.name, kind: s.kind, note: s.note, lat: c.lat, lng: c.lng }); await group.refresh(); aim.value = null; follow.value = 's' + s.id; up(); ui.toast(tr('Moved'));
}
// Coming from the plan: mark that place on the map first
const route = useRoute(), router = useRouter(), from = Number(route.query.spot); if (from) { if (spots.value.some(s => s.id === from)) follow.value = 's' + from; router.replace({ query: {} }); }
watch(spots, l => { if (typeof follow.value === 'string' && follow.value !== 'all' && !l.some(s => 's' + s.id === follow.value)) follow.value = 'all'; if (aim.value?.spot && !l.some(s => s.id === aim.value!.spot!.id)) { aim.value = null; ui.toast(tr('This place has been deleted.')); } });
watch(may, v => { if (!v && aim.value) { aim.value = null; ui.toast(group.locked ? tr(LOCKED) : tr('You can no longer manage the plan and map.')); } });
watch(people, l => { if (typeof follow.value === 'number' && !l.some(p => p.id === follow.value)) follow.value = 'all'; }); // The person being followed stopped sharing
function see(p: { id: number }) { follow.value = p.id; up(); }
const stop = async () => { await places.stop(gid); ui.toast(tr('You stopped sharing your location')); };
const WHY = { denied: 'Location access is blocked, so your position isn’t updating. Allow it in your browser or phone settings.', lost: 'Can’t find your location right now. Others see your last position.', away: 'Can’t find your location right now, so others can’t see you.' };
</script>

<template>
  <!-- Stacked on phones. On a computer the left column scrolls by itself and the map fills the right side with absolute positioning, in the same order -->
  <div class="mapview"><div class="mapside stack">
    <div v-if="mine" class="card stack sharing"><div class="row"><Icon n="map" /><div class="grow"><h3>{{ tr('You’re sharing your location') }}</h3><div class="small mute">{{ mine.using ? tr('While using the app') : left(mine.until) }}<template v-if="!mine.here"> · {{ tr('sent from another device') }}</template></div></div></div>
      <p v-if="mine.here && places.problem" class="small out">{{ tr(WHY[mine.using && places.problem === 'lost' && mine.until <= now ? 'away' : places.problem]) }}</p>
      <div class="two"><button type="button" class="btn" @click="ui.open(PlaceDialog)">{{ mine.here ? tr('Change time') : tr('Use this device') }}</button><Btn class="danger" :action="stop">{{ tr('Stop sharing') }}</Btn></div></div>
    <div v-else-if="group.may.edit" class="card stack sharing"><div class="row"><Icon n="map" /><div class="grow"><h3>{{ tr('You’re not sharing your location') }}</h3><div class="small mute">{{ tr('You can still use the map and see others. They just can’t see you.') }}</div></div></div><button type="button" class="btn main" @click="ui.open(PlaceDialog)">{{ tr('Share my location') }}</button></div>
    <p v-if="error" class="card">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('Try again') }}</button></p>
    <Extra at="map" :aiming="!!aim" :n="spots.length" />
    <div v-if="ready || error" ref="top" class="maptop"><PlaceMap ref="map" v-model:follow="follow" :people="people" :spots="spots" :home="homeOf(group.data!.group)" :base="base" :gkey="key" :dark="dark" :aim="!!aim" @spot="openSpot" />
      <div v-if="!aim" class="mapbtns"><button v-if="may" type="button" class="btn sm" @click="take()"><Icon n="plus" />{{ tr('Add place') }}</button><button v-if="people.length + spots.length && follow !== 'all'" type="button" class="btn sm" @click="follow = 'all'">{{ tr('Show all') }}</button></div></div>
    <div v-if="aim" class="card stack aiming"><div><h3>{{ aim.spot ? tr('Where should “{name}” go?', { name: aim.spot.name }) : tr('Move the map to the spot you want') }}</h3><p class="small mute">{{ tr('The tip of the marker is the exact spot. Zoom in to be more precise.') }}</p></div>
      <div class="two"><button type="button" class="btn" @click="aim = null">{{ tr('Cancel') }}</button><Btn class="main" :action="put">{{ tr('Use this spot') }}</Btn></div>
      <form class="row paste" @submit.prevent="paste"><input v-model="link" name="link" enterkeyhint="go" autocomplete="off" :aria-label="tr('Paste coordinates or a map link')" :placeholder="tr('Paste coordinates or a map link')"><button class="btn">{{ tr('Go') }}</button></form>
      <div><Btn class="sm" :action="mineNow">{{ tr('Go to where I am now') }}</Btn></div></div>
    <section v-if="people.length" class="stack"><h2>{{ tr('{n} person is sharing || {n} people are sharing', { n: people.length }) }}</h2>
      <div class="list"><button v-for="p in rows" :key="p.id" type="button" :aria-pressed="follow === p.id" :class="{ stale: p.stale }" @click="see(p)"><Avatar :id="p.id" :name="p.name" /><div class="grow"><h3>{{ p.me ? tr('{name} (you)', { name: p.name }) : p.name }}</h3><div class="small mute">{{ sub(p) }}</div></div><span class="small mute num">{{ howlong(p) }}</span></button></div>
      <p class="small mute">{{ tr('Tap someone in the list and the map follows them.') }}</p></section>
    <p v-else-if="group.locked" class="card mute">{{ tr('You can’t share your location while the trip is locked. You can still see the map and places.') }}</p>
    <p v-else-if="ready" class="card mute">{{ tr('No one is sharing right now. When someone does, they show up here and on the map.') }}</p>
    <p v-else-if="!error" class="mute">{{ tr('Loading…') }}</p>
    <section class="stack spots"><h2>{{ tr('Trip places') }}</h2>
      <div v-if="spots.length" class="list"><button v-for="s in spots" :key="s.id" type="button" :aria-pressed="follow === 's' + s.id" @click="tapSpot(s)"><span class="spoticon"><Icon :n="(KINDS[s.kind] || KINDS.other)[1]" /></span><div class="grow"><h3>{{ s.name }}</h3><div class="small mute clip">{{ place(s) }}</div></div></button></div>
      <p v-else class="card mute">{{ may ? tr('No places yet. Tap “Add place” on the map to mark a hotel, meeting point or restaurant for everyone.') : tr('No places yet.') }}</p>
      <p v-if="spots.length" class="small mute">{{ may ? tr('Tap a place in the list to show it on the map, then tap its marker to open, edit or delete it.') : tr('Tap a place in the list to show it on the map, then tap its marker to open it.') }}</p>
      <p v-if="!may && group.may.edit" class="small mute">{{ tr('Only the owner and plan managers can add places. To add some, ask the owner for permission under Members.') }}</p></section>
    <Extra at="places" :aiming="!!aim" :n="spots.length" />
    <section class="card"><MapPick here /></section>
  </div></div>
</template>
