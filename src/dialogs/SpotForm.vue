<script setup lang="ts">
// 新增或修改团标的地点。at：新地点的位置；spot：要修改的那个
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
  <BaseModal help="map" keep="ask" :title="spot ? tr('修改地点') : tr('加地点')" @close="emit('close')">
    <ActForm :action="save" :submit="spot ? tr('保存') : tr('加到地图上')">
      <label class="f">{{ tr('地点名称') }}<input v-model="f.name" name="name" required maxlength="60" :placeholder="tr('例如：酒店、集合的车站')"></label>
      <div class="f"><span id="spotkind">{{ tr('类型') }}</span><div class="kinds" role="radiogroup" aria-labelledby="spotkind"><button v-for="([t, i], k) in KINDS" :key="k" type="button" role="radio" :aria-checked="f.kind === k" :class="{ on: f.kind === k }" @click="f.kind = k"><Icon :n="i" />{{ tr(t) }}</button></div></div>
      <label class="f">{{ tr('备注（选填）') }}<textarea v-model="f.note" name="note" rows="2" maxlength="300" :placeholder="tr('例如：早上 8 点在大门口')"></textarea></label>
      <p v-if="!spot" class="small mute">{{ tr('团里的人都看得到，时间线也会留下记录。') }}</p>
    </ActForm>
  </BaseModal>
</template>
