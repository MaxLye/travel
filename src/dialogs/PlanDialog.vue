<script setup lang="ts">
// 看行程的一项：完整的备注、到地图上看，有权限的人可以改
import { computed, watch } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { dayText, timeText, tripDay } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import PlanForm from './PlanForm.vue';
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), session = useSession(), ui = useUi(), gid = group.id, g = computed(() => group.data!.group);
const x = computed(() => group.data?.group.plans?.find(v => v.id === p.id)), spot = computed(() => g.value.spots?.find(s => s.id === x.value?.spot_id));
watch(x, v => { if (!v) { emit('close'); if (group.data) ui.toast(tr('这一项已经被删除了')); } });
const drop = () => { const { title } = x.value!; emit('close'); ui.confirm(tr('删除「{name}」？', { name: title }), tr('大家的行程里都会不见，不能恢复。时间线会留下记录。'), tr('删除'), async () => { await api('DELETE', `/groups/${gid}/plans/${p.id}`); await group.refresh(); ui.toast(tr('已删除')); }); };
</script>

<template>
  <BaseModal v-if="x" help="plan" :title="x.title" @close="emit('close')">
    <p>{{ [x.day ? tripDay(g, x.day) : tr('还没定哪一天'), x.day && dayText(x.day), x.time && timeText(x.time)].filter(Boolean).join(' · ') }}</p>
    <p v-if="x.note" class="said">{{ x.note }}</p>
    <RouterLink v-if="spot" class="btn main" :to="`/g/${gid}/map?spot=${spot.id}`" @click="emit('close')"><Icon n="map" />{{ tr('在地图上看「{name}」', { name: spot.name }) }}</RouterLink>
    <p class="small mute">{{ x.user_id === session.me!.user.id ? tr('你加的') : tr('{name} 加的', { name: group.real(x.user_id) }) }}</p>
    <div v-if="group.may.spots" class="two"><button type="button" class="btn bad" @click="drop">{{ tr('删除') }}</button><button type="button" class="btn main" @click="emit('close'); ui.open(PlanForm, { plan: x })">{{ tr('修改') }}</button></div>
  </BaseModal>
</template>
