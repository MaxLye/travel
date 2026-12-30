<script setup lang="ts">
import { inject, useTemplateRef, type Ref } from 'vue';
import { DESKTOP, PASTE_KEY, useDrop } from '../lib/drop.ts';
import { tr } from '../lib/i18n.ts';
import Icon from './Icon.vue';
const p = defineProps<{ action: (files: File[]) => unknown }>(), el = useTemplateRef('el'), saving = inject<Ref<boolean> | null>('modalBusy', null);
const { busy, over, pick } = useDrop(el, f => p.action(f), () => !saving?.value); // Do not accept files while saving
</script>

<template>
  <label ref="el" class="thumb add" :class="{ busy, over }"><Icon n="camera" /><span class="small">{{ over ? tr('Drop to add') : tr('Add photo') }}</span><input type="file" accept="image/*" multiple class="pick" :aria-label="tr('Take or choose a photo')" :disabled="busy" @change="pick"></label>
  <p v-if="DESKTOP" class="small mute hint">{{ tr('You can also drag photos in, or press {key} to paste.', { key: PASTE_KEY }) }}</p>
</template>
