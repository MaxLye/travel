<script setup lang="ts">
// Group chat
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ChatRoom from '../components/ChatRoom.vue';
import Icon from '../components/Icon.vue';
import TopBar from '../components/TopBar.vue';
import CircleDialog from '../dialogs/CircleDialog.vue';
import { tr } from '../lib/i18n.ts';
import { useBack } from '../lib/room.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
const route = useRoute(), router = useRouter(), session = useSession(), ui = useUi(), id = computed(() => Number(route.params.cid)), c = computed(() => session.circle(id.value)), back = useBack();
// I left, or the owner removed me
watch(() => [id.value, !!c.value], ([i, on], [was, had]) => { if (session.me && i === was && had && !on) { ui.toast(tr('You’re no longer in this group')); router.replace('/'); } });
</script>

<template><TopBar :title="session.titleOf(c) || tr('Group')" :back="back"><template v-if="c"><RouterLink class="btn sm" :to="`/s/${id}/album`" :aria-label="tr('Album')"><Icon n="album" /><span>{{ tr('Album') }}</span></RouterLink><button type="button" class="icon" :aria-label="tr('Group settings')" @click="ui.open(CircleDialog, { id })"><Icon n="gear" /></button></template></TopBar><p v-if="c?.photos_due" class="keepbar">{{ tr('Older photos will be deleted automatically from {date}. Download any you want to keep.', { date: c.photos_due }) }} <RouterLink :to="`/s/${id}/album`">{{ tr('Open album') }}</RouterLink></p><ChatRoom :key="id" :room="`s:${id}`" :muted="!!c?.people.find(u => u.id === session.me!.user.id)?.muted" /></template>
