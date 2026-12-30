<script setup lang="ts">
// 看一个地点：用自己选的地图打开、修改、移动、删除
import { computed, watch } from 'vue';
import { KINDS, metres } from '../../shared/place.ts';
import { MAPS } from '../../shared/maps.ts';
import BaseModal from '../components/BaseModal.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useMaps } from '../lib/maps.ts';
import { far } from '../lib/now.ts';
import { useGroup } from '../stores/group.ts';
import { usePlaces } from '../stores/places.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import SpotForm from './SpotForm.vue';
import type { Spot } from '../../shared/types.ts';
const p = defineProps<{ id: number; move: (s: Spot) => unknown }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), places = usePlaces(), session = useSession(), ui = useUi(), gid = group.id, { pick } = useMaps();
const s = computed(() => group.data?.group.spots?.find(x => x.id === p.id)), may = computed(() => group.may.spots), kind = computed(() => KINDS[s.value!.kind] || KINDS.other);
watch(s, v => { if (!v) { emit('close'); ui.toast(tr('这个地点已经被删除了')); } });
const off = computed(() => places.self && metres(places.self, s.value!));
const drop = () => { const { name } = s.value!; emit('close'); ui.confirm(tr('删除「{name}」？', { name }), tr('大家的地图上都会不见，不能恢复。时间线会留下记录。'), tr('删除'), async () => { await api('DELETE', `/groups/${gid}/spots/${p.id}`); await group.refresh(); ui.toast(tr('已删除')); }); };
</script>

<template>
  <BaseModal help="map" v-if="s" :title="s.name" @close="emit('close')">
    <p class="row spothead"><Icon :n="kind[1]" />{{ tr(kind[0]) }}<template v-if="off !== null"> · {{ tr('离你 {d}', { d: far(off) }) }}</template></p>
    <p v-if="s.note" class="said">{{ s.note }}</p>
    <p class="small mute">{{ s.user_id === session.me!.user.id ? tr('你加的') : tr('{name} 加的', { name: group.real(s.user_id) }) }}</p>
    <a class="btn main" :href="MAPS[pick].open(s)" target="_blank" rel="noopener noreferrer"><Icon n="out" />{{ tr(MAPS[pick].go) }}</a>
    <div v-if="may" class="three"><button type="button" class="btn" @click="emit('close'); ui.open(SpotForm, { spot: s })">{{ tr('修改') }}</button><button type="button" class="btn" @click="emit('close'); move(s)">{{ tr('移动位置') }}</button><button type="button" class="btn bad" @click="drop">{{ tr('删除') }}</button></div>
  </BaseModal>
</template>
