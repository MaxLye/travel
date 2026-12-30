<script setup lang="ts">
// 按下后执行 action，完成前不能重复按；失败会显示原因
import { ref } from 'vue';
import { useUi } from '../stores/ui.ts';
const p = defineProps<{ action: () => unknown }>(), busy = ref(false), ui = useUi();
async function go() { if (busy.value) return; busy.value = true; await ui.run(p.action); busy.value = false; }
</script>

<template><button type="button" class="btn" :disabled="busy" @click="go"><slot /></button></template>
