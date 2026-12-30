<script setup lang="ts">
import { watchEffect } from 'vue';
import Badge from './Badge.vue';
import Brand from './Brand.vue';
import HelpButton from './HelpButton.vue';
import Icon from './Icon.vue';
import { tr } from '../lib/i18n.ts';
// mail: how many unread messages there are on the page we go back to, only visible on phones (on a computer the list is always on the left)
const p = defineProps<{ title?: string; back?: string; mail?: number }>();
watchEffect(() => { document.title = p.title ? `${p.title} · ${tr('Easy Travel')}` : tr('Easy Travel'); });
</script>

<template>
  <header class="top">
    <RouterLink v-if="back" class="icon back" :to="back" :aria-label="tr('Back')" :aria-description="mail ? tr('{n} unread direct message || {n} unread direct messages', { n: mail }) : undefined"><Icon n="back" /><Badge :n="mail" /></RouterLink>
    <slot name="face" />
    <div class="grow"><h1 v-if="title">{{ title }}</h1><Brand v-else /></div>
    <HelpButton /><slot />
  </header>
</template>
