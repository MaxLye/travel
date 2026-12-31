<script setup lang="ts">
// Add or edit an item of the plan. day: opened from the "+" of that day; plan: the item to edit
import { computed, reactive } from 'vue';
import { MAX_NOTE, MAX_TITLE, tripDays } from '../../shared/plan.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { dayText, tripDay } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import type { PlanItem } from '../../shared/types.ts';
const p = defineProps<{ day?: string; plan?: PlanItem }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), gid = group.id, g = computed(() => group.data!.group);
const f = reactive({ title: p.plan?.title || '', day: p.plan?.day || p.day || '', time: p.plan?.time || '', note: p.plan?.note || '', spot_id: p.plan?.spot_id ?? '' });
// If the trip has dates, choose the day from a list; if not, or if it is longer than 31 days, enter a date
const days = computed(() => { const l = tripDays(g.value); return l.length && f.day && !l.includes(f.day) ? [...l, f.day].sort() : l; });
async function save() {
  await api(p.plan ? 'PUT' : 'POST', `/groups/${gid}/plans${p.plan ? '/' + p.plan.id : ''}`, { ...f, day: f.day || null, time: f.time || null, spot_id: f.spot_id === '' ? null : f.spot_id });
  await group.refresh(); emit('close');
}
</script>

<template>
  <BaseModal help="plan" keep="ask" :title="plan ? tr('Edit plan item') : tr('Add to plan')" @close="emit('close')">
    <ActForm :action="save" :submit="plan ? tr('Save') : tr('Join')">
      <label class="f">{{ tr('What’s happening') }}<input v-model="f.title" name="title" required :maxlength="MAX_TITLE" autocomplete="off" :placeholder="tr('e.g. Elephant camp, 10:00 flight')"></label>
      <div class="two"><label class="f">{{ tr('Day') }}<select v-if="days.length" v-model="f.day" name="day"><option value="">{{ tr('Not set yet') }}</option><option v-for="d in days" :key="d" :value="d">{{ [tripDay(g, d), dayText(d)].filter(Boolean).join(' · ') }}</option></select><input v-else v-model="f.day" name="day" type="date"></label><label class="f">{{ tr('Time (optional)') }}<input v-model="f.time" name="time" type="time"></label></div>
      <label v-if="g.spots?.length" class="f">{{ tr('Place on the map (optional)') }}<select v-model="f.spot_id" name="spot"><option value="">{{ tr('None#pick') }}</option><option v-for="s in g.spots" :key="s.id" :value="s.id">{{ s.name }}</option></select></label>
      <label class="f">{{ tr('Note (optional)#plan') }}<textarea v-model="f.note" name="note" rows="3" :maxlength="MAX_NOTE" :placeholder="tr('e.g. Bring swimwear and a towel. Lunch is there.')"></textarea></label>
    </ActForm>
  </BaseModal>
</template>
