<script setup lang="ts">
import { reactive } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Member } from '../../shared/types.ts';
// Give someone a name only I can see; m.own is their own name (or m.name if there is no nickname yet)
const p = defineProps<{ m: Pick<Member, 'id' | 'name' | 'own'> }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), own = p.m.own || p.m.name, f = reactive({ name: p.m.own ? p.m.name : '' });
async function save() { await api('PUT', `/me/aliases/${p.m.id}`, { name: f.name }); await session.load(); emit('close'); ui.toast(f.name.trim() ? tr('Saved') : tr('Back to the original name')); }
</script>

<template>
  <BaseModal help="members" keep="ask" :title="tr('Nickname for {name}', { name: own })" @close="emit('close')">
    <ActForm :action="save" :submit="tr('Save')">
      <label class="f">{{ tr('Nickname') }}<input v-model="f.name" maxlength="40" :placeholder="own"></label>
      <p class="small mute">{{ tr('Only you can see it. They won’t know, and everyone else still sees the original name. Leave it empty to go back to the original.') }}</p>
    </ActForm>
  </BaseModal>
</template>
