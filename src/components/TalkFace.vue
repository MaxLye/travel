<script setup lang="ts">
// 私讯显示对方的头像，小群显示图示
import Avatar from './Avatar.vue';
import Icon from './Icon.vue';
import type { Talk } from '../stores/session.ts';
defineProps<{ t: Talk }>();
</script>

<template><span v-if="t.small" class="av many" aria-hidden="true"><Icon n="people" /></span><Avatar v-else :id="t.id" :name="t.name" /></template>
