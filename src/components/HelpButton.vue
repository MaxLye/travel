<script setup lang="ts">
// 打开使用指南，直接翻到跟现在有关的那一章
import { useRoute } from 'vue-router';
import GuideDialog from '../dialogs/GuideDialog.vue';
import { topicOf, type Topic } from '../lib/guide.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
const p = defineProps<{ at?: Topic; text?: boolean }>(), ui = useUi(), route = useRoute();
const open = () => ui.open(GuideDialog, { at: p.at || topicOf(route) });
</script>

<template>
  <button v-if="text" type="button" class="btn sm" @click="open"><Icon n="help" />{{ tr('使用指南') }}</button>
  <button v-else type="button" class="icon help" :aria-label="tr('使用指南')" :title="tr('使用指南')" @click="open"><Icon n="help" /></button>
</template>
