<script setup lang="ts">
// Add or edit a marked place. at: the position of a new one; spot: the one to edit
import { reactive } from 'vue';
import { KINDS } from '../../shared/place.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import type { LatLng, Spot } from '../../shared/types.ts';
const p = defineProps<{ at?: LatLng; spot?: Spot; done?: (id: number) => void }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), gid = group.id;
const f = reactive({ name: p.spot?.name || '', kind: p.spot?.kind || 'meet', note: p.spot?.note || '' });
async function save() {
  const { lat, lng } = (p.spot || p.at)!, r = await api<{ id: number }>(p.spot ? 'PUT' : 'POST', `/groups/${gid}/spots${p.spot ? '/' + p.spot.id : ''}`, { ...f, lat, lng });
  await group.refresh(); emit('close'); p.done?.(p.spot?.id || r.id);
}
</script>

<template>
  <BaseModal help="map" keep="ask" :title="spot ? tr('Edit place') : tr('Add place')" @close="emit('close')">
    <ActForm :action="save" :submit="spot ? tr('Save') : tr('Add to map')">
      <label class="f">{{ tr('Place name') }}<input v-model="f.name" name="name" required maxlength="60" :placeholder="tr('e.g. hotel, station to meet at')"></label>
      <div class="f"><span id="spotkind">{{ tr('Type') }}</span><div class="kinds" role="radiogroup" aria-labelledby="spotkind"><button v-for="([t, i], k) in KINDS" :key="k" type="button" role="radio" :aria-checked="f.kind === k" :class="{ on: f.kind === k }" @click="f.kind = k"><Icon :n="i" />{{ tr(t) }}</button></div></div>
      <label class="f">{{ tr('Note (optional)#plan') }}<textarea v-model="f.note" name="note" rows="2" maxlength="300" :placeholder="tr('e.g. 8 am at the main entrance')"></textarea></label>
      <p v-if="!spot" class="small mute">{{ tr('Everyone in the trip can see it, and the history keeps a record.') }}</p>
    </ActForm>
  </BaseModal>
</template>
