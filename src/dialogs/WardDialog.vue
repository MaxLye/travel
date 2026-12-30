<script setup lang="ts">
import { reactive } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Member } from '../../shared/types.ts';
const p = defineProps<{ m?: Pick<Member, 'id' | 'name' | 'own' | 'guardian_id'> }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi();
const f = reactive({ name: p.m?.own || p.m?.name || '', guardian_id: p.m?.guardian_id || useSession().me!.user.id });
async function save() { await api(p.m ? 'PUT' : 'POST', `/groups/${group.id}/wards${p.m ? '/' + p.m.id : ''}`, { ...f }); await group.refresh().catch(() => {}); emit('close'); ui.toast(tr('Saved')); }
</script>

<template>
  <BaseModal help="invite" keep="ask" :title="m ? tr('Edit managed member') : tr('Add managed member')" @close="emit('close')">
    <ActForm :action="save" :submit="tr('Save')">
      <p class="mute">{{ tr('For someone without a phone or who doesn’t pay for themselves, such as a child. They still count as a share, and their guardian pays for them.') }}</p>
      <label class="f">{{ tr('Name') }}<input v-model="f.name" required maxlength="40"></label>
      <label class="f">{{ tr('Guardian') }}<select v-model="f.guardian_id"><option v-for="x in group.members.filter(y => y.status === 'active' && !y.is_ward)" :key="x.id" :value="x.id">{{ x.name }}</option></select></label>
      <p v-if="m" class="small mute">{{ tr('After changing the guardian, all of their shares in this trip are settled by the new guardian.') }}</p>
    </ActForm>
  </BaseModal>
</template>
