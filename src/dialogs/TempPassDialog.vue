<script setup lang="ts">
import BaseModal from '../components/BaseModal.vue';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { TempPass } from '../../shared/types.ts';
// 站长重设密码后，把临时密码传给对方。只显示这一次，所以只能按按钮关
const p = defineProps<{ name: string; temp: TempPass }>(), emit = defineEmits<{ close: [] }>(), ui = useUi(), canShare = !!navigator.share;
const text = [tr('你的同行账密码已经重设了。'), tr('网址：{url}', { url: location.origin }), tr('账号：{login}', { login: p.temp.login }), tr('临时密码：{password}', { password: p.temp.password }), tr('3 天内用它登录，再设你自己的新密码。')].join('\n');
const share = () => navigator.share({ text }).catch(() => {});
</script>

<template>
  <BaseModal help="none" keep="lock" :title="tr('{name} 的临时密码', { name })" @close="emit('close')">
    <p>{{ tr('把它传给对方，3 天内有效。对方用它登录后，要先设自己的新密码。') }}<b>{{ tr('这组密码只显示这一次。') }}</b></p>
    <ul class="codes one"><li>{{ temp.password }}</li></ul>
    <p class="small mute">{{ tr('账号：{login}', { login: temp.login }) }}</p>
    <p v-if="temp.twofa" class="keepbar">{{ tr('对方有开两步验证，登录时还是要输入验证码或备用码。') }}</p>
    <div :class="canShare ? 'two' : 'stack'"><button type="button" class="btn main" @click="ui.copy(text)">{{ tr('复制给对方的话') }}</button><button v-if="canShare" type="button" class="btn" @click="share">{{ tr('分享…') }}</button></div>
    <button type="button" class="btn" @click="emit('close')">{{ tr('传好了') }}</button>
  </BaseModal>
</template>
