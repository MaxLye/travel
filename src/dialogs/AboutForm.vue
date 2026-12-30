<script setup lang="ts">
// 这趟旅程的目的与方向
import { reactive } from 'vue';
import { MAX_ABOUT } from '../../shared/plan.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
const emit = defineEmits<{ close: [] }>(), group = useGroup(), f = reactive({ about: group.data!.group.about || '' });
async function save() { await api('PUT', `/groups/${group.id}/about`, { ...f }); await group.refresh(); emit('close'); }
</script>

<template>
  <BaseModal help="plan" keep="ask" :title="tr('这趟旅程')" @close="emit('close')">
    <ActForm :action="save" :submit="tr('保存')">
      <label class="f">{{ tr('目的和大概的方向') }}<textarea v-model="f.about" name="about" rows="8" :maxlength="MAX_ABOUT" :placeholder="tr('例如：四天三夜慢慢玩，主要看大象、逛夜市。住古城里，第三天去山上，最后一天留给大家买东西。')"></textarea></label>
      <p class="small mute">{{ tr('团里的人都看得到，时间线也会留下记录。') }}</p>
    </ActForm>
  </BaseModal>
</template>
