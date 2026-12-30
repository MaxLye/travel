<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLog from '../components/AdminLog.vue';
import AdminPeople from '../components/AdminPeople.vue';
import AdminSite from '../components/AdminSite.vue';
import TopBar from '../components/TopBar.vue';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
// 只有站长看得到；后端也会挡，这里只是不显示
const TABS = [['people', '用户', AdminPeople], ['site', '网站设定', AdminSite], ['log', '改动记录', AdminLog]] as const;
const route = useRoute(), router = useRouter(), session = useSession(), now = computed(() => TABS.find(t => t[0] === route.query.tab) || TABS[0]);
</script>

<template>
  <TopBar :title="tr('站长设定')" back="/me" />
  <p v-if="!session.me!.user.admin" class="card mute">{{ tr('找不到') }}</p>
  <div v-else class="stack lg">
    <div class="seg" role="group" :aria-label="tr('站长设定')"><button v-for="t in TABS" :key="t[0]" type="button" :class="{ on: t === now }" :aria-pressed="t === now" @click="router.replace({ query: { tab: t[0] } })">{{ tr(t[1]) }}</button></div>
    <component :is="now[2]" />
  </div>
</template>
