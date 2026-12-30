<script setup lang="ts">
// Stars; half or more counts as a full one, and the exact number is usually next to them
import { tr } from '../lib/i18n.ts';
defineProps<{ n: number }>();
</script>

<template><span class="stars" role="img" :aria-label="tr('{n} star || {n} stars', { n })"><i v-for="i in 5" :key="i" :class="{ on: n >= i - .5 }">★</i></span></template>
