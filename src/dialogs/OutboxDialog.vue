<script setup lang="ts">
import { watch } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import { titleOf, when } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import ConflictDialog from './ConflictDialog.vue';
import type { Item } from '../stores/sync.ts';
const emit = defineEmits<{ close: [] }>(), sync = useSync(), ui = useUi(), session = useSession(), group = useGroup();
watch(() => sync.left.length, n => { if (!n) emit('close'); });
const VERB = { create: 'Add: {x}', update: 'Edit: {x}', delete: 'Delete: {x}' };
const name = (i: Item) => i.kind === 'msg' ? tr('Message: {x}', { x: (i.show || i.body)!.slice(0, 40) }) : i.kind === 'image' ? tr('Photo') : i.kind === 'voice' ? tr('Voice message') : i.kind === 'photo' ? tr('Photos') : tr(VERB[i.gone ? 'delete' : i.kind], { x: titleOf((i.mine || i.base)!) });
const where = (i: Item) => session.me?.groups.find(g => g.id === i.gid || i.room === 'g:' + g.id)?.name || session.talks.find(t => t.room === i.room)?.name;
const drop = (i: Item) => ui.confirm(tr('Discard this change?'), tr('It’s only on this device and can’t be recovered.'), tr('Discard#edit'), async () => { await sync.drop(i); });
async function look(i: Item) { if (group.id !== i.gid) await group.load(i.gid!); ui.open(ConflictDialog, { id: i.id }); }
</script>

<template>
  <BaseModal help="history" :title="tr('Waiting to sync')" @close="emit('close')">
    <p class="small mute">{{ sync.online ? tr('These are sent automatically once you’re online. You don’t need to press anything.') : tr('You’re offline. These are sent when you open the app with a connection. Please don’t clear your browser data.') }}</p>
    <div class="list"><div v-for="i in sync.left" :key="i.id" class="wrap">
      <div class="grow"><h3>{{ name(i) }}</h3><div class="small mute">{{ [where(i), when(i.at)].filter(Boolean).join(' · ') }}</div><div v-if="i.state === 'error'" class="small out">{{ tr('Couldn’t sync: {x}', { x: i.error! }) }}</div><div v-else-if="i.state === 'conflict'" class="small out">{{ tr('You and someone else changed the same thing. Choose which to keep.') }}</div></div>
      <Btn v-if="i.state === 'conflict'" class="sm main" :action="() => look(i)">{{ tr('Compare') }}</Btn>
      <template v-else><Btn v-if="i.state === 'error'" class="sm" :action="() => sync.retry(i)">{{ tr('Try again') }}</Btn><button type="button" class="btn sm bad" @click="drop(i)">{{ tr('Discard#edit') }}</button></template>
    </div></div>
  </BaseModal>
</template>
