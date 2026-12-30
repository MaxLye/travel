<script setup lang="ts">
// 行程：这趟旅程的目的与方向，下面照日子列出要做的事。全团看得到，团主和有权限的人能改
import { computed } from 'vue';
import { byDay } from '../../shared/plan.ts';
import Icon from '../components/Icon.vue';
import AboutForm from '../dialogs/AboutForm.vue';
import PlanDialog from '../dialogs/PlanDialog.vue';
import PlanForm from '../dialogs/PlanForm.vue';
import { dayText, timeText, tripDay, ymd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { now } from '../lib/now.ts';
import { useGroup } from '../stores/group.ts';
import { useUi } from '../stores/ui.ts';
const group = useGroup(), ui = useUi(), g = computed(() => group.data!.group), may = computed(() => group.may.spots), plans = computed(() => g.value.plans || []), days = computed(() => byDay(g.value, plans.value)), today = computed(() => ymd(new Date(now.value)));
const spot = (id: number | null) => id === null ? undefined : g.value.spots?.find(s => s.id === id)?.name;
const span = computed(() => { const { start_date: s, end_date: e } = g.value; if (!e) return ''; return s ? tr('{a} 到 {b} · {n} 天', { a: dayText(s), b: dayText(e), n: Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1 }) : tr('{b} 回程', { b: dayText(e) }); });
</script>

<template>
  <div class="stack lg">
    <section class="card stack trip">
      <div class="row between"><h2>{{ tr('这趟旅程') }}</h2><button v-if="may && g.about" type="button" class="btn sm" @click="ui.open(AboutForm)"><Icon n="edit" />{{ tr('修改') }}</button></div>
      <p v-if="g.about" class="said">{{ g.about }}</p>
      <template v-else-if="may"><p class="mute">{{ tr('写几句这趟旅程想做什么、往哪里走，让大家心里有数。') }}</p><div><button type="button" class="btn main" @click="ui.open(AboutForm)"><Icon n="edit" />{{ tr('写旅程介绍') }}</button></div></template>
      <p v-else class="mute">{{ tr('还没有人写这趟旅程的介绍。') }}</p>
      <p v-if="span" class="small mute">{{ span }}</p>
    </section>
    <div v-if="may" style="display:contents"><button type="button" class="btn gold fab" @click="ui.open(PlanForm)"><Icon n="plus" />{{ tr('加行程') }}</button></div>
    <section v-for="{ day, list } in days" :key="day || ''" class="planday">
      <div class="day"><h2>{{ day ? [tripDay(g, day), dayText(day)].filter(Boolean).join(' · ') : tr('还没定哪一天') }}<span v-if="day === today" class="tag gold">{{ tr('今天') }}</span></h2><button v-if="may && day" type="button" class="icon" :aria-label="tr('在 {day} 加行程', { day: dayText(day) })" @click="ui.open(PlanForm, { day })"><Icon n="plus" /></button></div>
      <div v-if="list.length" class="list"><button v-for="x in list" :key="x.id" type="button" @click="ui.open(PlanDialog, { id: x.id })"><span v-if="list.some(v => v.time)" class="hour num">{{ x.time ? timeText(x.time) : '' }}</span><div class="grow"><h3>{{ x.title }}</h3><div v-if="x.note" class="small mute brief">{{ x.note }}</div><div v-if="spot(x.spot_id)" class="small mute at-spot"><Icon n="map" />{{ spot(x.spot_id) }}</div></div></button></div>
      <p v-else class="small mute none">{{ tr('还没有安排') }}</p>
    </section>
    <div v-if="!days.length" class="card empty">{{ may ? tr('还没有行程。按「加行程」，写下哪一天要做什么。') : tr('还没有行程。') }}</div>
    <p v-if="!may && group.may.edit" class="small mute">{{ tr('只有团主和管理行程与地图的人可以改。想帮忙的话，请团主在「成员」给你权限。') }}</p>
  </div>
</template>
