<script setup lang="ts">
import { computed } from 'vue';
import Avatar from '../components/Avatar.vue';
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
// 锁团后：自己要还的按「我已还」，等对方确认；别人要还给自己的按「已收到」；团主可以替其他人登记。两个人之间有一笔在等确认时，先处理那一笔
const asked = computed(() => x.value.expenses.filter(e => e.confirm_by)), wait = (t: Transfer) => asked.value.find(e => e.payer_id === t.from && e.users[0] === t.to);
const act = (t: Transfer) => wait(t) ? '' : !group.locked ? mine(t) ? '已还' : '' : t.to === my ? '已收到' : x.value.me.owner ? '已还' : t.from === my ? '我已还' : '';
const mine = (t: Transfer) => group.may.pay && (x.value.me.can_expenses || t.from === my || t.to === my), paidBack = computed(() => x.value.expenses.filter(e => e.kind === 'transfer' && !e.confirm_by).sort((a, b) => { const p = a.date + (a.time || ''), q = b.date + (b.time || ''); return p < q ? 1 : p > q ? -1 : 0; }));
const pend = computed(() => x.value.expenses.filter(e => e.kind === 'expense' && !e.amount).length), spent = computed(() => Object.entries(x.value.by_currency).filter(([, v]) => v)), rates = computed(() => Object.entries(x.value.group.rates));
// 每个人的总计：代管成员接在监护人下面，应收 / 未付只写在监护人那行（已含代管的）。离团的只列还有账、或名下还有代管成员的账
const bal = computed(() => new Map(x.value.balances.map(b => [b.user_id, b])));
const rows = computed(() => tree<Pick<Household, 'user_id'> & Partial<Household>>(x.value.households.filter(h => { const b = bal.value.get(h.user_id)!; return group.member(h.user_id).status === 'active' || h.wards.length || b.paid || b.owed || b.sent || b.received; }), h => h.wards!.map(u => ({ user_id: u })))
  .map(({ m: h, cls }) => ({ h, cls, m: group.member(h.user_id), b: bal.value.get(h.user_id)! })));
const parts = (b: Balance) => { const l = ([['已付 {x}', b.paid], ['应付 {x}', b.owed], ['已还 {x}', b.sent], ['收到还款 {x}', b.received]] as [string, number][]).filter(([, v]) => v).map(([t, v]) => tr(t, { x: comma(v, base.value) })); return l.length ? l : [tr('还没有花费')]; };
</script>

<template>
  <div class="stack lg">
    <p v-if="pend" class="card">{{ tr('还有 {n} 笔账目没填金额，结算结果会再变动。', { n: pend }) }}</p>
    <section v-if="asked.length" class="stack asked">
      <div><h2>{{ tr('等确认的还款') }}</h2><p class="small mute">{{ tr('确认之后才会算进结算。') }}</p></div>
      <div class="list"><button v-for="e in asked" :key="e.id" type="button" @click="ui.open(ExpenseDetail, { id: e.id })"><Avatar :id="e.payer_id" :name="group.real(e.payer_id)" /><div class="grow">{{ tr('{from} 还给 {to}', { from: group.nm(e.payer_id, true), to: group.nm(e.users[0]) }) }}<div class="num"><b>{{ money(e.amount, e.currency) }}</b></div><div class="small mute">{{ [at(e), e.photos.length && tr('{n} 张照片', { n: e.photos.length })].filter(Boolean).join(' · ') }}</div></div><span v-if="e.confirm_by === my" class="btn sm main">{{ tr('去确认') }}</span><span v-else class="tag">{{ tr('等 {name} 确认', { name: group.real(e.confirm_by!) }) }}</span></button></div>
    </section>
    <section class="stack">
      <div class="row between"><h2>{{ tr('最少转账方式') }}</h2><button v-if="group.may.pay" type="button" class="btn sm" @click="ui.open(TransferForm)">{{ tr('登记还款') }}</button></div>
      <div v-if="x.transfers.length" class="list">
        <div v-for="t in x.transfers" :key="`${t.from}-${t.to}`"><Avatar open :id="t.from" :name="group.real(t.from)" /><div class="grow"><div><b>{{ group.nm(t.from, true) }}</b> {{ tr(t.from === my ? '付给#you' : '付给') }} <b>{{ group.nm(t.to) }}</b></div><div class="num">{{ money(t.amount, base) }}</div></div><button v-if="act(t)" type="button" class="btn sm main" :aria-label="tr('登记 {from} 已还 {to}', { from: group.real(t.from), to: group.real(t.to) })" @click="ui.open(TransferForm, { pre: t })">{{ tr(act(t)) }}</button><span v-else-if="wait(t)" class="tag">{{ tr('等确认') }}</span></div>
      </div>
      <p v-if="group.locked && !x.me.owner && x.transfers.some(t => act(t))" class="small mute">{{ tr('还了钱按「我已还」，等对方确认；收到钱按「已收到」，会直接记下来。') }}</p>
      <div v-if="!x.transfers.length" class="card empty">{{ tr('全部结清，没有人需要付钱。') }}</div>
    </section>
    <section class="stack">
      <div><h2>{{ tr('每个人的总计') }}</h2><p class="small mute">{{ tr('全部换算成 {c}', { c: curName(base) }) }}</p></div>
      <div class="list totals"><div v-for="{ h, m, b, cls } in rows" :key="h.user_id" :class="cls">
        <Avatar open :id="h.user_id" :name="m.name" />
        <div class="grow"><div class="row wrap" style="gap:4px 6px"><h3>{{ m.name }}</h3><span v-if="m.is_ward" class="tag">{{ tr('代管') }}</span><span v-if="m.status !== 'active'" class="tag">{{ tr('已离团') }}</span></div><div class="small mute num parts"><span v-for="t in parts(b)" :key="t">{{ t }}</span></div></div>
        <div v-if="!m.is_ward" class="net"><b class="num" :class="{ in: h.net! > 0, out: h.net! < 0 }">{{ h.net ? `${h.net > 0 ? tr('应收') : tr('未付')} ${comma(Math.abs(h.net), base)}` : tr('结清') }}</b><div v-if="h.wards!.length" class="small mute">{{ tr('含代管 {n} 人', { n: h.wards!.length }) }}</div></div>
      </div></div>
    </section>
    <section class="card stack">
      <div class="row between"><h2>{{ tr('花费与汇率') }}</h2><button v-if="group.may.expenses" type="button" class="btn sm" @click="ui.open(GroupDialog, { g: x.group, owner: x.me.owner })">{{ tr('修改汇率') }}</button></div>
      <div v-for="[c, v] in spent" :key="c" class="row between">{{ curName(c) }}<b class="num">{{ money(v, c) }}</b></div>
      <div v-for="[c, r] in rates" :key="c" class="row between mute">{{ tr('汇率') }}<span class="num">1 {{ base }} = {{ r }} {{ c }}</span></div>
      <p v-if="!rates.length && !x.total" class="mute">{{ tr('还没有花费') }}</p>
    </section>
    <section v-if="paidBack.length" class="stack">
      <h2>{{ tr('还款记录') }}</h2>
      <div class="list"><button v-for="e in paidBack" :key="e.id" type="button" @click="ui.open(ExpenseDetail, { id: e.id })"><Avatar :id="e.payer_id" :name="group.real(e.payer_id)" /><div class="grow">{{ tr('{from} 还给 {to}', { from: group.nm(e.payer_id, true), to: group.nm(e.users[0]) }) }}<div class="small mute">{{ [at(e), e.photos.length && tr('{n} 张照片', { n: e.photos.length })].filter(Boolean).join(' · ') }}</div><span v-if="SYNC[e.sync!]" class="tag sync" :class="e.sync">{{ tr(SYNC[e.sync!]!) }}</span></div><b class="num">{{ money(e.amount, e.currency) }}</b></button></div>
    </section>
  </div>
</template>
