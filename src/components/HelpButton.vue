<script setup lang="ts">
// Opens the guide at the chapter about the current page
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
  <button v-if="text" type="button" class="btn sm" @click="open"><Icon n="help" />{{ tr('User guide') }}</button>
  <button v-else type="button" class="icon help" :aria-label="tr('User guide')" :title="tr('User guide')" @click="open"><Icon n="help" /></button>
</template>
