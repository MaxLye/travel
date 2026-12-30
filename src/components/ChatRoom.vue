<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { api, isCached } from '../lib/api.ts';
import { SYNC, clock, dayText, names, ymd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { eraseText } from '../lib/keep.ts';
import { useBlobs } from '../lib/blobs.ts';
import { usePull } from '../lib/pull.ts';
import { now } from '../lib/now.ts';
import { useVeil } from '../lib/veil.ts';
import { chatShot, useViewer, type Shot } from '../lib/viewer.ts';
import OutboxDialog from '../dialogs/OutboxDialog.vue';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import ReportDialog from '../dialogs/ReportDialog.vue';
import PinsDialog from '../dialogs/PinsDialog.vue';
import { called } from '../../shared/mention.ts';
import { isOver } from '../../shared/poll.ts';
import Avatar from './Avatar.vue';
import Btn from './Btn.vue';
import Composer from './Composer.vue';
import Icon from './Icon.vue';
import MsgMenu from './MsgMenu.vue';
import PollBox from './PollBox.vue';
import Quote from './Quote.vue';
import Said from './Said.vue';
import Veil from './Veil.vue';
import VoiceBubble from './VoiceBubble.vue';
import type { Message, MsgKind, Peer, Photo, Photos, Pin, Poll, Reply, RoomData } from '../../shared/types.ts';
import type { Item } from '../lib/item.ts';
import type { Act } from './MsgMenu.vue';
// One message on the page: already sent, or not sent yet (wait is its item in the queue)
type Later = Pick<Message, 'sender_id' | 'sender_name' | 'kind' | 'body' | 'at'> & { id: string; duration?: number; w?: number; h?: number; reply?: Reply | null; wait: Item; deleted?: undefined; gone?: undefined; flagged?: undefined };
type Line = (Message & { wait?: undefined }) | (Later & { poll?: undefined });
type Asked = Message & { poll: Poll };
const p = defineProps<{ room: string; muted?: boolean }>(), emit = defineEmits<{ peer: [p: Peer | null] }>(), session = useSession(), ui = useUi(), sync = useSync(), blobUrl = useBlobs(), route = useRoute(), router = useRouter();
const url = `/rooms/${encodeURIComponent(p.room)}`, dm = p.room[0] === 'd', team = p.room[0] === 'g', my = session.me!.user.id;
const items = ref<Message[]>([]), more = ref(false), peer = ref<Peer | null>(null), ready = ref(false), error = ref(''), box = useTemplateRef('box');
let read = 0, alive = true;
const toMe = (body: string) => { const s = called(body); return s.has(my) || s.has('all'); }; // Whether it mentions me
// Insert the date when the day changes
// Messages not sent yet come last
const who = (m: Line) => session.nick(m.sender_id, m.sender_name);
const mail = computed<Later[]>(() => sync.left.filter(i => i.room === p.room && !items.value.some(m => m.sender_id === my && m.client_key === i.key)).map(i => ({ id: 'w' + i.id, sender_id: my, sender_name: session.me?.user.name!, kind: (i.kind === 'msg' ? 'text' : i.kind) as MsgKind, body: i.body!, duration: i.sec, w: i.w, h: i.h, at: i.at, reply: i.reply, wait: i })));
watch(() => mail.value.length, (n, was) => { if (n > was) nextTick(bottom); });
const rows = computed(() => { let d: string; return [...items.value, ...mail.value].map((m: Line) => { const x = ymd(new Date(m.at)), sep = x !== d ? dayText(x) : null; d = x; return { m, sep, mine: m.sender_id === my, you: !dm && m.sender_id !== my && m.kind === 'text' && toMe(m.body) }; }); });
// Reserve the space from the width and height before it loads, so the page does not jump
const fit = (m: Line) => { const k = Math.min(1, 240 / m.w!, 300 / m.h!); return { width: `${Math.max(48, Math.round(m.w! * k))}px`, aspectRatio: `${m.w}/${m.h}` }; };
const bottom = () => { if (box.value) box.value.scrollTop = box.value.scrollHeight; };
// Replying: remember how that message starts, so it can be shown before sending (also while queued offline)
const reply = shallowRef<Reply | null>(null), hit = ref(0), closed = computed(() => p.muted || (dm && peer.value && (!peer.value.can_send || !!peer.value.blocked))), near = () => { const b = box.value; return !b || b.scrollHeight - b.scrollTop - b.clientHeight < 120; };
function answer({ id, sender_id, sender_name, kind, body, gone, flagged }: Message) { const low = near(); reply.value = { id, sender_id, sender_name, kind, body: body.slice(0, 200), gone, flagged }; if (low) nextTick(bottom); }
// On phones, swiping a message left or right also replies, under the same conditions as in the "⋯" menu
const pull = usePull(box, id => !!find(id) && acts(find(id)!).some(x => x.k === 're'), id => { const m = find(id); if (m) answer(m); }), find = (id: number) => items.value.find(m => m.id === id);
// Jump to the message being replied to; if it is not loaded, look back through at most a thousand messages
let flash: ReturnType<typeof setTimeout> | undefined;
async function jump(id: number) {
  for (let i = 0; i < 20 && more.value && items.value[0].id > id; i++) await older();
  const el = box.value?.querySelector(`[data-id="${id}"]`); if (!el) throw new Error(tr('That message is too far back. Please scroll up to find it.'));
  el.scrollIntoView({ block: 'center' }); hit.value = id; clearTimeout(flash); flash = setTimeout(() => { hit.value = 0; }, 1800);
}
// Pins: the newest one is shown at the top, the same for everyone
const pins = shallowRef<Pin[]>([]), pinned = computed(() => new Set(pins.value.map(x => x.id))), setPins = (v: Pin[]) => { const low = near(); pins.value = v; if (low) nextTick(bottom); };
async function pin(m: Message | Pin, on: boolean) { setPins((await api<{ pins: Pin[] }>(on ? 'PUT' : 'DELETE', `${url}/pins/${m.id}`, on ? {} : undefined)).pins); ui.toast(on ? tr('Pinned to the top') : tr('Unpinned')); }
const allPins = () => ui.open(PinsDialog, { list: () => pins.value, may: () => !closed.value, jump, unpin: (m: Pin) => pin(m, false) });
// Deleting my own message: everyone just sees "Message deleted", including where others quoted it
function erase(id: number) {
  early.value = early.value?.filter(m => m.id !== id) ?? null;
  if (reply.value?.id === id) reply.value = null;
  if (items.value.some(m => (m.id === id && !m.deleted) || (m.reply?.id === id && !m.reply.deleted))) items.value = items.value.map(m => m.id === id ? { ...m, body: '', reply: null, deleted: true } : m.reply?.id === id ? { ...m, reply: { ...m.reply, body: '', deleted: true } } : m);
}
// Reported messages: hidden at first, shown only after tapping
const veil = useVeil(), { veiled, show, hide } = veil;
// Large view: swipe left and right in chat order, including photos not sent yet. At the very start, ask the server for earlier photos (early, newest first) instead of loading pages and pages of messages
const early = shallowRef<Photo[] | null>(null), deeper = ref(false);
async function earlier() { const r = await api<Photos>('GET', `${url}/photos?before=${early.value?.at(-1)?.id ?? items.value[0].id}`); early.value = [...early.value ?? [], ...r.items]; deeper.value = r.more; }
const view = useViewer(() => [...(early.value ?? []).filter(m => m.id < items.value[0].id).reverse().map(m => chatShot(m)), ...rows.value.map(x => x.m).filter(m => m.kind === 'image' && !m.deleted && !m.gone).map((m): Shot => m.wait ? { key: 'm' + m.id, url: blobUrl(m.wait), w: m.w, h: m.h, title: tr('Photo to send') } : chatShot(m as Message))], { more: { side: -1, has: () => early.value ? deeper.value : more.value, load: earlier }, veil });
function flag(id: number, on: boolean) {
  const at = <T extends Message | Reply | Pin | null>(m: T): T => m?.id === id && !!m.flagged !== on ? { ...m, flagged: on } : m;
  if (items.value.some(m => at(m) !== m || at(m.reply) !== m.reply)) items.value = items.value.map(m => at(m.reply) === m.reply ? at(m) : { ...at(m), reply: at(m.reply) });
  if (pins.value.some(m => at(m) !== m)) pins.value = pins.value.map(at); reply.value = at(reply.value); early.value = early.value?.map(m => m.id === id ? { ...m, flagged: Number(on) } : m) ?? null;
}
// Polls: replace with the latest when someone votes, changes their vote or ends it
const polled = (id: number, poll: Poll) => { if (items.value.some(m => m.id === id && !m.deleted)) items.value = items.value.map(m => m.id === id && !m.deleted ? { ...m, poll } : m); };
const endPoll = (m: Message) => ui.confirm(tr('End this poll now?'), tr('No one will be able to vote or change their vote. The result stays in the chat.'), tr('End poll'), async () => polled(m.id, await api<Poll>('POST', `${url}/polls/${m.id}/end`)));
const remove = (m: Message) => ui.confirm(tr('Delete this message?'), eraseText(!!team), tr('Delete'), async () => { await api('DELETE', `${url}/messages/${m.id}`); erase(m.id); ui.toast(tr('Message deleted')); });
// Changes in a group: who started it, who was added, who left
function note(m: Line) {
  const v = JSON.parse(m.body), name = m.sender_id === my ? tr('You') : who(m), list = names((v.ids || []).map((id: number, i: number) => id === my ? tr('you') : session.nick(id, v.names[i])));
  return v.a === 'new' ? tr('{name} started the group and added {list}', { name, list }) : v.a === 'add' ? tr('{name} added {list}', { name, list }) : v.a === 'leave' ? tr('{name} left the group', { name }) : v.a === 'remove' ? tr('{name} removed {list}', { name, list }) : v.a === 'admin' ? tr('{name} made {list} an admin', { name, list }) : v.a === 'unadmin' ? tr('{name} removed {list} as admin', { name, list }) : v.a === 'mute' && m.sender_id === my ? tr('You were reported by {ratio}% and have been muted', { ratio: v.n }) : v.a === 'mute' ? tr('{name} was reported by {ratio}% of members and is now muted', { name, ratio: v.n }) : v.a === 'unmute' ? tr('{name} unmuted {list}', { name, list }) : v.a === 'ratio' ? tr('{name} changed the report threshold to {n}%', { name, n: v.n }) : v.name ? tr('{name} renamed the group to “{title}”', { name, title: v.name }) : tr('{name} removed the group name', { name });
}
// Everything that can be done with a message is in the "⋯" menu
const menu = shallowRef<{ id: number; anchor: HTMLElement } | null>(null), acts = (m: Line) => m.deleted || m.wait || m.kind === 'note' ? [] : [
  !closed.value && { k: 're', icon: 'reply', text: tr('Reply'), run: () => answer(m) },
  !closed.value && !m.gone && { k: 'pinit', icon: 'pin', text: pinned.value.has(m.id) ? tr('Unpin') : tr('Pin'), run: () => ui.run(pin, m, !pinned.value.has(m.id)) },
  !!m.poll && m.sender_id === my && !isOver(m.poll, now.value) && { k: 'end', icon: 'time', text: tr('End poll now'), run: () => endPoll(m) },
  m.sender_id === my && !m.flagged && { k: 'rm', icon: 'trash', text: tr('Delete'), bad: true, run: () => remove(m) },
  m.sender_id !== my && { k: 'flag', icon: 'flag', text: tr('Report'), bad: true, run: () => ui.open(ReportDialog, { m: { id: m.sender_id, name: who(m) }, msg: m.id, room: team ? undefined : p.room }) },
].filter(Boolean) as Act[];
const menuItems = computed(() => { const m = menu.value && items.value.find(x => x.id === menu.value!.id); return m ? acts(m) : []; });
function markRead() {
  const id = items.value.at(-1)?.id || 0;
  if (!id || id <= read || document.hidden || !alive) return;
  read = id; api('POST', `${url}/read`, { id }).then(session.refreshSoon, () => { read = 0; });
}
async function add(list: Message[]) {
  const seen = new Set(items.value.map(m => m.id)), fresh = list.filter(m => !seen.has(m.id));
  if (!fresh.length) return;
  const low = near();
  items.value = [...items.value, ...fresh].sort((x, y) => x.id - y.id);
  await nextTick(); if (low || fresh.some(m => m.sender_id === my)) bottom();
  markRead();
}
async function latest() {
  const r = await api<RoomData>('GET', `${url}/messages`), last = items.value.at(-1)?.id || 0; if (isCached(r) && ready.value) return;
  peer.value = r.peer; emit('peer', r.peer); setPins(r.pins || []); for (const m of r.items) if (m.deleted) erase(m.id); else { flag(m.id, !!m.flagged); if (m.poll) polled(m.id, m.poll); }
  if (!ready.value || (r.more && r.items[0].id > last)) { items.value = r.items; more.value = r.more; early.value = null; ready.value = true; await nextTick(); bottom(); markRead(); } else await add(r.items);
}
async function older() {
  const r = await api<RoomData>('GET', `${url}/messages?before=${items.value[0].id}`), h = box.value!.scrollHeight;
  items.value = [...r.items, ...items.value]; more.value = r.more;
  await nextTick(); box.value!.scrollTop += box.value!.scrollHeight - h;
}
async function start() {
  error.value = ''; try { await latest(); } catch (e) { error.value = (e as Error).message; return; }
  const to = Number(route.query.m); if (to) { router.replace({ query: {} }); ui.run(jump, to); } // Coming from the album
}
onMounted(() => { session.watchRoom(p.room, m => add([m]), setPins, erase, flag, () => ui.run(latest), polled); document.addEventListener('visibilitychange', markRead); start(); });
onBeforeUnmount(() => { alive = false; clearTimeout(flash); session.leaveRoom(p.room); document.removeEventListener('visibilitychange', markRead); });
watch(() => route.query.m, v => { if (v && ready.value) { router.replace({ query: {} }); ui.run(jump, Number(v)); } }); // "Show message" was tapped while already in this chat
watch(() => session.reconnects, () => { ui.run(latest); });
</script>

<template>
  <div v-if="error" class="empty stack"><p>{{ error }}</p><div><button type="button" class="btn" @click="start">{{ tr('Try again') }}</button></div></div>
  <template v-else>
    <div v-if="pins.length" class="pinbar"><button type="button" class="quote" :title="tr('Go to message')" @click="ui.run(jump, pins[0].id)"><Icon n="pin" /><Quote :q="pins[0]" /></button><button type="button" class="btn sm" @click="allPins">{{ tr('All {n}', { n: pins.length }) }}</button></div>
    <div ref="box" class="msgs" role="log" :aria-label="tr('Message')">
      <Btn v-if="more" class="sm" style="align-self:center;flex:none" :action="older">{{ tr('Show older messages') }}</Btn>
      <div v-if="ready && !rows.length" class="empty">{{ team ? tr('Say hello to everyone') : tr('Start your conversation') }}</div>
      <template v-for="{ m, sep, mine, you } in rows" :key="m.id">
        <div v-if="sep" class="sep">{{ sep }}</div>
        <div v-if="m.kind === 'note'" class="sep">{{ note(m) }}</div>
        <div v-else class="msg" :class="{ me: mine, you, hit: hit === m.id, pulled: pull?.id === m.id }" :data-id="m.id" :style="pull?.id === m.id ? { transform: `translateX(${pull.x}px)` } : undefined">
          <span v-if="pull?.id === m.id" class="tug" :class="{ ready: pull.ready, left: pull.x < 0 }"><Icon n="reply" /></span>
          <Avatar v-if="!mine && !dm" open :id="m.sender_id" :name="who(m)" />
          <div class="col"><div v-if="!mine && !dm" class="small mute">{{ who(m) }}</div><button v-if="m.reply && !veiled(m)" type="button" class="quote" :title="m.reply.early ? undefined : tr('Go to the original message')" :disabled="m.reply.early" @click="ui.run(jump, m.reply.id)"><Quote :q="m.reply" /></button><div v-if="m.deleted || m.gone" class="bub lost">{{ m.deleted ? tr('Message deleted') : tr('This photo has expired and was deleted automatically') }}</div><Veil v-else-if="veiled(m)" @show="show(m)" /><button v-else-if="m.kind === 'image'" type="button" class="pic" :class="{ later: m.wait }" :aria-label="tr('View larger')" @click="view('m' + m.id)"><img :src="m.wait ? blobUrl(m.wait) : `/api/image/${m.id}`" :alt="m.wait ? tr('Photo to send') : tr('Photo from {name}', { name: who(m) })" :style="fit(m)"></button><PollBox v-else-if="m.poll" :m="m as Asked" :get="() => find(m.id as number)" @poll="polled" /><div v-else class="bub" :class="{ later: m.wait }"><VoiceBubble v-if="m.kind === 'voice'" :m="m" :local="m.wait && blobUrl(m.wait)" /><Said v-else :body="m.body" /></div><button v-if="m.flagged && !m.deleted && !veiled(m)" type="button" class="unveil small" @click="hide(m)"><Icon n="flag" />{{ tr('Reported message') }} · <u>{{ tr('Hide') }}</u></button></div>
          <button v-if="m.wait" type="button" class="tag sync" :class="m.wait.state" @click="ui.open(OutboxDialog)">{{ tr(SYNC[m.wait.state]!) }}</button><div v-else class="meta"><button v-if="acts(m).length" type="button" class="dots" aria-haspopup="menu" :aria-expanded="menu?.id === m.id" :aria-label="tr('Message options')" @click="menu = menu?.id === m.id ? null : { id: m.id, anchor: $event.currentTarget as HTMLElement }"><Icon n="dots" /></button><span class="small mute num">{{ clock(m.at) }}</span></div>
        </div>
      </template>
    </div>
    <MsgMenu v-if="menuItems.length" :key="menu!.id" :anchor="menu!.anchor" :items="menuItems" @close="menu = null" />
    <p v-if="muted" class="keepbar" style="margin:8px 0" role="status">{{ team ? tr('Enough members reported you, so you can’t post in the group chat for now. Ask the owner or a member manager to lift it.') : tr('Enough people reported you, so you can’t post in this group for now. Ask the owner or an admin to lift it.') }}</p>
    <div v-else-if="peer?.blocked === 'me'" class="keepbar row between" style="margin:8px 0"><span>{{ tr('You reported this person, so neither of you can send messages now.') }}</span><button type="button" class="btn sm" @click="ui.open(ReportDialog, { m: { id: peer.id, name: session.nick(peer.id, peer.name) }, room })">{{ tr('Review') }}</button></div>
    <p v-else-if="closed" class="mute empty">{{ peer!.deleted ? tr('They deleted their account, so you can only read old messages.') : peer!.blocked ? tr('This person isn’t accepting messages from you, so you can only read old messages.') : tr('You don’t share a trip and this person hasn’t messaged you, so you can only read old messages.') }}</p>
    <Composer v-else v-model:reply="reply" :room="room" @sent="m => add([m])" />
  </template>
</template>
