<script setup lang="ts">
// Direct messages and groups on the home page, most recent first
import { spell } from '../../shared/mention.ts';
import { tr } from '../lib/i18n.ts';
import { useNames } from '../lib/names.ts';
import { useSession } from '../stores/session.ts';
import Badge from './Badge.vue';
import TalkFace from './TalkFace.vue';
import type { Talk } from '../stores/session.ts';
const session = useSession(), name = useNames(), KIND = { image: 'Photo', voice: 'Voice message', deleted: 'Message deleted' };
function said(t: Talk) {
  if (!t.kind) return tr('No messages yet'); const x = t.kind === 'text' ? t.small ? spell(t.last!, name) : t.last! : t.kind === 'poll' ? tr('Poll: {x}', { x: t.last! }) : tr(KIND[t.kind as keyof typeof KIND]);
  return t.small ? tr('{name}: {text}', { name: t.sender_id === session.me!.user.id ? tr('You') : session.known(t.sender_id!) || '?', text: x }) : x;
}
</script>

<template>
  <div class="list"><RouterLink v-for="t in session.talks" :key="t.to" :to="t.to"><TalkFace :t="t" /><div class="grow"><h3 class="row" style="gap:8px"><span class="clip">{{ t.name }}</span><span v-if="t.small" class="small mute" style="flex:none;font-weight:400">{{ tr('{n} person || {n} people', { n: t.count! }) }}</span></h3><div class="small mute clip">{{ said(t) }}</div></div><Badge :n="t.n" :at="t.called" /></RouterLink></div>
</template>
