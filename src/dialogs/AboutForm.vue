<script setup lang="ts">
// What the trip is about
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
  <BaseModal help="plan" keep="ask" :title="tr('About this trip')" @close="emit('close')">
    <ActForm :action="save" :submit="tr('Save')">
      <label class="f">{{ tr('What it’s for and roughly where you’re headed') }}<textarea v-model="f.about" name="about" rows="8" :maxlength="MAX_ABOUT" :placeholder="tr('e.g. Four slow days, mainly for elephants and night markets. We stay in the old town, head up the mountain on day 3 and keep the last day for shopping.')"></textarea></label>
      <p class="small mute">{{ tr('Everyone in the trip can see it, and the history keeps a record.') }}</p>
    </ActForm>
  </BaseModal>
</template>
