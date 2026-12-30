<script setup lang="ts">
// Runs action when pressed and cannot be pressed again until it finishes; shows the reason if it fails
import { ref } from 'vue';
import { useUi } from '../stores/ui.ts';
const p = defineProps<{ action: () => unknown }>(), busy = ref(false), ui = useUi();
async function go() { if (busy.value) return; busy.value = true; await ui.run(p.action); busy.value = false; }
</script>

<template><button type="button" class="btn" :disabled="busy" @click="go"><slot /></button></template>
