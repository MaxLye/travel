<script setup lang="ts">
import { onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useSession } from './stores/session.ts';
import { useUi } from './stores/ui.ts';
import type { ApiError } from './lib/api.ts';
import AuthView from './views/AuthView.vue';
import SideBar from './components/SideBar.vue';
import ErrorPage from './components/ErrorPage.vue';
import Extra from './components/Extra.vue';
import ShareBar from './components/ShareBar.vue';
import SyncBar from './components/SyncBar.vue';

const session = useSession(), ui = useUi(), route = useRoute(), ready = ref(false), error = ref(''), toastEl = useTemplateRef<HTMLElement>('toastEl');
async function boot() {
  error.value = '';
  try { await session.load(); } catch (x) { const e = x as ApiError; if (e.status !== 401) error.value = e.message; }
  ready.value = true;
}
onMounted(boot);
watch(() => route.fullPath, () => ui.closeAll());
// A popover sits on the very top layer, so messages are visible even with a dialog open
watch(() => ui.message, m => { const t = toastEl.value; if (!t?.showPopover) return; if (t.matches(':popover-open')) t.hidePopover(); if (m) t.showPopover(); }, { flush: 'post' });
</script>

<template>
  <template v-if="ready">
    <main v-if="error" class="main"><ErrorPage :message="error" @retry="boot" /></main>
    <RouterView v-else-if="route.meta.public" :key="route.path" />
    <AuthView v-else-if="!session.me" />
    <div v-else class="shell">
      <SideBar />
      <main class="main" :class="route.meta.cls"><SyncBar /><ShareBar /><RouterView /></main>
      <Extra at="shell" />
    </div>
  </template>
  <component :is="d.comp" v-for="d in ui.dialogs" :key="d.id" v-bind="d.props" @close="ui.close(d.id)" />
  <div id="toast" ref="toastEl" popover="manual" role="status" aria-live="polite">{{ ui.message }}</div>
</template>
