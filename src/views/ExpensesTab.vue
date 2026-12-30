<script setup lang="ts">
import { computed } from 'vue';
import Avatar from '../components/Avatar.vue';
import Icon from '../components/Icon.vue';
import { tr } from '../lib/i18n.ts';
import ExpenseDetail from '../dialogs/ExpenseDetail.vue';
import ExpenseForm from '../dialogs/ExpenseForm.vue';
import { SYNC, dayLabel, dayText, money, names } from '../lib/format.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { ExpenseView } from '../../shared/types.ts';
const group = useGroup(), ui = useUi(), session = useSession(), g = computed(() => group.data!.group), b = computed(() => group.data!.households.find(x => x.user_id === session.me!.user.id)!);
const days = computed(() => { const m = new Map<string, ExpenseView[]>(); for (const e of group.data!.expenses) if (e.kind === 'expense') m.has(e.date) ? m.get(e.date)!.push(e) : m.set(e.date, [e]); return [...m].map(([d, list]) => ({ d, list, sum: list.reduce((s, e) => s + e.base_amount, 0) })); });
const sums = computed<[string, number][]>(() => [[tr('我付了'), b.value.paid], [b.value.wards.length ? tr('我的份额（含{list}）', { list: names(b.value.wards.map(group.real)) }) : tr('我的份额'), b.value.owed], [tr('全团花费'), group.data!.total]]);
const sub = (e: ExpenseView) => [e.place, tr('{name}付款', { name: group.nm(e.payer_id) }), tr('{n} 人分', { n: e.users.length }), e.photos.length && tr('{n} 张照片', { n: e.photos.length })].filter(Boolean).join(' · ');
</script>

<template>
  <div class="stack lg">
    <section class="sum">
      <div><div>{{ tr(b.net > 0 ? '你应收回' : b.net < 0 ? '你还要付' : '你目前已结清') }}</div><div class="big num">{{ money(Math.abs(b.net), g.base) }}</div></div>
      <div class="row wrap"><div v-for="[t, v] in sums" :key="t"><div class="small">{{ t }}</div><b class="num">{{ money(v, g.base) }}</b></div></div>
    </section>
    <div v-if="group.may.edit" style="display:contents"><button type="button" class="btn gold fab" @click="ui.open(ExpenseForm)"><Icon n="plus" />{{ tr('加一笔') }}</button></div>
    <section v-for="{ d, list, sum } in days" :key="d">
      <div class="day"><h2>{{ dayLabel(g, d) ? `${dayLabel(g, d)} · ${dayText(d)}` : dayText(d) }}</h2><span class="num small mute">{{ money(sum, g.base) }}</span></div>
      <div class="list">
        <button v-for="e in list" :key="e.id" type="button" @click="ui.open(ExpenseDetail, { id: e.id })">
          <Avatar :id="e.payer_id" :name="group.real(e.payer_id)" /><div class="grow"><h3>{{ e.title }}</h3><div class="small mute">{{ sub(e) }}</div></div>
          <div style="text-align:right"><b v-if="e.amount" class="num">{{ money(e.amount, e.currency) }}</b><span v-else class="tag gold">{{ tr('待补金额') }}</span><div v-if="SYNC[e.sync!]"><span class="tag sync" :class="e.sync">{{ tr(SYNC[e.sync!]!) }}</span></div><div class="small mute num">{{ !e.amount ? '' : e.my_share == null ? tr('没有我的份') : tr('我的 {x}', { x: money(e.my_share, g.base) }) }}</div></div>
        </button>
      </div>
    </section>
    <div v-if="!days.length" class="card empty">{{ !group.may.edit ? tr('还没有花费') : tr('还没有账目。把你付过的第一笔加进来吧。') }}</div>
  </div>
</template>
