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
  <BaseModal help="me" :keep="codes ? 'lock' : 'ask'" :title="codes ? tr('两步验证已开启') : tr('开启两步验证')" @close="emit('close')">
    <template v-if="codes"><RecoveryCodes :codes="codes" /><button type="button" class="btn main" @click="emit('close')">{{ tr('我存好了') }}</button></template>
    <ActForm v-else-if="setup" :action="enable" :submit="tr('开启')">
      <p>{{ tr('用验证器 App 扫描，例如 Google Authenticator、Microsoft Authenticator 或 1Password。') }}</p>
      <img class="qr" :src="qr" :alt="tr('两步验证的 QR code')" width="220" height="220">
      <p class="small mute" style="text-align:center">{{ tr('就在这台手机上设定？') }}<a :href="setup.uri">{{ tr('直接打开验证器 App') }}</a>{{ tr('，或复制金钥手动加入。') }}</p>
      <div class="row" style="gap:8px"><input class="grow num" :value="setup.secret" readonly :aria-label="tr('金钥')" @click="($event.target as HTMLInputElement).select()"><button type="button" class="btn sm" @click="ui.copy(setup.secret)">{{ tr('复制') }}</button></div>
      <label class="f">{{ tr('输入 App 上显示的 6 位数') }}<input ref="codeEl" v-model="code" required inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code"></label>
    </ActForm>
    <ActForm v-else :action="begin" :submit="tr('下一步')"><p>{{ tr('你需要一个验证器 App。之后用密码登录时，要再输入 App 上的 6 位数。') }}</p><PasswordField v-model="password" /></ActForm>
  </BaseModal>
</template>
