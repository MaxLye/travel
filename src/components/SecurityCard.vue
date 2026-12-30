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
const off = () => askPassword({ title: tr('关闭两步验证？'), text: tr('之后只要密码就能登录，备用码也会失效。'), yes: tr('关闭#off'), bad: true, action: async password => { await api('POST', '/me/2fa/disable', { password }); await load(); ui.toast(tr('两步验证已关闭')); } });
const renew = () => askPassword({ title: tr('产生新的备用码'), text: tr('旧的备用码会全部失效。'), yes: tr('产生'), action: async password => { const { codes } = await api<{ codes: string[] }>('POST', '/me/2fa/recovery', { password }); await load(); ui.open(RecoveryDialog, { codes }); } });
const remove = (k: Key) => askPassword({ title: tr('移除这个 passkey？'), text: tr('「{name}」之后不能再用来登录。装置里存着的那一份，要到装置的密码设定里另外删除。', { name: k.name }), yes: tr('移除'), bad: true, action: async password => { await api('POST', '/me/passkeys/remove', { id: k.id, password }); await load(); ui.toast(tr('已移除')); } });
</script>

<template>
  <section class="card stack">
    <h2>{{ tr('登录安全') }}</h2>
    <template v-if="s">
      <div class="stack">
        <div class="row between"><h3>{{ tr('两步验证（2FA）') }}</h3><span class="tag" :class="{ gold: s.twofa }">{{ s.twofa ? tr('已开启') : tr('未开启') }}</span></div>
        <template v-if="s.twofa">
          <p class="small mute">{{ tr('用密码登录时，还要输入验证器 App 的 6 位数。备用码剩 {n} 组。', { n: s.recovery_left }) }}</p>
          <div class="row wrap"><button type="button" class="btn sm" @click="renew">{{ tr('产生新的备用码') }}</button><button type="button" class="btn sm bad" @click="off">{{ tr('关闭两步验证') }}</button></div>
        </template>
        <template v-else>
          <p class="small mute">{{ tr('就算密码外泄，没有你手机上的验证码也登录不了。') }}</p>
          <div><button type="button" class="btn sm main" @click="ui.open(TwofaDialog, { done: load })">{{ tr('开启两步验证') }}</button></div>
        </template>
      </div>
      <div class="stack">
        <h3>Passkey</h3>
        <p class="small mute">{{ tr('用指纹、脸部或装置 PIN 登录，不用输入密码和验证码。') }}</p>
        <div v-if="s.passkeys.length" class="list">
          <div v-for="k in s.passkeys" :key="k.id"><Icon n="key" /><div class="grow">{{ k.name }}<div class="small mute">{{ k.last_used_at ? tr('上次使用 {at}', { at: when(k.last_used_at) }) : tr('{at} 加入', { at: when(k.created_at) }) }}</div></div><button type="button" class="icon" :aria-label="tr('移除 {name}', { name: k.name })" @click="remove(k)"><Icon n="x" /></button></div>
        </div>
        <div v-if="canPasskey"><button type="button" class="btn sm" @click="ui.open(PasskeyDialog, { done: load })">{{ tr('加一个 passkey') }}</button></div>
        <p v-else class="small mute">{{ noPasskey() }}</p>
      </div>
    </template>
  </section>
</template>
