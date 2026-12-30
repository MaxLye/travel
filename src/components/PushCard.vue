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
  if (await Notification.requestPermission() !== 'granted') { await check(); throw new Error(tr('通知没有被允许')); }
  const s = await subscribe(session.me!.vapid!);
  await api('POST', '/push', s.toJSON()); localStorage.push = session.me!.user.id; ui.toast(tr('推播已开启')); await check();
}
async function turnOff() { const s = await getSub(); if (s) { await api('POST', '/push/remove', { endpoint: s.endpoint }); await s.unsubscribe(); } localStorage.removeItem('push'); await check(); }
async function install() { const e = installEv.value!; e.prompt(); await e.userChoice; installEv.value = null; }
</script>

<template>
  <section class="card stack">
    <h2>{{ tr('推播通知') }}</h2>
    <p v-if="state === 'http'">{{ tr('推播需要使用 https 网址。') }}</p>
    <p v-else-if="state === 'none'">{{ isIOS ? tr('iPhone / iPad 要先把同行账加到主画面：在 Safari 点「分享」→「加入主画面」，再从主画面打开并登录，就能开启推播。') : tr('这个浏览器不支援推播，请改用 Chrome、Edge、Firefox 或 Safari。') }}</p>
    <p v-else-if="state === 'denied'">{{ tr('你之前封锁了通知，请到浏览器的网站设定改为允许。') }}</p>
    <template v-else-if="state === 'on'"><p>{{ tr('这台装置已开启推播。') }}</p><div class="row wrap"><Btn class="sm" :action="() => api('POST', '/push/test', {})">{{ tr('传送测试通知') }}</Btn><Btn class="sm" :action="turnOff">{{ tr('关闭#off') }}</Btn></div></template>
    <template v-else-if="state === 'off'"><p>{{ tr('有新讯息、或与你有关的账目异动时通知你。') }}</p><div><Btn class="main" :action="turnOn">{{ tr('在这台装置开启') }}</Btn></div></template>
    <div v-if="installEv && !standalone()"><button type="button" class="btn" @click="install">{{ tr('安装到这台装置') }}</button></div>
  </section>
</template>
