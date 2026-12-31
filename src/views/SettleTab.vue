<script setup lang="ts">
import { computed } from 'vue';
import Avatar from '../components/Avatar.vue';
import Extra from '../components/Extra.vue';
import { tr } from '../lib/i18n.ts';
import ExpenseDetail from '../dialogs/ExpenseDetail.vue';
import GroupDialog from '../dialogs/GroupDialog.vue';
import TransferForm from '../dialogs/TransferForm.vue';
import { SYNC, at, comma, curName, money, tree } from '../lib/format.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Balance, Household, Transfer } from '../../shared/types.ts';
const group = useGroup(), ui = useUi(), my = useSession().me!.user.id, x = computed(() => group.data!), base = computed(() => x.value.group.base);
// After locking: for what I owe, press "I paid" and the other person confirms; for what I am owed, press "Received"; the owner can record for others. While one is waiting between two people, deal with it first
const asked = computed(() => x.value.expenses.filter(e => e.confirm_by)), wait = (t: Transfer) => asked.value.find(e => e.payer_id === t.from && e.users[0] === t.to);
const act = (t: Transfer) => wait(t) ? '' : !group.locked ? mine(t) ? 'Paid' : '' : t.to === my ? 'Got it' : x.value.me.owner ? 'Paid' : t.from === my ? 'I paid#back' : '';
const mine = (t: Transfer) => group.may.pay && (x.value.me.can_expenses || t.from === my || t.to === my), paidBack = computed(() => x.value.expenses.filter(e => e.kind === 'transfer' && !e.confirm_by).sort((a, b) => { const p = a.date + (a.time || ''), q = b.date + (b.time || ''); return p < q ? 1 : p > q ? -1 : 0; }));
const pend = computed(() => x.value.expenses.filter(e => e.kind === 'expense' && !e.amount).length), spent = computed(() => Object.entries(x.value.by_currency).filter(([, v]) => v)), rates = computed(() => Object.entries(x.value.group.rates));
// Totals per person: managed members come after their guardian, and what is owed is only on the guardian's row (including theirs). People who left are listed only if they still have expenses or look after someone who does
const bal = computed(() => new Map(x.value.balances.map(b => [b.user_id, b])));
const rows = computed(() => tree<Pick<Household, 'user_id'> & Partial<Household>>(x.value.households.filter(h => { const b = bal.value.get(h.user_id)!; return group.member(h.user_id).status === 'active' || h.wards.length || b.paid || b.owed || b.sent || b.received; }), h => h.wards!.map(u => ({ user_id: u })))
  .map(({ m: h, cls }) => ({ h, cls, m: group.member(h.user_id), b: bal.value.get(h.user_id)! })));
const parts = (b: Balance) => { const l = ([['Paid {x}', b.paid], ['Share {x}', b.owed], ['Repaid {x}', b.sent], ['Received {x}', b.received]] as [string, number][]).filter(([, v]) => v).map(([t, v]) => tr(t, { x: comma(v, base.value) })); return l.length ? l : [tr('Nothing spent yet')]; };
</script>

<template>
  <div class="stack lg">
    <p v-if="pend" class="card">{{ tr('{n} expense still needs an amount, so these results may change. || {n} expenses still need an amount, so these results may change.', { n: pend }) }}</p>
    <section v-if="asked.length" class="stack asked">
      <div><h2>{{ tr('Waiting to be confirmed') }}</h2><p class="small mute">{{ tr('These don’t count until they’re confirmed.') }}</p></div>
      <div class="list"><button v-for="e in asked" :key="e.id" type="button" @click="ui.open(ExpenseDetail, { id: e.id })"><Avatar :id="e.payer_id" :name="group.real(e.payer_id)" /><div class="grow">{{ tr('{from} paid back {to}', { from: group.nm(e.payer_id, true), to: group.nm(e.users[0]) }) }}<div class="num"><b>{{ money(e.amount, e.currency) }}</b></div><div class="small mute">{{ [at(e), e.photos.length && tr('{n} photo || {n} photos', { n: e.photos.length })].filter(Boolean).join(' · ') }}</div></div><span v-if="e.confirm_by === my" class="btn sm main">{{ tr('Review#confirm') }}</span><span v-else class="tag">{{ tr('Waiting for {name}', { name: group.real(e.confirm_by!) }) }}</span></button></div>
    </section>
    <section class="stack">
      <div class="row between"><h2>{{ tr('Fewest payments') }}</h2><button v-if="group.may.pay" type="button" class="btn sm" @click="ui.open(TransferForm)">{{ tr('Record a payment') }}</button></div>
      <div v-if="x.transfers.length" class="list">
        <div v-for="t in x.transfers" :key="`${t.from}-${t.to}`"><Avatar open :id="t.from" :name="group.real(t.from)" /><div class="grow"><div><b>{{ group.nm(t.from, true) }}</b> {{ tr(t.from === my ? 'pay' : 'pays') }} <b>{{ group.nm(t.to) }}</b></div><div class="num">{{ money(t.amount, base) }}</div></div><button v-if="act(t)" type="button" class="btn sm main" :aria-label="tr('Record that {from} paid {to}', { from: group.real(t.from), to: group.real(t.to) })" @click="ui.open(TransferForm, { pre: t })">{{ tr(act(t)) }}</button><span v-else-if="wait(t)" class="tag">{{ tr('Waiting#confirm') }}</span></div>
      </div>
      <p v-if="group.locked && !x.me.owner && x.transfers.some(t => act(t))" class="small mute">{{ tr('Paid someone? Press “I paid” and they’ll confirm. Got money? Press “Got it” and it’s recorded right away.') }}</p>
      <div v-if="!x.transfers.length" class="card empty">{{ tr('All settled. Nobody needs to pay.') }}</div>
    </section>
    <Extra at="settle" :n="1" :empty="!x.expenses.length" />
    <section class="stack">
      <div><h2>{{ tr('Totals per person') }}</h2><p class="small mute">{{ tr('Everything converted to {c}', { c: curName(base) }) }}</p></div>
      <div class="list totals"><div v-for="{ h, m, b, cls } in rows" :key="h.user_id" :class="cls">
        <Avatar open :id="h.user_id" :name="m.name" />
        <div class="grow"><div class="row wrap" style="gap:4px 6px"><h3>{{ m.name }}</h3><span v-if="m.is_ward" class="tag">{{ tr('Managed') }}</span><span v-if="m.status !== 'active'" class="tag">{{ tr('Left the trip') }}</span></div><div class="small mute num parts"><span v-for="t in parts(b)" :key="t">{{ t }}</span></div></div>
        <div v-if="!m.is_ward" class="net"><b class="num" :class="{ in: h.net! > 0, out: h.net! < 0 }">{{ h.net ? `${h.net > 0 ? tr('Gets back') : tr('Owes')} ${comma(Math.abs(h.net), base)}` : tr('Settled') }}</b><div v-if="h.wards!.length" class="small mute">{{ tr('incl. {n} managed', { n: h.wards!.length }) }}</div></div>
      </div></div>
    </section>
    <Extra at="settle" :n="2" :empty="!x.expenses.length" />
    <section class="card stack">
      <div class="row between"><h2>{{ tr('Spending and rates') }}</h2><button v-if="group.may.expenses" type="button" class="btn sm" @click="ui.open(GroupDialog, { g: x.group, owner: x.me.owner })">{{ tr('Edit rates') }}</button></div>
      <div v-for="[c, v] in spent" :key="c" class="row between">{{ curName(c) }}<b class="num">{{ money(v, c) }}</b></div>
      <div v-for="[c, r] in rates" :key="c" class="row between mute">{{ tr('Exchange rate') }}<span class="num">1 {{ base }} = {{ r }} {{ c }}</span></div>
      <p v-if="!rates.length && !x.total" class="mute">{{ tr('Nothing spent yet') }}</p>
    </section>
    <Extra v-if="paidBack.length" at="settle" :n="3" :empty="false" />
    <section v-if="paidBack.length" class="stack">
      <h2>{{ tr('Repayments') }}</h2>
      <div class="list"><button v-for="e in paidBack" :key="e.id" type="button" @click="ui.open(ExpenseDetail, { id: e.id })"><Avatar :id="e.payer_id" :name="group.real(e.payer_id)" /><div class="grow">{{ tr('{from} paid back {to}', { from: group.nm(e.payer_id, true), to: group.nm(e.users[0]) }) }}<div class="small mute">{{ [at(e), e.photos.length && tr('{n} photo || {n} photos', { n: e.photos.length })].filter(Boolean).join(' · ') }}</div><span v-if="SYNC[e.sync!]" class="tag sync" :class="e.sync">{{ tr(SYNC[e.sync!]!) }}</span></div><b class="num">{{ money(e.amount, e.currency) }}</b></button></div>
    </section>
  </div>
</template>
