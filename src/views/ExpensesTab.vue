<script setup lang="ts">
import { computed } from 'vue';
import Avatar from '../components/Avatar.vue';
import Extra from '../components/Extra.vue';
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
const sums = computed<[string, number][]>(() => [[tr('I paid'), b.value.paid], [b.value.wards.length ? tr('My share (incl. {list})', { list: names(b.value.wards.map(group.real)) }) : tr('My share'), b.value.owed], [tr('Trip total'), group.data!.total]]);
const sub = (e: ExpenseView) => [e.place, tr('Paid by {name}', { name: group.nm(e.payer_id) }), tr('split by {n}', { n: e.users.length }), e.photos.length && tr('{n} photo || {n} photos', { n: e.photos.length })].filter(Boolean).join(' · ');
</script>

<template>
  <div class="stack lg">
    <section class="sum">
      <div><div>{{ tr(b.net > 0 ? 'You get back' : b.net < 0 ? 'You owe' : 'You’re all settled') }}</div><div class="big num">{{ money(Math.abs(b.net), g.base) }}</div></div>
      <div class="row wrap"><div v-for="[t, v] in sums" :key="t"><div class="small">{{ t }}</div><b class="num">{{ money(v, g.base) }}</b></div></div>
    </section>
    <div v-if="group.may.edit" style="display:contents"><button type="button" class="btn gold fab" @click="ui.open(ExpenseForm)"><Icon n="plus" />{{ tr('Add') }}</button></div>
    <template v-for="({ d, list, sum }, i) in days" :key="d"><Extra at="day" :i="i" :sizes="days.map(x => x.list.length)" /><section>
      <div class="day"><h2>{{ dayLabel(g, d) ? `${dayLabel(g, d)} · ${dayText(d)}` : dayText(d) }}</h2><span class="num small mute">{{ money(sum, g.base) }}</span></div>
      <div class="list">
        <button v-for="e in list" :key="e.id" type="button" @click="ui.open(ExpenseDetail, { id: e.id })">
          <Avatar :id="e.payer_id" :name="group.real(e.payer_id)" /><div class="grow"><h3>{{ e.title }}</h3><div class="small mute">{{ sub(e) }}</div></div>
          <div style="text-align:right"><b v-if="e.amount" class="num">{{ money(e.amount, e.currency) }}</b><span v-else class="tag gold">{{ tr('Amount needed') }}</span><div v-if="SYNC[e.sync!]"><span class="tag sync" :class="e.sync">{{ tr(SYNC[e.sync!]!) }}</span></div><div class="small mute num">{{ !e.amount ? '' : e.my_share == null ? tr('Not included') : tr('Mine {x}', { x: money(e.my_share, g.base) }) }}</div></div>
        </button>
      </div>
    </section></template>
    <div v-if="!days.length" class="card empty">{{ !group.may.edit ? tr('Nothing spent yet') : tr('No expenses yet. Add the first one you paid for.') }}</div>
  </div>
</template>
