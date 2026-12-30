<script setup lang="ts">
import { tr } from '../lib/i18n.ts';
// at：未读里有人 @ 到自己
defineProps<{ n?: number; at?: boolean; label?: string }>();
</script>

<template><span v-if="n" class="badge" :aria-label="label || (at ? tr('{n} 则未读，有人 @你', { n }) : tr('{n} 则未读', { n }))">{{ at ? '@ ' : '' }}{{ n > 99 ? '99+' : n }}</span></template>
