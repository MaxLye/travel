<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import Album from '../components/Album.vue';
import TopBar from '../components/TopBar.vue';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
const route = useRoute(), session = useSession(), uid = computed(() => Number(route.params.uid)), me = session.me!.user.id;
const room = computed(() => `d:${Math.min(me, uid.value)}:${Math.max(me, uid.value)}`), name = computed(() => session.nick(uid.value, session.me!.dms.find(d => d.user_id === uid.value)?.name) || tr('私讯'));
</script>

<template><TopBar :title="tr('跟 {name} 的相簿', { name })" :back="`/dm/${uid}`"><RouterLink class="btn sm wide" :to="`/dm/${uid}`">{{ tr('回到聊天') }}</RouterLink></TopBar><Album :key="room" :room="room" :name="name" :chat="`/dm/${uid}`" /></template>
