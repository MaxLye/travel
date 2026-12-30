<script setup lang="ts">
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import { tr } from '../lib/i18n.ts';
const p = defineProps<{ title: string; text: string; yes: string; action: () => unknown }>(), emit = defineEmits<{ close: [] }>();
async function go() { await p.action(); emit('close'); }
</script>

<template>
  <BaseModal help="none" :title="title" @close="emit('close')">
    <p>{{ text }}</p>
    <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('Cancel') }}</button><Btn class="bad" :action="go">{{ yes }}</Btn></div>
  </BaseModal>
</template>
