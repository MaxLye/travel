<script setup lang="ts">
import { onMounted, ref } from 'vue';
import ActForm from './ActForm.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { Settings } from '../../shared/types.ts';
// Retention, currencies and map keys are set in environment variables by the person hosting it, not here (see .env.example)
const ui = useUi(), contact = ref(''), ready = ref(false), error = ref('');
onMounted(async () => { try { contact.value = (await api<Settings>('GET', '/admin/site')).contact; ready.value = true; } catch (e) { error.value = (e as Error).message; } });
async function save() { await api('PUT', '/admin/site', { contact: contact.value }); ui.toast(tr('Saved')); }
</script>

<template>
  <p v-if="!ready" class="card mute">{{ error || tr('Loading…') }}</p>
  <ActForm v-else class="card stack" :action="save" :submit="tr('Save')">
    <label class="f">{{ tr('Public contact') }}<input v-model="contact" name="contact" maxlength="200" autocomplete="off" :placeholder="tr('For example, a support email')"></label>
    <p class="small mute">{{ tr('Shown publicly in the privacy notice and terms. Don’t use a private email or phone number.') }}</p>
  </ActForm>
</template>
