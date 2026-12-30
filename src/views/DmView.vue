<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import Avatar from '../components/Avatar.vue';
import ChatRoom from '../components/ChatRoom.vue';
import Icon from '../components/Icon.vue';
import TopBar from '../components/TopBar.vue';
import { tr } from '../lib/i18n.ts';
import { useBack } from '../lib/room.ts';
import { useSession } from '../stores/session.ts';
import type { Peer } from '../../shared/types.ts';
const route = useRoute(), session = useSession(), peer = ref<Peer | null>(null), uid = computed(() => Number(route.params.uid)), me = session.me!.user.id, back = useBack();
const room = computed(() => `d:${Math.min(me, uid.value)}:${Math.max(me, uid.value)}`), name = computed(() => session.nick(uid.value, peer.value?.id === uid.value ? peer.value.name : session.me!.dms.find(d => d.user_id === uid.value)?.name) || tr('Direct messages'));
</script>

<template><TopBar :title="name" :back="back"><template #face><Avatar :id="uid" open :name="name" :own="session.face(uid) ?? (peer?.id === uid ? peer.avatar : null)" /></template><RouterLink class="btn sm" :to="`/dm/${uid}/album`" :aria-label="tr('Album')"><Icon n="album" /><span>{{ tr('Album') }}</span></RouterLink></TopBar><p v-if="peer?.photos_due" class="keepbar">{{ tr('Older photos will be deleted automatically from {date}. Download any you want to keep.', { date: peer.photos_due }) }} <RouterLink :to="`/dm/${uid}/album`">{{ tr('Open album') }}</RouterLink></p><ChatRoom :key="room" :room="room" @peer="peer = $event" /></template>
