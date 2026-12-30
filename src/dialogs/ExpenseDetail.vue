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
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), sync = useSync(), eid = computed(() => sync.ids.get(p.id) ?? p.id); // 离线新增的，同步后会换成正式编号
const e = computed(() => group.data?.expenses.find(x => x.id === eid.value)), issue = computed(() => sync.stuck.find(i => i.id === e.value?.item)), g = computed(() => group.data?.group), stop = computed(() => { const d = group.data; return d && e.value && !e.value.confirm_by ? frozen(d.group, e.value.kind, d.me.owner) : ''; }); // stop：锁团后不能动的原因
watch(e, x => { if (!x) { emit('close'); if (group.data) ui.toast(tr('这笔账目已被删除')); } });
const share = (i: number) => { const x = e.value!; return x.split === 'exact' && x.currency !== g.value!.base ? tr('{a}（{b}）', { a: money(x.weights[i], x.currency), b: money(x.shares[i], g.value!.base) }) : money(x.shares[i], g.value!.base); };
function edit() { const x = e.value!; emit('close'); ui.open(x.kind === 'transfer' ? TransferForm : ExpenseForm, { e: x }); }
function remove() {
  const x = e.value!, gid = group.id!; emit('close');
  ui.confirm(tr('删除这笔账目？'), tr('「{title}」会从账目中移除，删除记录仍会保留在时间线。', { title: titleOf(x) }), tr('删除'), async () => {
    const r = await sync.removeExpense(gid, x); await group.refresh().catch(() => {});
    if (r.conflict) ui.open(ConflictDialog, { id: r.it!.id! }); else if (r.queued) ui.toast(tr('已存在这台装置，连上网络就会自动同步'));
  });
}
// 等确认的还款：要确认的人按确认或退回，提交的人与团主可以撤回
const my = useSession().me!.user.id, ask = computed(() => { const x = e.value; if (!x?.confirm_by) return null; const over = x.confirm_by === x.payer_id; return { over, me: x.confirm_by === my, name: group.real(over ? x.users[0] : x.payer_id), who: group.real(x.confirm_by), back: x.created_by === my || !!group.data!.me.owner }; });
const put = (on: boolean) => api('PUT', `/groups/${group.id}/expenses/${e.value!.id}/confirm`, { on });
async function yes() { await put(true); await group.refresh(); ui.toast(tr('已确认，算进结算了')); }
function no() { const over = ask.value!.over; ui.confirm(over ? tr('金额不对？') : tr('没有收到？'), tr('这笔会退回给提交的人，不算进结算。时间线会留下记录。'), tr('退回'), async () => { await put(false); emit('close'); await group.refresh(); ui.toast(tr('已退回')); }); }
function back() { const x = e.value!; ui.confirm(tr('撤回这笔还款？'), tr('撤回后可以重新提交。时间线会留下记录。'), tr('撤回'), async () => { await api('DELETE', `/groups/${group.id}/expenses/${x.id}`); emit('close'); await group.refresh(); ui.toast(tr('已撤回')); }); }
</script>

<template>
  <BaseModal help="read" v-if="e" :title="titleOf(e)" @close="emit('close')">
    <div v-if="issue" class="card warn stack"><div>{{ issue.state === 'conflict' ? tr('你和别人改到同一个地方，要选用哪一边。') : tr('没有同步成功：{x}', { x: issue.error! }) }}</div><div><button v-if="issue.state === 'conflict'" type="button" class="btn sm main" @click="ui.open(ConflictDialog, { id: issue.id })">{{ tr('看两边的内容') }}</button><button v-else type="button" class="btn sm" @click="ui.run(sync.retry, issue)">{{ tr('再试一次') }}</button></div></div>
    <p v-else-if="e.sync === 'wait'" class="small mute">{{ tr('还没同步，连上网络就会自动送出。') }}</p>
    <div v-if="ask" class="card warn">{{ !ask.me ? tr('等 {name} 确认，确认后才会算进结算。', { name: ask.who }) : ask.over ? tr('{name} 记录收到你这笔还款，比你该还的多，要你确认才算数。', { name: ask.name }) : tr('{name} 说已经还给你了。收到钱再确认，确认后才会算进结算。', { name: ask.name }) }}</div>
    <div class="card stack">
      <div><div style="font-size:1.75rem;font-weight:750" class="num">{{ e.amount ? money(e.amount, e.currency) : tr('待补金额') }}</div><div v-if="e.currency !== g!.base && e.amount" class="mute small num">{{ tr('约 {x}', { x: money(e.base_amount, g!.base) }) }}</div></div>
      <div>{{ e.kind === 'transfer' ? tr('{from} 还给 {to}', { from: group.real(e.payer_id), to: group.real(e.users[0]) }) : tr('{name} 付款', { name: group.real(e.payer_id) }) }}<div class="small mute">{{ [dayLabel(g!, e.date), at(e), e.place].filter(Boolean).join(' · ') }}</div></div>
      <div v-if="e.kind !== 'transfer'">
        <div class="small mute">{{ tr('{n} 人分账', { n: e.users.length }) }} · {{ tr(SPLIT[e.split]) }}</div>
        <div v-for="(u, i) in e.users" :key="u" class="row between"><span>{{ group.real(u) }} <span v-if="group.member(u).guardian_id" class="small mute">{{ tr('{name}代管', { name: group.nm(group.member(u).guardian_id!) }) }}</span> <span v-if="e.split === 'ratio'" class="small mute">×{{ e.weights[i] / 100 }}</span></span><span v-if="e.amount" class="num">{{ share(i) }}</span></div>
      </div>
      <div v-if="e.note" style="white-space:pre-wrap">{{ e.note }}</div>
    </div>
    <section class="stack"><h3>{{ e.kind === 'transfer' ? tr('照片') : tr('收据照片') }}</h3><PhotoStrip :e="e" /></section>
    <div v-if="ask?.me" class="two"><button type="button" class="btn bad" @click="no">{{ ask.over ? tr('金额不对') : tr('没有收到') }}</button><Btn class="main" :action="yes">{{ ask.over ? tr('确认金额') : tr('确认收到') }}</Btn></div>
    <button v-else-if="ask?.back" type="button" class="btn bad" @click="back">{{ tr('撤回') }}</button>
    <div v-else-if="e.may_edit" class="two"><button type="button" class="btn bad" @click="remove">{{ tr('删除') }}</button><button type="button" class="btn main" @click="edit">{{ tr('修改') }}</button></div>
    <p v-else-if="stop" class="small mute locked"><span><Icon n="lock" />{{ tr(stop) }}</span></p>
    <section v-if="e.id > 0" class="stack"><h3>{{ tr('异动记录') }}</h3><Timeline :expense="e.id" /></section>
  </BaseModal>
</template>
