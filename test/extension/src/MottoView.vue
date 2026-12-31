<script setup lang="ts">
import { ref } from 'vue';
import ActForm from '../../../src/components/ActForm.vue';
import TopBar from '../../../src/components/TopBar.vue';
import { api } from '../../../src/lib/api.ts';
import { tr } from '../../../src/lib/i18n.ts';
import { useSession } from '../../../src/stores/session.ts';
import { useUi } from '../../../src/stores/ui.ts';
const session = useSession(), ui = useUi(), motto = ref(session.me!.user.motto || '');
async function save() { await api('PUT', '/me/motto', { motto: motto.value }); await session.load(); ui.toast(tr('Saved')); }
</script>

<template>
  <TopBar :title="tr('My motto')" back="/me" />
  <ActForm class="card stack" :action="save" :submit="tr('Save')"><label class="f">{{ tr('My motto') }}<input v-model="motto" name="motto"></label></ActForm>
</template>
