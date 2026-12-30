<script setup lang="ts">
import Album from '../components/Album.vue';
import Icon from '../components/Icon.vue';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
const group = useGroup();
</script>

<template><div class="row" style="gap:4px;margin:0 0 10px -8px"><RouterLink class="icon" :to="`/g/${group.id}/chat`" :aria-label="tr('Back to chat')"><Icon n="back" /></RouterLink><h2>{{ tr('Album') }}</h2></div><Album :room="`g:${group.id}`" :name="group.data!.group.name" :chat="`/g/${group.id}/chat`" :group="group.data!" /></template>
