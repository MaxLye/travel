<script setup lang="ts">
import { computed, nextTick, reactive, ref, useTemplateRef } from 'vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { canPasskey, useKey } from '../lib/passkey.ts';
import { useSession } from '../stores/session.ts';
import ActForm from './ActForm.vue';
import Btn from './Btn.vue';
import Icon from './Icon.vue';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import type { ApiError } from '../lib/api.ts';
const p = withDefaults(defineProps<{ start?: string; done?: (fresh: boolean) => unknown }>(), { start: 'login' }), session = useSession();
const mode = ref(p.start), reg = computed(() => mode.value === 'reg'), f = reactive({ name: '', login: '', password: '' });
const step = ref(''), renew = ref(false), fresh = ref(''), code = ref(''), backup = ref(false), codeEl = useTemplateRef('codeEl'), freshEl = useTemplateRef('freshEl');
const focus = () => nextTick(() => (freshEl.value || codeEl.value)?.focus());
const go = (s: { step: string; renew: boolean }) => { step.value = s.step; renew.value = s.renew; code.value = fresh.value = ''; backup.value = false; return focus(); };
async function submit() {
  const r = reg.value, s = await session.auth(r ? '/register' : '/login', { ...f });
  if (s) return go(s);
  await p.done?.(r);
}
async function verify() {
  let s; try { s = await session.auth('/login/2fa', { step: step.value, code: code.value }); } catch (e) { code.value = ''; if ((e as ApiError).status === 400) restart(); else focus(); throw e; }
  if (s) return go(s);
  await p.done?.(false);
}
async function setNew() { await session.auth('/login/renew', { step: step.value, password: fresh.value }); await p.done?.(false); }
function restart() { step.value = ''; renew.value = false; f.password = ''; }
function swap() { backup.value = !backup.value; code.value = ''; focus(); }
async function passkey() {
  const { step: s, options } = await api<{ step: string; options: PublicKeyCredentialRequestOptionsJSON }>('POST', '/login/passkey/options', {});
  await session.auth('/login/passkey', { step: s, response: await useKey(options) });
  await p.done?.(false);
}
</script>

<template>
  <div v-if="step && renew" class="stack">
    <div><h2>{{ tr('Set a new password') }}</h2><p class="mute">{{ tr('You signed in with a temporary password. Set your own to continue.') }}</p></div>
    <ActForm :action="setNew" :submit="tr('Save and sign in')">
      <input type="text" name="username" autocomplete="username" :value="f.login" hidden>
      <label class="f">{{ tr('New password (at least 8 characters)') }}<input ref="freshEl" v-model="fresh" name="new-password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label>
    </ActForm>
    <button type="button" class="btn" @click="restart">{{ tr('Back') }}</button>
  </div>
  <div v-else-if="step" class="stack">
    <div><h2>{{ tr('Two-step verification') }}</h2><p class="mute">{{ backup ? tr('Enter a backup code you haven’t used yet.') : tr('Enter the 6 digits from your authenticator app.') }}</p></div>
    <ActForm :action="verify" :submit="tr('Sign in')">
      <label class="f">{{ backup ? tr('Backup code') : tr('Code') }}<input v-if="backup" ref="codeEl" v-model="code" required maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="xxxxx-xxxxx"><input v-else ref="codeEl" v-model="code" required inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code" :placeholder="tr('6 digits')"></label>
    </ActForm>
    <div class="two"><button type="button" class="btn" @click="restart">{{ tr('Back') }}</button><button type="button" class="btn" @click="swap">{{ backup ? tr('Use app code') : tr('Use backup code') }}</button></div>
  </div>
  <div v-else class="stack">
    <div class="seg"><button v-for="[k, t] in [['login', tr('Sign in')], ['reg', tr('Sign up')]]" :key="k" type="button" :class="{ on: k === mode }" :aria-pressed="k === mode" @click="mode = k">{{ t }}</button></div>
    <ActForm :key="mode" :action="submit" :submit="reg ? tr('Sign up') : tr('Sign in')">
      <label v-if="reg" class="f">{{ tr('Your name (shown to trip members)') }}<input v-model="f.name" name="name" required maxlength="40" autocomplete="name"></label>
      <label class="f">{{ reg ? tr('Username (email or any name)') : tr('Username') }}<input v-model="f.login" name="login" required minlength="3" maxlength="100" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
      <label class="f">{{ reg ? tr('Password (at least 8 characters)') : tr('Password') }}<input v-model="f.password" name="password" type="password" required :minlength="reg ? 8 : 1" maxlength="200" :autocomplete="reg ? 'new-password' : 'current-password'"></label>
    </ActForm>
    <Btn v-if="!reg && canPasskey" :action="passkey"><Icon n="key" />{{ tr('Sign in with a passkey') }}</Btn>
  </div>
</template>
