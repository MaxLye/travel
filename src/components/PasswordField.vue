<script setup lang="ts">
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
const model = defineModel<string>(), login = useSession().me?.user.login;
</script>

<template><input type="text" name="username" autocomplete="username" :value="login" hidden><label class="f">{{ tr('Enter your password first') }}<input v-model="model" type="password" required maxlength="200" autocomplete="current-password"></label></template>
