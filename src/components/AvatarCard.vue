<script setup lang="ts">
// 自己的头像：选照片、拖进来或贴上，先裁成正方形再上传
import { useTemplateRef } from 'vue';
import FaceDialog from '../dialogs/FaceDialog.vue';
import { api } from '../lib/api.ts';
import { DESKTOP, PASTE_KEY, useDrop } from '../lib/drop.ts';
import { tr } from '../lib/i18n.ts';
import { openPhoto } from '../lib/photo.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import Avatar from './Avatar.vue';
import Btn from './Btn.vue';
const session = useSession(), group = useGroup(), ui = useUi(), el = useTemplateRef('el');
const reload = () => Promise.all([session.load(), group.refresh().catch(() => {})]);
async function save(blob: Blob) { await api('POST', '/me/avatar', blob, { 'Content-Type': 'image/webp' }); await reload(); ui.toast(tr('头像已更新')); }
const { busy, over, pick } = useDrop(el, async ([f]) => ui.open(FaceDialog, { src: await openPhoto(f), save }));
async function drop() { await api('DELETE', '/me/avatar'); await reload(); ui.toast(tr('头像已移除')); }
</script>

<template>
  <section ref="el" class="card row facecard" :class="{ over }"><Avatar open :id="session.me!.user.id" :name="session.me!.user.name" />
    <div class="grow stack xs"><h2>{{ tr('头像') }}</h2><p class="small mute">{{ tr('跟你同团的人看得到。换新的会直接盖掉旧的，旧图不会留着。') }}</p>
      <div class="row wrap" style="gap:8px"><label class="btn sm main" :class="{ busy }">{{ over ? tr('放开加入') : session.me!.user.avatar ? tr('换头像') : tr('上传头像') }}<input type="file" accept="image/*" class="pick" :disabled="busy" @change="pick"></label>
        <Btn v-if="session.me!.user.avatar" class="sm" :action="drop">{{ tr('移除') }}</Btn></div>
      <p v-if="DESKTOP" class="small mute hint">{{ tr('也可以把照片拖进来，或按 {key} 贴上。', { key: PASTE_KEY }) }}</p></div>
  </section>
</template>
