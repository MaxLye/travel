<script setup lang="ts">
import BaseModal from '../components/BaseModal.vue';
import RecoveryCodes from '../components/RecoveryCodes.vue';
import { tr } from '../lib/i18n.ts';
defineProps<{ codes: string[] }>();
const emit = defineEmits<{ close: [] }>();
</script>

<template><BaseModal help="me" keep="lock" :title="tr('New backup codes')" @close="emit('close')"><RecoveryCodes :codes="codes" /><button type="button" class="btn main" @click="emit('close')">{{ tr('I’ve saved them') }}</button></BaseModal></template>
