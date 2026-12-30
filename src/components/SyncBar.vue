<script setup lang="ts">
import { computed } from 'vue';
import OutboxDialog from '../dialogs/OutboxDialog.vue';
import { tr } from '../lib/i18n.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
const sync = useSync(), ui = useUi();
const text = computed(() => sync.stuck.length ? tr('{n} 笔改动需要你决定', { n: sync.stuck.length })
  : !sync.online ? sync.left.length ? tr('离线中，{n} 笔等连上网络再同步', { n: sync.left.length }) : tr('离线中，显示的是上次的资料')
  : sync.left.length ? tr('正在同步 {n} 笔…', { n: sync.left.length }) : '');
</script>

<template><div role="status" class="syncbox"><button v-if="text && sync.left.length" type="button" class="syncbar" :class="{ stuck: sync.stuck.length }" @click="ui.open(OutboxDialog)">{{ text }}<u>{{ tr('查看') }}</u></button><div v-else-if="text" class="syncbar">{{ text }}</div></div></template>
