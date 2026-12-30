<script setup lang="ts">
import { tr } from '../lib/i18n.ts';
import Icon from './Icon.vue';
defineEmits<{ show: [] }>();
</script>

<template><div class="veil"><span><Icon n="flag" />{{ tr('This message was reported, so it’s hidden') }}</span><button type="button" class="btn sm" @click="$emit('show')">{{ tr('Show') }}</button></div></template>
