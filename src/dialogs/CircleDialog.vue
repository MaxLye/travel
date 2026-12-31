<script setup lang="ts">
// Group settings: members and admins, name, notifications, report ratio, leaving
import { computed, ref, shallowRef, watch } from 'vue';
import { MIN_REPORTS, RATIOS, needed } from '../../shared/report.ts';
import ActForm from '../components/ActForm.vue';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import Extra from '../components/Extra.vue';
import Icon from '../components/Icon.vue';
import MsgMenu from '../components/MsgMenu.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { talkKeep } from '../lib/keep.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import PeopleDialog from './PeopleDialog.vue';
import ReportDialog from './ReportDialog.vue';
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), me = session.me!.user.id, url = `/circles/${p.id}`;
const c = computed(() => session.circle(p.id)), name = ref(c.value?.name || ''); watch(c, v => { if (!v) emit('close'); });
const people = computed(() => (c.value?.people || []).map(u => ({ ...u, real: u.name, owner: u.id === c.value!.owner, name: u.id === me ? tr('You') : session.nick(u.id, u.name) })));
const owner = computed(() => c.value?.owner === me), man = computed(() => owner.value || !!people.value.find(u => u.id === me)?.admin);
const voters = computed(() => people.value.length - 1), steps = computed(() => [...new Set([...RATIOS, c.value!.ratio])].sort((a, b) => a - b));
const put = async (path: string, v: unknown) => { await api('PUT', url + path, v); await session.load(); ui.toast(tr('Saved')); };
const pick = (e: Event, path: string, v: unknown, was: string | number) => { const el = e.target as HTMLSelectElement; return ui.run(async () => { try { await put(path, v); } catch (x) { el.value = String(was); throw x; } }); };
const remove = (u: { id: number; name: string }) => ui.confirm(tr('Remove {name} from the group?', { name: u.name }), tr('They won’t see this group anymore. Their earlier messages stay.'), tr('Remove#person'), async () => { await api('DELETE', `${url}/members/${u.id}`); await session.load(); });
const leave = () => ui.confirm(tr('Leave this group?'), people.value.length > 1 ? tr('You won’t see the messages here. If you’re added again, you’ll only see new ones.') : tr('You’re the last one here. Leaving also deletes the photos and voice messages.'), tr('Leave group'), async () => { await api('DELETE', `${url}/members/${me}`); await session.load(); });
// What can be done with each person is in the "⋯" menu
const menu = shallowRef<{ id: number; anchor: HTMLElement } | null>(null), acts = (u: typeof people.value[number]) => u.id === me ? [] : [
  owner.value && { k: 'admin', icon: 'key', text: u.admin ? tr('Remove as admin') : tr('Make admin'), run: () => ui.run(put, `/members/${u.id}`, { admin: !u.admin }) },
  { k: 'flag', icon: 'flag', text: u.muted ? man.value ? tr('Review mute') : tr('View mute') : tr('Report'), bad: !u.muted, run: () => ui.open(ReportDialog, { m: { id: u.id, name: u.name }, room: `s:${p.id}` }) },
  (owner.value || (man.value && !u.owner && !u.admin)) && { k: 'out', icon: 'x', text: tr('Remove from group'), bad: true, run: () => remove(u) },
].filter(x => !!x);
const menuItems = computed(() => { const u = menu.value && people.value.find(x => x.id === menu.value!.id); return u ? acts(u) : []; });
</script>

<template>
  <BaseModal help="talk" v-if="c" :title="session.titleOf(c)" @close="emit('close')">
    <section class="stack"><div class="row between"><h3>{{ tr('{n} person || {n} people', { n: people.length }) }}</h3><button v-if="man" type="button" class="btn sm" @click="ui.open(PeopleDialog, { id })">{{ tr('Add people') }}</button></div>
      <div class="list"><div v-for="u in people" :key="u.id" class="mate"><Avatar open :id="u.id" :name="u.id === me ? u.real : u.name" /><div class="grow row wrap" style="gap:4px 6px"><span>{{ u.name }}</span><span v-if="u.owner" class="tag gold">{{ tr('Owner') }}</span><span v-else-if="u.admin" class="tag">{{ tr('Admin') }}</span><span v-if="u.muted" class="tag muted">{{ tr('Muted') }}</span></div><button v-if="u.id !== me" type="button" class="icon" aria-haspopup="menu" :aria-expanded="menu?.id === u.id" :aria-label="tr('Options for {name}', { name: u.name })" @click="menu = menu?.id === u.id ? null : { id: u.id, anchor: $event.currentTarget as HTMLElement }"><Icon n="dots" /></button></div></div>
      <MsgMenu v-if="menuItems.length" :key="menu!.id" :anchor="menu!.anchor" :items="menuItems" :label="tr('Member options')" @close="menu = null" />
      <p class="small mute">{{ tr('The owner and admins can add or remove people, rename the group and lift mutes. If the owner leaves, an admin takes over, or whoever joined first if there are no admins.') }}</p></section>
    <div v-if="man" class="card"><ActForm :action="() => put('', { name })" :submit="tr('Save')"><label class="f">{{ tr('Group name') }}<input v-model="name" maxlength="40" :placeholder="tr('Leave empty to show everyone’s names')"></label></ActForm></div>
    <div class="card"><label class="f">{{ tr('Notifications for this group') }}<select name="chat" :value="c.notify" @change="pick($event, '/notify', { chat: ($event.target as HTMLSelectElement).value }, c.notify)"><option value="all">{{ tr('All messages') }}</option><option value="mention">{{ tr('Only when I’m mentioned or @everyone') }}</option><option value="off">{{ tr('Off#all') }}</option></select></label></div>
    <div class="card">
      <h3>{{ tr('Reports and muting') }}</h3>
      <label v-if="owner" class="f">{{ tr('Share of people needed for a report to count') }}<select name="ratio" :value="c.ratio" @change="pick($event, '', { ratio: Number(($event.target as HTMLSelectElement).value) }, c.ratio)"><option v-for="r in steps" :key="r" :value="r">{{ r }}%</option></select></label>
      <p v-else>{{ tr('Reports count at {n}% (set by the group owner)', { n: c.ratio }) }}</p>
      <p class="small mute" style="margin-top:8px">{{ voters >= MIN_REPORTS ? tr('With the current number of people, {need} reports against the same person mute them in this group until the owner or an admin lifts it. Reported messages are hidden at the same time.', { need: needed(c.ratio, voters) }) : tr('Too few people. A group needs at least 3 to report someone.') }}</p>
    </div>
    <p class="small mute">{{ talkKeep() }}</p>
    <Extra at="settings" />
    <button type="button" class="btn bad" @click="leave">{{ tr('Leave group') }}</button>
  </BaseModal>
</template>
