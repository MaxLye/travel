<script setup lang="ts">
// Choose photos in the expense form first; they are uploaded once the expense is saved
import { onBeforeUnmount } from 'vue';
import { tr } from '../lib/i18n.ts';
import { MAX_PHOTOS, shrink } from '../lib/photo.ts';
import { useViewer } from '../lib/viewer.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
import PickButton from './PickButton.vue';
import type { Pic } from '../lib/item.ts';
type Shot = Pic & { url?: string }; // url: the address used for the preview here
const list = defineModel<Shot[]>({ required: true }), p = defineProps<{ room: number }>(), ui = useUi();
async function add(files: File[]) {
  for (const f of files) {
    if (list.value.length >= p.room) { ui.toast(tr('Each expense can have at most {n} photos.', { n: MAX_PHOTOS })); break; }
    const blob = await shrink(f); list.value.push({ blob, url: URL.createObjectURL(blob) });
  }
}
function remove(x: Shot) { URL.revokeObjectURL(x.url!); list.value.splice(list.value.indexOf(x), 1); }
const view = useViewer(() => list.value.map(x => ({ key: x.url!, url: x.url!, title: tr('Photo to upload'), remove: { text: tr('Remove this photo'), run: () => remove(x) } })));
onBeforeUnmount(() => list.value.forEach(x => URL.revokeObjectURL(x.url!)));
</script>

<template>
  <div class="thumbs">
    <div v-for="(x, i) in list" :key="x.url" class="thumb"><button type="button" class="see" :aria-label="tr('View photo {n}', { n: i + 1 })" @click="view(x.url!)"><img :src="x.url" :alt="tr('Photo to upload')"></button><button type="button" class="del" :aria-label="tr('Remove this photo')" @click="remove(x)"><Icon n="x" /></button></div>
    <PickButton v-if="list.length < room" :action="add" />
  </div>
</template>
