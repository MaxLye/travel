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
watchEffect(() => { document.title = tr('同行账'); });
</script>

<template>
  <main class="auth"><Brand /><div><h1>{{ tr('一起旅行，账目清清楚楚') }}</h1><p class="mute">{{ tr('谁付了钱、谁一起分、最后谁该还谁，随时都看得到。') }}</p></div><AuthForm :done="done" /><LangPick /><div><HelpButton text at="start" /></div><InfoLinks /></main>
</template>
