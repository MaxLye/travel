<script setup lang="ts">
import { computed, watch } from 'vue';
import { frozen } from '../../shared/expense.ts';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import Icon from '../components/Icon.vue';
import PhotoStrip from '../components/PhotoStrip.vue';
import Timeline from '../components/Timeline.vue';
import { api } from '../lib/api.ts';
import { SPLIT, at, dayLabel, money, titleOf } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import ConflictDialog from './ConflictDialog.vue';
import ExpenseForm from './ExpenseForm.vue';
import TransferForm from './TransferForm.vue';
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), sync = useSync(), eid = computed(() => sync.ids.get(p.id) ?? p.id); // Added offline: gets its real id after syncing
const e = computed(() => group.data?.expenses.find(x => x.id === eid.value)), issue = computed(() => sync.stuck.find(i => i.id === e.value?.item)), g = computed(() => group.data?.group), stop = computed(() => { const d = group.data; return d && e.value && !e.value.confirm_by ? frozen(d.group, e.value.kind, d.me.owner) : ''; }); // stop: why it cannot be changed after locking
watch(e, x => { if (!x) { emit('close'); if (group.data) ui.toast(tr('This expense has been deleted')); } });
const share = (i: number) => { const x = e.value!; return x.split === 'exact' && x.currency !== g.value!.base ? tr('{a} ({b})', { a: money(x.weights[i], x.currency), b: money(x.shares[i], g.value!.base) }) : money(x.shares[i], g.value!.base); };
function edit() { const x = e.value!; emit('close'); ui.open(x.kind === 'transfer' ? TransferForm : ExpenseForm, { e: x }); }
function remove() {
  const x = e.value!, gid = group.id!; emit('close');
  ui.confirm(tr('Delete this expense?'), tr('“{title}” will be removed from the expenses. The history will still show that it was deleted.', { title: titleOf(x) }), tr('Delete'), async () => {
    const r = await sync.removeExpense(gid, x); await group.refresh().catch(() => {});
    if (r.conflict) ui.open(ConflictDialog, { id: r.it!.id! }); else if (r.queued) ui.toast(tr('Saved on this device. It will sync when you’re back online.'));
  });
}
// A repayment waiting for confirmation: the person who has to confirm accepts it or sends it back; the sender and the trip owner can withdraw it
const my = useSession().me!.user.id, ask = computed(() => { const x = e.value; if (!x?.confirm_by) return null; const over = x.confirm_by === x.payer_id; return { over, me: x.confirm_by === my, name: group.real(over ? x.users[0] : x.payer_id), who: group.real(x.confirm_by), back: x.created_by === my || !!group.data!.me.owner }; });
const put = (on: boolean) => api('PUT', `/groups/${group.id}/expenses/${e.value!.id}/confirm`, { on });
async function yes() { await put(true); await group.refresh(); ui.toast(tr('Confirmed. It now counts.')); }
function no() { const over = ask.value!.over; ui.confirm(over ? tr('Wrong amount?') : tr('Didn’t get it?'), tr('This goes back to the person who sent it and won’t count. It stays in the history.'), tr('Send back'), async () => { await put(false); emit('close'); await group.refresh(); ui.toast(tr('Sent back')); }); }
function back() { const x = e.value!; ui.confirm(tr('Take back this payment?'), tr('You can send it again afterwards. It stays in the history.'), tr('Take back'), async () => { await api('DELETE', `/groups/${group.id}/expenses/${x.id}`); emit('close'); await group.refresh(); ui.toast(tr('Taken back')); }); }
</script>

<template>
  <BaseModal help="read" v-if="e" :title="titleOf(e)" @close="emit('close')">
    <div v-if="issue" class="card warn stack"><div>{{ issue.state === 'conflict' ? tr('You and someone else changed the same thing. Choose which to keep.') : tr('Couldn’t sync: {x}', { x: issue.error! }) }}</div><div><button v-if="issue.state === 'conflict'" type="button" class="btn sm main" @click="ui.open(ConflictDialog, { id: issue.id })">{{ tr('Compare') }}</button><button v-else type="button" class="btn sm" @click="ui.run(sync.retry, issue)">{{ tr('Try again') }}</button></div></div>
    <p v-else-if="e.sync === 'wait'" class="small mute">{{ tr('Not synced yet. It will be sent when you’re back online.') }}</p>
    <div v-if="ask" class="card warn">{{ !ask.me ? tr('Waiting for {name} to confirm. It won’t count until then.', { name: ask.who }) : ask.over ? tr('{name} recorded this payment from you. It’s more than you owe, so it won’t count until you confirm.', { name: ask.name }) : tr('{name} says they’ve paid you. Confirm once you have the money. It won’t count until then.', { name: ask.name }) }}</div>
    <div class="card stack">
      <div><div style="font-size:1.75rem;font-weight:750" class="num">{{ e.amount ? money(e.amount, e.currency) : tr('Amount needed') }}</div><div v-if="e.currency !== g!.base && e.amount" class="mute small num">{{ tr('About {x}', { x: money(e.base_amount, g!.base) }) }}</div></div>
      <div>{{ e.kind === 'transfer' ? tr('{from} paid back {to}', { from: group.real(e.payer_id), to: group.real(e.users[0]) }) : tr('Paid by {name}#line', { name: group.real(e.payer_id) }) }}<div class="small mute">{{ [dayLabel(g!, e.date), at(e), e.place].filter(Boolean).join(' · ') }}</div></div>
      <div v-if="e.kind !== 'transfer'">
        <div class="small mute">{{ tr('Split by {n}', { n: e.users.length }) }} · {{ tr(SPLIT[e.split]) }}</div>
        <div v-for="(u, i) in e.users" :key="u" class="row between"><span>{{ group.real(u) }} <span v-if="group.member(u).guardian_id" class="small mute">{{ tr('Managed by {name}', { name: group.nm(group.member(u).guardian_id!) }) }}</span> <span v-if="e.split === 'ratio'" class="small mute">×{{ e.weights[i] / 100 }}</span></span><span v-if="e.amount" class="num">{{ share(i) }}</span></div>
      </div>
      <div v-if="e.note" style="white-space:pre-wrap">{{ e.note }}</div>
    </div>
    <section class="stack"><h3>{{ e.kind === 'transfer' ? tr('Photos') : tr('Receipt photos') }}</h3><PhotoStrip :e="e" /></section>
    <div v-if="ask?.me" class="two"><button type="button" class="btn bad" @click="no">{{ ask.over ? tr('Wrong amount') : tr('Didn’t get it') }}</button><Btn class="main" :action="yes">{{ ask.over ? tr('Confirm amount') : tr('I got it') }}</Btn></div>
    <button v-else-if="ask?.back" type="button" class="btn bad" @click="back">{{ tr('Take back') }}</button>
    <div v-else-if="e.may_edit" class="two"><button type="button" class="btn bad" @click="remove">{{ tr('Delete') }}</button><button type="button" class="btn main" @click="edit">{{ tr('Edit') }}</button></div>
    <p v-else-if="stop" class="small mute locked"><span><Icon n="lock" />{{ tr(stop) }}</span></p>
    <section v-if="e.id > 0" class="stack"><h3>{{ tr('Change history') }}</h3><Timeline :expense="e.id" /></section>
  </BaseModal>
</template>
