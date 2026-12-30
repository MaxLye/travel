<script setup lang="ts">
import ChatRoom from '../components/ChatRoom.vue';
import { useGroup } from '../stores/group.ts';
const group = useGroup();
</script>

<template><ChatRoom :room="`g:${group.id}`" :muted="group.data!.me.muted" /></template>
