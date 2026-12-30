<script setup lang="ts">
import { watchEffect } from 'vue';
import Badge from './Badge.vue';
import Brand from './Brand.vue';
import HelpButton from './HelpButton.vue';
import Icon from './Icon.vue';
import { tr } from '../lib/i18n.ts';
// mail：返回那一页有几则没看的私讯，手机上才看得到（电脑左边一直有名单）
const p = defineProps<{ title?: string; back?: string; mail?: number }>();
watchEffect(() => { document.title = p.title ? `${p.title} · ${tr('同行账')}` : tr('同行账'); });
</script>

<template>
  <header class="top">
    <RouterLink v-if="back" class="icon back" :to="back" :aria-label="tr('返回')" :aria-description="mail ? tr('私讯有 {n} 则未读', { n: mail }) : undefined"><Icon n="back" /><Badge :n="mail" /></RouterLink>
    <slot name="face" />
    <div class="grow"><h1 v-if="title">{{ title }}</h1><Brand v-else /></div>
    <HelpButton /><slot />
  </header>
</template>
