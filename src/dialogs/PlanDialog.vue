<script setup lang="ts">
// One item of the plan: the full note, a link to the map, and editing for those who are allowed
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
watch(x, v => { if (!v) { emit('close'); if (group.data) ui.toast(tr('That item has been deleted.')); } });
const drop = () => { const { title } = x.value!; emit('close'); ui.confirm(tr('Delete “{name}”?', { name: title }), tr('It disappears from everyone’s plan and can’t be restored. The history keeps a record.'), tr('Delete'), async () => { await api('DELETE', `/groups/${gid}/plans/${p.id}`); await group.refresh(); ui.toast(tr('Deleted')); }); };
</script>

<template>
  <BaseModal v-if="x" help="plan" :title="x.title" @close="emit('close')">
    <p>{{ [x.day ? tripDay(g, x.day) : tr('No day yet'), x.day && dayText(x.day), x.time && timeText(x.time)].filter(Boolean).join(' · ') }}</p>
    <p v-if="x.note" class="said">{{ x.note }}</p>
    <RouterLink v-if="spot" class="btn main" :to="`/g/${gid}/map?spot=${spot.id}`" @click="emit('close')"><Icon n="map" />{{ tr('See “{name}” on the map', { name: spot.name }) }}</RouterLink>
    <p class="small mute">{{ x.user_id === session.me!.user.id ? tr('Added by you') : tr('Added by {name}', { name: group.real(x.user_id) }) }}</p>
    <div v-if="group.may.spots" class="two"><button type="button" class="btn bad" @click="drop">{{ tr('Delete') }}</button><button type="button" class="btn main" @click="emit('close'); ui.open(PlanForm, { plan: x })">{{ tr('Edit') }}</button></div>
  </BaseModal>
</template>
