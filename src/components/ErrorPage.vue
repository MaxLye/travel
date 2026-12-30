<script setup lang="ts">
import TopBar from './TopBar.vue';
import { tr } from '../lib/i18n.ts';
defineProps<{ message: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <TopBar :title="tr('打不开这一页')" />
  <div class="empty stack"><p>{{ message }}</p><div><button type="button" class="btn" @click="$emit('retry')">{{ tr('再试一次') }}</button>&nbsp;<RouterLink class="btn" to="/">{{ tr('回首页') }}</RouterLink></div></div>
</template>
