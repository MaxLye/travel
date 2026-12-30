<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import Album from '../components/Album.vue';
import TopBar from '../components/TopBar.vue';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
const route = useRoute(), session = useSession(), id = computed(() => Number(route.params.cid)), name = computed(() => session.titleOf(session.circle(id.value)) || tr('小群'));
</script>

<template><TopBar :title="tr('{name} 的相簿', { name })" :back="`/s/${id}`"><RouterLink class="btn sm wide" :to="`/s/${id}`">{{ tr('回到聊天') }}</RouterLink></TopBar><Album :key="id" :room="`s:${id}`" :name="name" :chat="`/s/${id}`" /></template>
