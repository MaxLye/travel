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
// list()、may() 是函式，别人钉选或取消时这里会跟着更新
const p = defineProps<{ list: () => Pin[]; may: () => boolean; jump: (id: number) => unknown; unpin: (m: Pin) => unknown }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), rows = computed(() => p.list()), veil = useVeil(), { veiled, show } = veil, view = useViewer(() => rows.value.filter(m => m.kind === 'image').map(chatShot), { veil });
const who = (id: number, name: string) => id === session.me?.user.id ? tr('你#start') : session.nick(id, name);
function go(m: Pin) { emit('close'); ui.run(p.jump, m.id); }
watch(() => rows.value.length, n => { if (!n) emit('close'); });
</script>

<template>
  <BaseModal help="chat" :title="tr('钉选讯息')" @close="emit('close')">
    <div class="list pins"><div v-for="m in rows" :key="m.id" class="wrap">
      <div class="grow"><h3>{{ who(m.sender_id, m.sender_name) }}</h3>
        <Veil v-if="veiled(m)" @show="show(m)" />
        <button v-else-if="m.kind === 'image'" type="button" class="pic" :aria-label="tr('看大图')" @click="view('m' + m.id)"><img :src="`/api/image/${m.id}`" :alt="tr('{name} 传的图片', { name: who(m.sender_id, m.sender_name) })" loading="lazy"></button>
        <VoiceBubble v-else-if="m.kind === 'voice'" :m="m" /><div v-else-if="m.kind === 'poll'" class="full">📊 {{ m.body }}</div><div v-else class="full"><Said :body="m.body" /></div>
        <div class="small mute">{{ tr('{time} 的讯息，{name} 钉选', { time: when(m.at), name: m.by_id === session.me?.user.id ? tr('你') : session.nick(m.by_id, m.by_name) }) }}</div>
      </div>
      <button type="button" class="btn sm" @click="go(m)">{{ tr('跳到这则') }}</button><Btn v-if="may()" class="sm" :action="() => unpin(m)">{{ tr('取消钉选') }}</Btn>
    </div></div>
  </BaseModal>
</template>
