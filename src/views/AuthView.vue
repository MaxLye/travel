<script setup lang="ts">
import { watchEffect } from 'vue';
import { useRouter } from 'vue-router';
import AuthForm from '../components/AuthForm.vue';
import Brand from '../components/Brand.vue';
import HelpButton from '../components/HelpButton.vue';
import InfoLinks from '../components/InfoLinks.vue';
import LangPick from '../components/LangPick.vue';
import { tr } from '../lib/i18n.ts';
const router = useRouter(), done = (reg?: boolean) => { if (reg) return router.push('/me'); };
watchEffect(() => { document.title = tr('Easy Travel'); });
</script>

<template>
  <main class="auth"><Brand /><div><h1>{{ tr('Travel together, keep the bills clear') }}</h1><p class="mute">{{ tr('See who paid, who shares each cost and who owes whom, any time.') }}</p></div><AuthForm :done="done" /><LangPick /><div><HelpButton text at="start" /></div><InfoLinks /></main>
</template>
