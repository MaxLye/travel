<script setup lang="ts">
// 记账表单里先选好照片，账目存好后才上传
import { onBeforeUnmount } from 'vue';
import { tr } from '../lib/i18n.ts';
import { MAX_PHOTOS, shrink } from '../lib/photo.ts';
import { useViewer } from '../lib/viewer.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
import PickButton from './PickButton.vue';
import type { Pic } from '../lib/item.ts';
type Shot = Pic & { url?: string }; // url：这里预览用的网址
const list = defineModel<Shot[]>({ required: true }), p = defineProps<{ room: number }>(), ui = useUi();
async function add(files: File[]) {
  for (const f of files) {
    if (list.value.length >= p.room) { ui.toast(tr('每笔账目最多 {n} 张照片', { n: MAX_PHOTOS })); break; }
    const blob = await shrink(f); list.value.push({ blob, url: URL.createObjectURL(blob) });
  }
}
function remove(x: Shot) { URL.revokeObjectURL(x.url!); list.value.splice(list.value.indexOf(x), 1); }
const view = useViewer(() => list.value.map(x => ({ key: x.url!, url: x.url!, title: tr('待上传的照片'), remove: { text: tr('移除这张照片'), run: () => remove(x) } })));
onBeforeUnmount(() => list.value.forEach(x => URL.revokeObjectURL(x.url!)));
</script>

<template>
  <div class="thumbs">
    <div v-for="(x, i) in list" :key="x.url" class="thumb"><button type="button" class="see" :aria-label="tr('查看第 {n} 张照片', { n: i + 1 })" @click="view(x.url!)"><img :src="x.url" :alt="tr('待上传的照片')"></button><button type="button" class="del" :aria-label="tr('移除这张照片')" @click="remove(x)"><Icon n="x" /></button></div>
    <PickButton v-if="list.length < room" :action="add" />
  </div>
</template>
