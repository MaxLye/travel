<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue';
import QRCode from 'qrcode';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import PasswordField from '../components/PasswordField.vue';
import RecoveryCodes from '../components/RecoveryCodes.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
const p = defineProps<{ done: () => unknown }>(), emit = defineEmits<{ close: [] }>(), ui = useUi(), password = ref(''), setup = ref<{ secret: string; uri: string } | null>(null), qr = ref(''), code = ref(''), codes = ref<string[] | null>(null), codeEl = useTemplateRef<HTMLInputElement>('codeEl');
async function begin() {
  const r = await api<{ secret: string; uri: string }>('POST', '/me/2fa/setup', { password: password.value });
  qr.value = await QRCode.toDataURL(r.uri, { width: 520, margin: 3 }); setup.value = r; await nextTick(); codeEl.value?.focus({ preventScroll: true });
}
async function enable() { codes.value = (await api<{ codes: string[] }>('POST', '/me/2fa/enable', { code: code.value })).codes; await p.done(); }
</script>

<template>
  <BaseModal help="me" :keep="codes ? 'lock' : 'ask'" :title="codes ? tr('Two-step verification is on') : tr('Turn on two-step verification')" @close="emit('close')">
    <template v-if="codes"><RecoveryCodes :codes="codes" /><button type="button" class="btn main" @click="emit('close')">{{ tr('I’ve saved them') }}</button></template>
    <ActForm v-else-if="setup" :action="enable" :submit="tr('Turn on')">
      <p>{{ tr('Scan this with an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.') }}</p>
      <img class="qr" :src="qr" :alt="tr('QR code for two-step verification')" width="220" height="220">
      <p class="small mute" style="text-align:center">{{ tr('Setting this up on this phone? ') }}<a :href="setup.uri">{{ tr('Open your authenticator app') }}</a>{{ tr(', or copy the key and add it by hand.') }}</p>
      <div class="row" style="gap:8px"><input class="grow num" :value="setup.secret" readonly :aria-label="tr('Key')" @click="($event.target as HTMLInputElement).select()"><button type="button" class="btn sm" @click="ui.copy(setup.secret)">{{ tr('Copy') }}</button></div>
      <label class="f">{{ tr('Enter the 6 digits shown in the app') }}<input ref="codeEl" v-model="code" required inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code"></label>
    </ActForm>
    <ActForm v-else :action="begin" :submit="tr('Next')"><p>{{ tr('You need an authenticator app. When you sign in with your password, you’ll also enter the 6 digits from the app.') }}</p><PasswordField v-model="password" /></ActForm>
  </BaseModal>
</template>
