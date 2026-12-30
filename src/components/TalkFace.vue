<script setup lang="ts">
// Direct messages show the other person's avatar, groups show an icon
import Avatar from './Avatar.vue';
import Icon from './Icon.vue';
import type { Talk } from '../stores/session.ts';
defineProps<{ t: Talk }>();
</script>

<template><span v-if="t.small" class="av many" aria-hidden="true"><Icon n="people" /></span><Avatar v-else :id="t.id" :name="t.name" /></template>
