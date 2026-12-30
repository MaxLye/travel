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
// 不用登录就看得到的介绍、隐私说明与条款
const session = useSession(), route = useRoute(), page = computed(() => route.params.page as Page), g = ref<Guest | null>(null);
watchEffect(() => { document.title = `${tr(TITLE[page.value])} · ${tr('同行账')}`; });
onMounted(async () => { const v = await api<Guest>('GET', '/site').catch(() => null); if (v) setConfig(v.config); g.value = v; }); // 先套用设定再显示，保存期限才不会先写成预设的
</script>

<template>
  <main class="main info stack lg">
    <RouterLink to="/" style="text-decoration:none;color:inherit"><Brand /></RouterLink>
    <h1>{{ tr(TITLE[page]) }}</h1>
    <section v-for="[h, list] in TEXT[page]" :key="h"><h2>{{ tr(h) }}</h2><template v-for="p in list" :key="p"><p v-if="p !== KEEP">{{ tr(p) }}</p><p v-else-if="g">{{ privacyKeep() }}</p></template></section>
    <p v-if="page === 'about'"><a :href="SOURCE" target="_blank" rel="noopener">{{ tr('查看原始码') }}</a></p>
    <section v-if="page !== 'about' && g?.contact"><h2>{{ tr('联络我们') }}</h2><p><template v-for="(s, i) in mails(g.contact)" :key="i"><a v-if="i % 2" class="mail" :href="mailTo(s)">{{ s }}</a><template v-else>{{ s }}</template></template></p></section>
    <div class="row wrap"><RouterLink class="btn main" to="/">{{ session.me ? tr('回首页') : tr('登录或注册') }}</RouterLink><HelpButton text at="start" /></div>
    <InfoLinks /><LangPick v-if="!session.me" />
  </main>
</template>
