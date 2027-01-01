<script setup lang="ts">
import BaseModal from '../components/BaseModal.vue';
import { say, tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { TempPass } from '../../shared/types.ts';
// After a site admin resets a password: pass the temporary password on. It is shown only once, so this closes only with its button
const p = defineProps<{ name: string; temp: TempPass }>(), emit = defineEmits<{ close: [] }>(), ui = useUi(), canShare = !!navigator.share;
const text = [tr('Your Easy Travel password has been reset.'), tr('Website: {url}', { url: location.origin }), tr('Account: {login}', { login: p.temp.login }), tr('Temporary password: {password}', { password: p.temp.password }), tr('Sign in with it within 3 days, then set your own password.'), ...(p.temp.cleared ? [tr('Two-step verification and passkeys have been removed. After signing in, you can set them up again: My profile → Sign-in security.')] : [])].join('\n');
const share = () => navigator.share({ text }).catch(() => {});
</script>

<template>
  <BaseModal help="none" keep="lock" :title="tr('Temporary password for {name}', { name })" @close="emit('close')">
    <p>{{ tr('Send it to them. It works for 3 days, and they must set their own password after signing in. ') }}<b>{{ tr('It is shown only once.') }}</b></p>
    <ul class="codes one"><li>{{ temp.password }}</li></ul>
    <p class="small mute">{{ tr('Account: {login}', { login: temp.login }) }}</p>
    <p v-if="temp.twofa" class="keepbar">{{ say(tr('They have two-step verification on, so they still need an app code or a backup code to sign in.'), tr('If they have neither, reset again and choose to turn it off too.')) }}</p>
    <p v-if="temp.cleared" class="keepbar">{{ tr('Two-step verification is off and all passkeys are removed. Ask them to set these up again after signing in.') }}</p>
    <div :class="canShare ? 'two' : 'stack'"><button type="button" class="btn main" @click="ui.copy(text)">{{ tr('Copy message') }}</button><button v-if="canShare" type="button" class="btn" @click="share">{{ tr('Share…') }}</button></div>
    <button type="button" class="btn" @click="emit('close')">{{ tr('I’ve sent it') }}</button>
  </BaseModal>
</template>
