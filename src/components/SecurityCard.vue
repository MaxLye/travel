<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { tr } from '../lib/i18n.ts';
import PasskeyDialog from '../dialogs/PasskeyDialog.vue';
import PasswordDialog from '../dialogs/PasswordDialog.vue';
import RecoveryDialog from '../dialogs/RecoveryDialog.vue';
import TwofaDialog from '../dialogs/TwofaDialog.vue';
import { api } from '../lib/api.ts';
import { when } from '../lib/format.ts';
import { canPasskey, noPasskey } from '../lib/passkey.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
interface Key { id: string; name: string; created_at: number; last_used_at: number | null }
interface Security { twofa: boolean; recovery_left: number; passkeys: Key[] }
const ui = useUi(), s = ref<Security | null>(null), load = async () => { s.value = await api<Security>('GET', '/me/security'); };
onMounted(() => ui.run(load));
const askPassword = (props: { title: string; text: string; yes: string; bad?: boolean; action: (password: string) => unknown }) => ui.open(PasswordDialog, props);
const off = () => askPassword({ title: tr('Turn off two-step verification?'), text: tr('You’ll only need your password to sign in, and your backup codes will stop working.'), yes: tr('Turn off'), bad: true, action: async password => { await api('POST', '/me/2fa/disable', { password }); await load(); ui.toast(tr('Two-step verification is off')); } });
const renew = () => askPassword({ title: tr('Get new backup codes'), text: tr('All your old backup codes will stop working.'), yes: tr('Generate'), action: async password => { const { codes } = await api<{ codes: string[] }>('POST', '/me/2fa/recovery', { password }); await load(); ui.open(RecoveryDialog, { codes }); } });
const remove = (k: Key) => askPassword({ title: tr('Remove this passkey?'), text: tr('“{name}” can no longer be used to sign in. The copy saved on your device must be deleted separately in its password settings.', { name: k.name }), yes: tr('Remove'), bad: true, action: async password => { await api('POST', '/me/passkeys/remove', { id: k.id, password }); await load(); ui.toast(tr('Removed')); } });
</script>

<template>
  <section class="card stack">
    <h2>{{ tr('Sign-in security') }}</h2>
    <template v-if="s">
      <div class="stack">
        <div class="row between"><h3>{{ tr('Two-step verification (2FA)') }}</h3><span class="tag" :class="{ gold: s.twofa }">{{ s.twofa ? tr('On') : tr('Off') }}</span></div>
        <template v-if="s.twofa">
          <p class="small mute">{{ tr('Signing in with your password also needs the 6 digits from your authenticator app. {n} backup code left. || Signing in with your password also needs the 6 digits from your authenticator app. {n} backup codes left.', { n: s.recovery_left }) }}</p>
          <div class="row wrap"><button type="button" class="btn sm" @click="renew">{{ tr('Get new backup codes') }}</button><button type="button" class="btn sm bad" @click="off">{{ tr('Turn off two-step verification') }}</button></div>
        </template>
        <template v-else>
          <p class="small mute">{{ tr('Even if your password leaks, nobody can sign in without the code on your phone.') }}</p>
          <div><button type="button" class="btn sm main" @click="ui.open(TwofaDialog, { done: load })">{{ tr('Turn on two-step verification') }}</button></div>
        </template>
      </div>
      <div class="stack">
        <h3>Passkey</h3>
        <p class="small mute">{{ tr('Sign in with your fingerprint, face or device PIN. No password or code needed.') }}</p>
        <div v-if="s.passkeys.length" class="list">
          <div v-for="k in s.passkeys" :key="k.id"><Icon n="key" /><div class="grow">{{ k.name }}<div class="small mute">{{ k.last_used_at ? tr('Last used {at}', { at: when(k.last_used_at) }) : tr('Added {at}', { at: when(k.created_at) }) }}</div></div><button type="button" class="icon" :aria-label="tr('Remove {name}', { name: k.name })" @click="remove(k)"><Icon n="x" /></button></div>
        </div>
        <div v-if="canPasskey"><button type="button" class="btn sm" @click="ui.open(PasskeyDialog, { done: load })">{{ tr('Add a passkey') }}</button></div>
        <p v-else class="small mute">{{ noPasskey() }}</p>
      </div>
    </template>
  </section>
</template>
