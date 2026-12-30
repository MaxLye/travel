<script setup lang="ts">
// 几颗星；半颗以上就算一颗，旁边通常会写出准确数字
import { tr } from '../lib/i18n.ts';
defineProps<{ n: number }>();
</script>

<template><span class="stars" role="img" :aria-label="tr('{n} 颗星', { n })"><i v-for="i in 5" :key="i" :class="{ on: n >= i - .5 }">★</i></span></template>
