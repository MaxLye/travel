<script setup lang="ts">
// A place where an extension can show something of its own (see src/extend.ts). Shows nothing otherwise
import { ext, type Spot } from '../extend.ts';
defineOptions({ inheritAttrs: false }); const p = defineProps<{ at: Spot }>(), list = ext.flatMap(e => e.extras?.[p.at] ?? []);
</script>

<template><component :is="c" v-for="(c, i) in list" :key="i" v-bind="$attrs" /></template>
