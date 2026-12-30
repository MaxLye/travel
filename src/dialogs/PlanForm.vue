<script setup lang="ts">
// 新增或修改行程的一项。day：从那一天的「＋」打开；plan：要修改的那一项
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
// 行程的日期定了就直接选哪一天；日期还没定，或行程超过 31 天，就自己填日期
const days = computed(() => { const l = tripDays(g.value); return l.length && f.day && !l.includes(f.day) ? [...l, f.day].sort() : l; });
async function save() {
  await api(p.plan ? 'PUT' : 'POST', `/groups/${gid}/plans${p.plan ? '/' + p.plan.id : ''}`, { ...f, day: f.day || null, time: f.time || null, spot_id: f.spot_id === '' ? null : f.spot_id });
  await group.refresh(); emit('close');
}
</script>

<template>
  <BaseModal help="plan" keep="ask" :title="plan ? tr('修改行程') : tr('加行程')" @close="emit('close')">
    <ActForm :action="save" :submit="plan ? tr('保存') : tr('加入')">
      <label class="f">{{ tr('要做什么') }}<input v-model="f.title" name="title" required :maxlength="MAX_TITLE" autocomplete="off" :placeholder="tr('例如：去大象营、搭 10 点的飞机')"></label>
      <div class="two"><label class="f">{{ tr('哪一天') }}<select v-if="days.length" v-model="f.day" name="day"><option value="">{{ tr('还没定') }}</option><option v-for="d in days" :key="d" :value="d">{{ [tripDay(g, d), dayText(d)].filter(Boolean).join(' · ') }}</option></select><input v-else v-model="f.day" name="day" type="date"></label><label class="f">{{ tr('几点（选填）') }}<input v-model="f.time" name="time" type="time"></label></div>
      <label v-if="g.spots?.length" class="f">{{ tr('地图上的地点（选填）') }}<select v-model="f.spot_id" name="spot"><option value="">{{ tr('不选') }}</option><option v-for="s in g.spots" :key="s.id" :value="s.id">{{ s.name }}</option></select></label>
      <label class="f">{{ tr('备注（选填）') }}<textarea v-model="f.note" name="note" rows="3" :maxlength="MAX_NOTE" :placeholder="tr('例如：带泳衣和毛巾，中午在里面吃')"></textarea></label>
    </ActForm>
  </BaseModal>
</template>
