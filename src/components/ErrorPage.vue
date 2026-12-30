<script setup lang="ts">
import TopBar from './TopBar.vue';
import { tr } from '../lib/i18n.ts';
defineProps<{ message: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <TopBar :title="tr('Can’t open this page')" />
  <div class="empty stack"><p>{{ message }}</p><div><button type="button" class="btn" @click="$emit('retry')">{{ tr('Try again') }}</button>&nbsp;<RouterLink class="btn" to="/">{{ tr('Go to home') }}</RouterLink></div></div>
</template>
