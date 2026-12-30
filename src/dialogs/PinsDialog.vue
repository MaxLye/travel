<script setup lang="ts">
import { computed, watch } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import Said from '../components/Said.vue';
import Veil from '../components/Veil.vue';
import VoiceBubble from '../components/VoiceBubble.vue';
import { when } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useVeil } from '../lib/veil.ts';
import { chatShot, useViewer } from '../lib/viewer.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Pin } from '../../shared/types.ts';
// list() and may() are functions, so this updates when others pin or unpin
const p = defineProps<{ list: () => Pin[]; may: () => boolean; jump: (id: number) => unknown; unpin: (m: Pin) => unknown }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), rows = computed(() => p.list()), veil = useVeil(), { veiled, show } = veil, view = useViewer(() => rows.value.filter(m => m.kind === 'image').map(chatShot), { veil });
const who = (id: number, name: string) => id === session.me?.user.id ? tr('You') : session.nick(id, name);
function go(m: Pin) { emit('close'); ui.run(p.jump, m.id); }
watch(() => rows.value.length, n => { if (!n) emit('close'); });
</script>

<template>
  <BaseModal help="chat" :title="tr('Pinned messages')" @close="emit('close')">
    <div class="list pins"><div v-for="m in rows" :key="m.id" class="wrap">
      <div class="grow"><h3>{{ who(m.sender_id, m.sender_name) }}</h3>
        <Veil v-if="veiled(m)" @show="show(m)" />
        <button v-else-if="m.kind === 'image'" type="button" class="pic" :aria-label="tr('View larger')" @click="view('m' + m.id)"><img :src="`/api/image/${m.id}`" :alt="tr('Photo from {name}', { name: who(m.sender_id, m.sender_name) })" loading="lazy"></button>
        <VoiceBubble v-else-if="m.kind === 'voice'" :m="m" /><div v-else-if="m.kind === 'poll'" class="full">📊 {{ m.body }}</div><div v-else class="full"><Said :body="m.body" /></div>
        <div class="small mute">{{ tr('Sent {time}, pinned by {name}', { time: when(m.at), name: m.by_id === session.me?.user.id ? tr('you') : session.nick(m.by_id, m.by_name) }) }}</div>
      </div>
      <button type="button" class="btn sm" @click="go(m)">{{ tr('Go to message') }}</button><Btn v-if="may()" class="sm" :action="() => unpin(m)">{{ tr('Unpin') }}</Btn>
    </div></div>
  </BaseModal>
</template>
