<script setup lang="ts">
import { computed } from 'vue';
import { useBlobs } from '../lib/blobs.ts';
import { tr } from '../lib/i18n.ts';
import { api } from '../lib/api.ts';
import { titleOf } from '../lib/format.ts';
import { MAX_PHOTOS, photoUrl, shrink } from '../lib/photo.ts';
import { useViewer, type Shot } from '../lib/viewer.ts';
import { useGroup } from '../stores/group.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
import PickButton from './PickButton.vue';
import type { ExpenseView } from '../../shared/types.ts';
const p = defineProps<{ e: ExpenseView }>(), group = useGroup(), ui = useUi(), sync = useSync(), src = useBlobs();
// 还没同步的照片：可能是离线新增的账目（用 ref 对应），也可能是加到已有的账目
const key = computed(() => sync.items.find(i => i.id === p.e.item)?.key), wait = computed(() => sync.left.filter(i => i.kind === 'photo' && (i.eid ? i.eid === p.e.id : i.ref === key.value))), total = computed(() => p.e.photos.length + wait.value.length);
const url = (id: number) => photoUrl(group.id!, p.e.id, id), remove = (id: number) => { const u = url(id); ui.confirm(tr('移除这张照片？'), tr('照片会从账目移除，时间线会留下移除记录。'), tr('移除'), async () => { await api('DELETE', u); await group.refresh(); }); };
const view = useViewer(() => {
  const pay = p.e.kind === 'transfer', title = pay ? tr('照片') : tr('收据照片'), alt = tr('{title} 的照片', { title: titleOf(p.e) }), text = tr('移除这张照片'), may = p.e.may_edit || (p.e.confirm_by && p.e.may_photo);
  return [...p.e.photos.map((id): Shot => ({ key: 'e' + id, url: '/api' + url(id), title, alt, name: `${titleOf(p.e)}-${pay ? tr('照片') : tr('收据')}-${id}`, remove: may ? { text, run: () => remove(id) } : undefined })), ...wait.value.map((i): Shot => ({ key: 'w' + i.id, url: src(i), title, alt, sub: tr('还没同步的照片'), remove: { text, run: () => sync.drop(i) } }))];
});
async function add(files: File[]) {
  let queued = false;
  try { for (const f of files) if ((await sync.addPhoto(group.id!, p.e.id > 0 ? { eid: p.e.id } : { ref: key.value }, await shrink(f))).queued) queued = true; ui.toast(queued ? tr('已存在这台装置，连上网络就会自动同步') : tr('照片已加入')); } finally { await group.refresh().catch(() => {}); }
}
</script>

<template>
  <div class="thumbs">
    <button v-for="(id, i) in e.photos" :key="id" type="button" class="thumb" :aria-label="tr('查看第 {n} 张照片', { n: i + 1 })" @click="view('e' + id)"><img :src="'/api' + url(id)" alt="" loading="lazy"></button>
    <div v-for="(i, k) in wait" :key="'w' + i.id" class="thumb later" :title="i.error"><button type="button" class="see" :aria-label="tr('查看第 {n} 张照片', { n: e.photos.length + k + 1 })" @click="view('w' + i.id)"><img :src="src(i)" :alt="tr('还没同步的照片')"></button><button type="button" class="del" :aria-label="tr('移除这张照片')" @click="sync.drop(i)"><Icon n="x" /></button></div>
    <PickButton v-if="e.may_photo && total < MAX_PHOTOS" :action="add" />
    <p v-if="!e.may_photo && !total" class="small mute">{{ tr('没有照片') }}</p>
  </div>
</template>
