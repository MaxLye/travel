<script setup lang="ts">
// Look at a place: open it in my maps, edit, move or delete it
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
watch(s, v => { if (!v) { emit('close'); ui.toast(tr('This place has been deleted.')); } });
const off = computed(() => places.self && metres(places.self, s.value!));
const drop = () => { const { name } = s.value!; emit('close'); ui.confirm(tr('Delete “{name}”?', { name }), tr('It disappears from everyone’s map and can’t be restored. The history keeps a record.'), tr('Delete'), async () => { await api('DELETE', `/groups/${gid}/spots/${p.id}`); await group.refresh(); ui.toast(tr('Deleted')); }); };
</script>

<template>
  <BaseModal help="map" v-if="s" :title="s.name" @close="emit('close')">
    <p class="row spothead"><Icon :n="kind[1]" />{{ tr(kind[0]) }}<template v-if="off !== null"> · {{ tr('{d} from you', { d: far(off) }) }}</template></p>
    <p v-if="s.note" class="said">{{ s.note }}</p>
    <p class="small mute">{{ s.user_id === session.me!.user.id ? tr('Added by you') : tr('Added by {name}', { name: group.real(s.user_id) }) }}</p>
    <a class="btn main" :href="MAPS[pick].open(s)" target="_blank" rel="noopener noreferrer"><Icon n="out" />{{ tr(MAPS[pick].go) }}</a>
    <div v-if="may" class="three"><button type="button" class="btn" @click="emit('close'); ui.open(SpotForm, { spot: s })">{{ tr('Edit') }}</button><button type="button" class="btn" @click="emit('close'); move(s)">{{ tr('Move') }}</button><button type="button" class="btn bad" @click="drop">{{ tr('Delete') }}</button></div>
  </BaseModal>
</template>
