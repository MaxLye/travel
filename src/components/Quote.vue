<script setup lang="ts">
// The message being replied to: who said what (with a thumbnail for photos)
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import Said from './Said.vue';
import type { Pin, Reply } from '../../shared/types.ts';
const p = defineProps<{ q: Reply | (Pin & { [k in 'early' | 'deleted' | 'gone']?: undefined }); replying?: boolean }>(), session = useSession();
const own = () => p.q.sender_id === session.me?.user.id, name = () => own() ? tr('You') : session.nick(p.q.sender_id, p.q.sender_name);
const text = () => p.q.early ? tr('A message from before you joined') : p.q.deleted ? tr('Message deleted') : p.q.flagged ? tr('Reported message (hidden)') : p.q.gone ? tr('This photo has expired and was deleted automatically') : p.q.kind === 'poll' ? `📊 ${p.q.body}` : p.q.kind === 'voice' ? `🎤 ${tr('Voice message')}` : `📷 ${tr('Photo')}`;
</script>

<template>
  <img v-if="q.kind === 'image' && !q.gone && !q.deleted && !q.flagged" :src="`/api/image/${q.id}`" alt="" loading="lazy">
  <span class="grow"><b>{{ !replying ? name() : own() ? tr('Replying to yourself') : tr('Replying to {name}', { name: name() }) }}</b><span class="said"><Said v-if="q.kind === 'text' && !q.early && !q.deleted && !q.flagged" :body="q.body" /><template v-else>{{ text() }}</template></span></span>
</template>
