<script setup lang="ts">
import { computed } from 'vue';
import OutboxDialog from '../dialogs/OutboxDialog.vue';
import { tr } from '../lib/i18n.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
const sync = useSync(), ui = useUi();
const text = computed(() => sync.stuck.length ? tr('{n} change needs your decision || {n} changes need your decision', { n: sync.stuck.length })
  : !sync.online ? sync.left.length ? tr('Offline. {n} change will sync later || Offline. {n} changes will sync later', { n: sync.left.length }) : tr('Offline. Showing what was last saved')
  : sync.left.length ? tr('Syncing {n} change… || Syncing {n} changes…', { n: sync.left.length }) : '');
</script>

<template><div role="status" class="syncbox"><button v-if="text && sync.left.length" type="button" class="syncbar" :class="{ stuck: sync.stuck.length }" @click="ui.open(OutboxDialog)">{{ text }}<u>{{ tr('View') }}</u></button><div v-else-if="text" class="syncbar">{{ text }}</div></div></template>
