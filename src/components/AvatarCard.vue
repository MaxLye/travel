<script setup lang="ts">
// My avatar: choose, drop or paste a photo, crop it to a square, then upload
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
async function save(blob: Blob) { await api('POST', '/me/avatar', blob, { 'Content-Type': 'image/webp' }); await reload(); ui.toast(tr('Photo updated')); }
const { busy, over, pick } = useDrop(el, async ([f]) => ui.open(FaceDialog, { src: await openPhoto(f), save }));
async function drop() { await api('DELETE', '/me/avatar'); await reload(); ui.toast(tr('Photo removed')); }
</script>

<template>
  <section ref="el" class="card row facecard" :class="{ over }"><Avatar open :id="session.me!.user.id" :name="session.me!.user.name" />
    <div class="grow stack xs"><h2>{{ tr('Profile photo') }}</h2><p class="small mute">{{ tr('People in your trips can see it. A new photo replaces the old one, and the old one isn’t kept.') }}</p>
      <div class="row wrap" style="gap:8px"><label class="btn sm main" :class="{ busy }">{{ over ? tr('Drop to add') : session.me!.user.avatar ? tr('Change photo') : tr('Upload photo') }}<input type="file" accept="image/*" class="pick" :disabled="busy" @change="pick"></label>
        <Btn v-if="session.me!.user.avatar" class="sm" :action="drop">{{ tr('Remove') }}</Btn></div>
      <p v-if="DESKTOP" class="small mute hint">{{ tr('You can also drag photos in, or press {key} to paste.', { key: PASTE_KEY }) }}</p></div>
  </section>
</template>
