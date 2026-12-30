<script setup lang="ts">
// 小群聊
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
// 自己离开了，或被群主移出
watch(() => [id.value, !!c.value], ([i, on], [was, had]) => { if (session.me && i === was && had && !on) { ui.toast(tr('你已经不在这个小群了')); router.replace('/'); } });
</script>

<template><TopBar :title="session.titleOf(c) || tr('小群')" :back="back"><template v-if="c"><RouterLink class="btn sm" :to="`/s/${id}/album`"><Icon n="album" />{{ tr('相簿') }}</RouterLink><button type="button" class="icon" :aria-label="tr('小群的设定')" @click="ui.open(CircleDialog, { id })"><Icon n="gear" /></button></template></TopBar><p v-if="c?.photos_due" class="keepbar">{{ tr('比较早的图片会从 {date} 起自动删除，想保留的请先下载。', { date: c.photos_due }) }} <RouterLink :to="`/s/${id}/album`">{{ tr('去相簿') }}</RouterLink></p><ChatRoom :key="id" :room="`s:${id}`" :muted="!!c?.people.find(u => u.id === session.me!.user.id)?.muted" /></template>
