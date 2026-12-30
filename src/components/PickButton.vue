<script setup lang="ts">
import { inject, useTemplateRef, type Ref } from 'vue';
import { DESKTOP, PASTE_KEY, useDrop } from '../lib/drop.ts';
import { tr } from '../lib/i18n.ts';
import Icon from './Icon.vue';
const p = defineProps<{ action: (files: File[]) => unknown }>(), el = useTemplateRef('el'), saving = inject<Ref<boolean> | null>('modalBusy', null);
const { busy, over, pick } = useDrop(el, f => p.action(f), () => !saving?.value); // 正在保存时不收
</script>

<template>
  <label ref="el" class="thumb add" :class="{ busy, over }"><Icon n="camera" /><span class="small">{{ over ? tr('放开加入') : tr('加照片') }}</span><input type="file" accept="image/*" multiple class="pick" :aria-label="tr('拍照或选择照片')" :disabled="busy" @change="pick"></label>
  <p v-if="DESKTOP" class="small mute hint">{{ tr('也可以把照片拖进来，或按 {key} 贴上。', { key: PASTE_KEY }) }}</p>
</template>
