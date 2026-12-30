<script setup lang="ts">
// 首页的私讯与小群，最近的在最上面
import { spell } from '../../shared/mention.ts';
import { tr } from '../lib/i18n.ts';
import { useNames } from '../lib/names.ts';
import { useSession } from '../stores/session.ts';
import Badge from './Badge.vue';
import TalkFace from './TalkFace.vue';
import type { Talk } from '../stores/session.ts';
const session = useSession(), name = useNames(), KIND = { image: '图片', voice: '语音讯息', deleted: '讯息已删除' };
function said(t: Talk) {
  if (!t.kind) return tr('还没有讯息'); const x = t.kind === 'text' ? t.small ? spell(t.last!, name) : t.last! : t.kind === 'poll' ? tr('投票：{x}', { x: t.last! }) : tr(KIND[t.kind as keyof typeof KIND]);
  return t.small ? tr('{name}：{text}', { name: t.sender_id === session.me!.user.id ? tr('你#start') : session.known(t.sender_id!) || '?', text: x }) : x;
}
</script>

<template>
  <div class="list"><RouterLink v-for="t in session.talks" :key="t.to" :to="t.to"><TalkFace :t="t" /><div class="grow"><h3 class="row" style="gap:8px"><span class="clip">{{ t.name }}</span><span v-if="t.small" class="small mute" style="flex:none;font-weight:400">{{ tr('{n} 人', { n: t.count! }) }}</span></h3><div class="small mute clip">{{ said(t) }}</div></div><Badge :n="t.n" :at="t.called" /></RouterLink></div>
</template>
