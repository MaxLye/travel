<script setup lang="ts">
// 被回复的那一则：谁说的、说了什么（图片带小图）
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import Said from './Said.vue';
import type { Pin, Reply } from '../../shared/types.ts';
const p = defineProps<{ q: Reply | (Pin & { [k in 'early' | 'deleted' | 'gone']?: undefined }); replying?: boolean }>(), session = useSession();
const own = () => p.q.sender_id === session.me?.user.id, name = () => own() ? tr('你') : session.nick(p.q.sender_id, p.q.sender_name);
const text = () => p.q.early ? tr('你加入之前的讯息') : p.q.deleted ? tr('讯息已删除') : p.q.flagged ? tr('被检举的讯息，内容已遮住') : p.q.gone ? tr('图片已超过保存期限，自动删除了') : p.q.kind === 'poll' ? `📊 ${p.q.body}` : p.q.kind === 'voice' ? `🎤 ${tr('语音讯息')}` : `📷 ${tr('图片')}`;
</script>

<template>
  <img v-if="q.kind === 'image' && !q.gone && !q.deleted && !q.flagged" :src="`/api/image/${q.id}`" alt="" loading="lazy">
  <span class="grow"><b>{{ !replying ? name() : own() ? tr('回复自己') : tr('回复 {name}', { name: name() }) }}</b><span class="said"><Said v-if="q.kind === 'text' && !q.early && !q.deleted && !q.flagged" :body="q.body" /><template v-else>{{ text() }}</template></span></span>
</template>
