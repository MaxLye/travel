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
watchEffect(() => { document.title = i.value ? tr('Join {name}', { name: i.value.group_name }) : tr('Easy Travel'); });
onMounted(async () => {
  try { const r = await api<JoinInfo>('GET', url); if (r.joined) return router.replace(`/g/${r.group_id}`); i.value = r; } catch (e) { error.value = (e as Error).message; }
});
async function join() { const r = await api<{ id: number }>('POST', url, {}); await session.load(); await router.replace(`/g/${r.id}`); ui.toast(tr('Joined')); }
</script>

<template>
  <main class="auth">
    <Brand />
    <template v-if="error"><h1>{{ tr('Can’t join') }}</h1><p>{{ error }}</p><RouterLink class="btn" to="/">{{ tr('Go to home') }}</RouterLink></template>
    <template v-else-if="i">
      <div class="stack xs"><p class="mute">{{ tr('{name} invites you to join', { name: i.inviter }) }}</p><h1>{{ i.group_name }}</h1><p class="mute">{{ tr('{n} member so far. || {n} members so far. ', { n: i.members }) }}{{ tr(i.method === 'qr' ? 'It will be recorded that you joined with {name}’s QR code.' : 'It will be recorded that you joined with {name}’s link.', { name: i.inviter }) }}</p></div>
      <div v-if="session.me" class="stack"><Btn class="main" :action="join">{{ tr('Join as {name}', { name: session.me.user.name }) }}</Btn></div>
      <AuthForm v-else start="reg" :done="join" />
    </template>
    <LangPick v-if="!session.me" /><div><HelpButton text at="start" /></div><InfoLinks />
  </main>
</template>
