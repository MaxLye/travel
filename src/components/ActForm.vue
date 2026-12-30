<script setup lang="ts">
// 送出时执行 action，完成前不能重复送出；submit 是主要按钮的文字
import { inject, ref, type Ref } from 'vue';
import { useUi } from '../stores/ui.ts';
const p = defineProps<{ action: (e: Event) => unknown; submit?: string }>(), busy = inject<Ref<boolean> | null>('modalBusy', null) || ref(false), ui = useUi();
async function go(e: Event) { if (busy.value) return; busy.value = true; await ui.run(p.action, e); busy.value = false; }
</script>

<template><form class="stack" @submit.prevent="go"><slot /><button v-if="submit" class="btn main" :disabled="busy">{{ submit }}</button></form></template>
