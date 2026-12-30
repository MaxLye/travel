<script setup lang="ts">
import { computed } from 'vue';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
const model = defineModel<string>(), group = useGroup(), list = computed(() => [group.data!.group.base, ...Object.keys(group.data!.group.rates)]);
</script>

<template><select v-model="model" :aria-label="tr('Currency')"><option v-for="c in list" :key="c" :value="c">{{ c }}</option></select></template>
