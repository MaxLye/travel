<script setup lang="ts">
import { onMounted, ref, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AuthForm from '../components/AuthForm.vue';
import Brand from '../components/Brand.vue';
import Btn from '../components/Btn.vue';
import HelpButton from '../components/HelpButton.vue';
import InfoLinks from '../components/InfoLinks.vue';
import LangPick from '../components/LangPick.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { JoinInfo } from '../../shared/types.ts';
const route = useRoute(), router = useRouter(), session = useSession(), ui = useUi(), i = ref<JoinInfo | null>(null), error = ref(''), url = '/join/' + encodeURIComponent(route.params.token as string);
watchEffect(() => { document.title = i.value ? tr('加入 {name}', { name: i.value.group_name }) : tr('同行账'); });
onMounted(async () => {
  try { const r = await api<JoinInfo>('GET', url); if (r.joined) return router.replace(`/g/${r.group_id}`); i.value = r; } catch (e) { error.value = (e as Error).message; }
});
async function join() { const r = await api<{ id: number }>('POST', url, {}); await session.load(); await router.replace(`/g/${r.id}`); ui.toast(tr('已加入')); }
</script>

<template>
  <main class="auth">
    <Brand />
    <template v-if="error"><h1>{{ tr('无法加入') }}</h1><p>{{ error }}</p><RouterLink class="btn" to="/">{{ tr('回首页') }}</RouterLink></template>
    <template v-else-if="i">
      <div class="stack xs"><p class="mute">{{ tr('{name} 邀请你加入', { name: i.inviter }) }}</p><h1>{{ i.group_name }}</h1><p class="mute">{{ tr('目前 {n} 位团员。', { n: i.members }) }}{{ tr(i.method === 'qr' ? '加入后会记录你是通过 {name} 的 QR code 进来的。' : '加入后会记录你是通过 {name} 的链接进来的。', { name: i.inviter }) }}</p></div>
      <div v-if="session.me" class="stack"><Btn class="main" :action="join">{{ tr('以 {name} 的身份加入', { name: session.me.user.name }) }}</Btn></div>
      <AuthForm v-else start="reg" :done="join" />
    </template>
    <LangPick v-if="!session.me" /><div><HelpButton text at="start" /></div><InfoLinks />
  </main>
</template>
