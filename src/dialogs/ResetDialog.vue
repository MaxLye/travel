<script setup lang="ts">
import { ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import PasswordField from '../components/PasswordField.vue';
import TempPassDialog from './TempPassDialog.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { TempPass } from '../../shared/types.ts';
// A site admin resets someone's password, and removes their two-step verification and passkeys too if those are lost. done runs once it worked
const p = defineProps<{ p: { id: number; name: string }; done?: () => void }>(), emit = defineEmits<{ close: [] }>(), ui = useUi(), password = ref(''), clear = ref(false);
async function go() { const temp = await api<TempPass>('POST', `/admin/people/${p.p.id}/password`, { password: password.value, clear: clear.value }); p.done?.(); emit('close'); ui.open(TempPassDialog, { name: p.p.name, temp }); }
</script>

<template>
  <BaseModal help="none" :title="tr('Reset {name}’s password?', { name: p.p.name })" @close="emit('close')">
    <ActForm :action="go">
      <p>{{ tr('First make sure it is really them asking. Their old password stops working right away and every device is signed out.') }}</p>
      <div><label class="check"><input v-model="clear" type="checkbox">{{ tr('Also turn off two-step verification and remove all passkeys') }}</label><p class="small mute">{{ tr('Only needed if they’ve lost both their authenticator app and backup codes, or their phone was stolen. The temporary password alone will then be enough to sign in.') }}</p></div>
      <PasswordField v-model="password" />
      <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('Cancel') }}</button><button class="btn bad">{{ tr('Reset password') }}</button></div>
    </ActForm>
  </BaseModal>
</template>
