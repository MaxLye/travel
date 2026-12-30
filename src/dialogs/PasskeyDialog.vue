<script setup lang="ts">
import { ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import PasswordField from '../components/PasswordField.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { createKey, deviceName } from '../lib/passkey.ts';
import { useUi } from '../stores/ui.ts';
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
const p = defineProps<{ done: () => unknown }>(), emit = defineEmits<{ close: [] }>(), ui = useUi(), name = ref(deviceName()), password = ref('');
async function add() {
  const { step, options } = await api<{ step: string; options: PublicKeyCredentialCreationOptionsJSON }>('POST', '/me/passkeys/options', { password: password.value });
  await api('POST', '/me/passkeys', { step, name: name.value, response: await createKey(options) });
  await p.done(); emit('close'); ui.toast(tr('Passkey added'));
}
</script>

<template>
  <BaseModal help="me" :title="tr('Add a passkey')" @close="emit('close')">
    <ActForm :action="add" :submit="tr('Continue')">
      <p>{{ tr('Press Continue, then follow your device’s prompt to confirm with fingerprint, face or PIN.') }}</p>
      <label class="f">{{ tr('Name (so you know which device it is)') }}<input v-model="name" required maxlength="40"></label>
      <PasswordField v-model="password" />
    </ActForm>
  </BaseModal>
</template>
