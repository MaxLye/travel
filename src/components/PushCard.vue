<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from '../lib/api.ts';
import { getSub, installEv, isIOS, standalone, subscribe } from '../lib/device.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import Btn from './Btn.vue';
const session = useSession(), ui = useUi(), state = ref('');
async function check() {
  state.value = !window.isSecureContext ? 'http' : !('PushManager' in window) ? 'none' : Notification.permission === 'denied' ? 'denied' : Notification.permission === 'granted' && await getSub() ? 'on' : 'off';
}
onMounted(check);
async function turnOn() {
  if (await Notification.requestPermission() !== 'granted') { await check(); throw new Error(tr('Notifications weren’t allowed.')); }
  const s = await subscribe(session.me!.vapid!);
  await api('POST', '/push', s.toJSON()); localStorage.push = session.me!.user.id; ui.toast(tr('Notifications are on')); await check();
}
async function turnOff() { const s = await getSub(); if (s) { await api('POST', '/push/remove', { endpoint: s.endpoint }); await s.unsubscribe(); } localStorage.removeItem('push'); await check(); }
async function install() { const e = installEv.value!; e.prompt(); await e.userChoice; installEv.value = null; }
</script>

<template>
  <section class="card stack">
    <h2>{{ tr('Notifications') }}</h2>
    <p v-if="state === 'http'">{{ tr('Notifications need an https address.') }}</p>
    <p v-else-if="state === 'none'">{{ isIOS ? tr('On iPhone or iPad, first add Easy Travel to your Home Screen: in Safari tap Share → Add to Home Screen. Then open it from there and sign in to turn on notifications.') : tr('This browser doesn’t support notifications. Please use Chrome, Edge, Firefox or Safari.') }}</p>
    <p v-else-if="state === 'denied'">{{ tr('You blocked notifications before. Please allow them in your browser’s site settings.') }}</p>
    <template v-else-if="state === 'on'"><p>{{ tr('Notifications are on for this device.') }}</p><div class="row wrap"><Btn class="sm" :action="() => api('POST', '/push/test', {})">{{ tr('Send a test') }}</Btn><Btn class="sm" :action="turnOff">{{ tr('Turn off') }}</Btn></div></template>
    <template v-else-if="state === 'off'"><p>{{ tr('Get notified about new messages and changes to expenses that involve you.') }}</p><div><Btn class="main" :action="turnOn">{{ tr('Turn on for this device') }}</Btn></div></template>
    <div v-if="installEv && !standalone()"><button type="button" class="btn" @click="install">{{ tr('Install on this device') }}</button></div>
  </section>
</template>
