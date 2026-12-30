<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import Brand from '../components/Brand.vue';
import HelpButton from '../components/HelpButton.vue';
import InfoLinks from '../components/InfoLinks.vue';
import LangPick from '../components/LangPick.vue';
import { api } from '../lib/api.ts';
import { mails, mailTo } from '../lib/contacts.ts';
import { tr } from '../lib/i18n.ts';
import { KEEP, SOURCE, TEXT, TITLE, type Page } from '../lib/info.ts';
import { privacyKeep } from '../lib/keep.ts';
import { useSession } from '../stores/session.ts';
import { setConfig } from '../../shared/config.ts';
import type { Guest } from '../../shared/types.ts';
// The about, privacy and terms pages, visible without signing in
const session = useSession(), route = useRoute(), page = computed(() => route.params.page as Page), g = ref<Guest | null>(null);
watchEffect(() => { document.title = `${tr(TITLE[page.value])} · ${tr('Easy Travel')}`; });
onMounted(async () => { const v = await api<Guest>('GET', '/site').catch(() => null); if (v) setConfig(v.config); g.value = v; }); // Apply the settings before showing it, so the default retention does not appear first
</script>

<template>
  <main class="main info stack lg">
    <RouterLink to="/" style="text-decoration:none;color:inherit"><Brand /></RouterLink>
    <h1>{{ tr(TITLE[page]) }}</h1>
    <section v-for="[h, list] in TEXT[page]" :key="h"><h2>{{ tr(h) }}</h2><template v-for="p in list" :key="p"><p v-if="p !== KEEP">{{ tr(p) }}</p><p v-else-if="g">{{ privacyKeep() }}</p></template></section>
    <p v-if="page === 'about'"><a :href="SOURCE" target="_blank" rel="noopener">{{ tr('View the source code') }}</a></p>
    <section v-if="page !== 'about' && g?.contact"><h2>{{ tr('Contact us') }}</h2><p><template v-for="(s, i) in mails(g.contact)" :key="i"><a v-if="i % 2" class="mail" :href="mailTo(s)">{{ s }}</a><template v-else>{{ s }}</template></template></p></section>
    <div class="row wrap"><RouterLink class="btn main" to="/">{{ session.me ? tr('Go to home') : tr('Sign in or register') }}</RouterLink><HelpButton text at="start" /></div>
    <InfoLinks /><LangPick v-if="!session.me" />
  </main>
</template>
