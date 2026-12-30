<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLog from '../components/AdminLog.vue';
import AdminPeople from '../components/AdminPeople.vue';
import AdminSite from '../components/AdminSite.vue';
import TopBar from '../components/TopBar.vue';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
// Only site admins see this; the server blocks it too, here it is just not shown
const TABS = [['people', 'People', AdminPeople], ['site', 'Site settings', AdminSite], ['log', 'Change log', AdminLog]] as const;
const route = useRoute(), router = useRouter(), session = useSession(), now = computed(() => TABS.find(t => t[0] === route.query.tab) || TABS[0]);
</script>

<template>
  <TopBar :title="tr('Site admin#page')" back="/me" />
  <p v-if="!session.me!.user.admin" class="card mute">{{ tr('Not found.') }}</p>
  <div v-else class="stack lg">
    <div class="seg" role="group" :aria-label="tr('Site admin#page')"><button v-for="t in TABS" :key="t[0]" type="button" :class="{ on: t === now }" :aria-pressed="t === now" @click="router.replace({ query: { tab: t[0] } })">{{ tr(t[1]) }}</button></div>
    <component :is="now[2]" />
  </div>
</template>
