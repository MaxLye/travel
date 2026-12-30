<script setup lang="ts">
import { ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import PasswordField from '../components/PasswordField.vue';
import { tr } from '../lib/i18n.ts';
const p = defineProps<{ title: string; text: string; yes: string; bad?: boolean; action: (password: string) => unknown }>(), emit = defineEmits<{ close: [] }>(), password = ref('');
async function go() { await p.action(password.value); emit('close'); }
</script>

<template>
  <BaseModal help="none" :title="title" @close="emit('close')">
    <ActForm :action="go">
      <p>{{ text }}</p>
      <PasswordField v-model="password" />
      <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('Cancel') }}</button><button class="btn" :class="bad ? 'bad' : 'main'">{{ yes }}</button></div>
    </ActForm>
  </BaseModal>
</template>
