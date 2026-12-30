<script setup lang="ts">
import { tr } from '../lib/i18n.ts';
import Icon from './Icon.vue';
defineEmits<{ show: [] }>();
</script>

<template><div class="veil"><span><Icon n="flag" />{{ tr('这则讯息被检举了，内容先遮住') }}</span><button type="button" class="btn sm" @click="$emit('show')">{{ tr('显示内容') }}</button></div></template>
