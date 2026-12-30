<script setup lang="ts">
import { tr } from '../lib/i18n.ts';
// at: something unread mentions me
defineProps<{ n?: number; at?: boolean; label?: string }>();
</script>

<template><span v-if="n" class="badge" :aria-label="label || (at ? tr('{n} unread, and you were mentioned', { n }) : tr('{n} unread', { n }))">{{ at ? '@ ' : '' }}{{ n > 99 ? '99+' : n }}</span></template>
