<script setup lang="ts">
// Plan: what the trip is about, then what to do day by day. Everyone in the trip can see it; the owner and those with permission can edit it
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
const span = computed(() => { const { start_date: s, end_date: e } = g.value; if (!e) return ''; return s ? tr('{a} to {b} · {n} days', { a: dayText(s), b: dayText(e), n: Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1 }) : tr('Back on {b}', { b: dayText(e) }); });
</script>

<template>
  <div class="stack lg">
    <section class="card stack trip">
      <div class="row between"><h2>{{ tr('About this trip') }}</h2><button v-if="may && g.about" type="button" class="btn sm" @click="ui.open(AboutForm)"><Icon n="edit" />{{ tr('Edit') }}</button></div>
      <p v-if="g.about" class="said">{{ g.about }}</p>
      <template v-else-if="may"><p class="mute">{{ tr('Say in a few lines what this trip is for and where you’re headed, so everyone knows what to expect.') }}</p><div><button type="button" class="btn main" @click="ui.open(AboutForm)"><Icon n="edit" />{{ tr('Write an intro') }}</button></div></template>
      <p v-else class="mute">{{ tr('No one has written an intro for this trip yet.') }}</p>
      <p v-if="span" class="small mute">{{ span }}</p>
    </section>
    <div v-if="may" style="display:contents"><button type="button" class="btn gold fab" @click="ui.open(PlanForm)"><Icon n="plus" />{{ tr('Add to plan') }}</button></div>
    <section v-for="{ day, list } in days" :key="day || ''" class="planday">
      <div class="day"><h2>{{ day ? [tripDay(g, day), dayText(day)].filter(Boolean).join(' · ') : tr('No day yet') }}<span v-if="day === today" class="tag gold">{{ tr('Today') }}</span></h2><button v-if="may && day" type="button" class="icon" :aria-label="tr('Add to {day}', { day: dayText(day) })" @click="ui.open(PlanForm, { day })"><Icon n="plus" /></button></div>
      <div v-if="list.length" class="list"><button v-for="x in list" :key="x.id" type="button" @click="ui.open(PlanDialog, { id: x.id })"><span v-if="list.some(v => v.time)" class="hour num">{{ x.time ? timeText(x.time) : '' }}</span><div class="grow"><h3>{{ x.title }}</h3><div v-if="x.note" class="small mute brief">{{ x.note }}</div><div v-if="spot(x.spot_id)" class="small mute at-spot"><Icon n="map" />{{ spot(x.spot_id) }}</div></div></button></div>
      <p v-else class="small mute none">{{ tr('Nothing planned yet') }}</p>
    </section>
    <div v-if="!days.length" class="card empty">{{ may ? tr('No plan yet. Tap “Add to plan” and write down what happens on which day.') : tr('No plan yet.') }}</div>
    <p v-if="!may && group.may.edit" class="small mute">{{ tr('Only the owner and plan managers can edit this. To help out, ask the owner for permission under Members.') }}</p>
  </div>
</template>
