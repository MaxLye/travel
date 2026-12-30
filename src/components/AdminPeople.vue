<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import Avatar from './Avatar.vue';
import Btn from './Btn.vue';
import PasswordDialog from '../dialogs/PasswordDialog.vue';
import TempPassDialog from '../dialogs/TempPassDialog.vue';
import { api } from '../lib/api.ts';
import { say, tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { AdminPeople, AdminPerson, TempPass } from '../../shared/types.ts';
// For resetting the password of someone who forgot it
const ui = useUi(), q = ref(''), list = ref<AdminPerson[]>([]), total = ref(0), more = ref(false), state = ref(tr('Loading…'));
let asked = 0, wait: ReturnType<typeof setTimeout> | undefined;
async function load(next = false) {
  const me = ++asked, last = next ? list.value.at(-1)?.id : 0;
  try { const r = await api<AdminPeople>('GET', `/admin/people?q=${encodeURIComponent(q.value)}${last ? '&before=' + last : ''}`); if (me !== asked) return; list.value = next ? [...list.value, ...r.people] : r.people; more.value = r.more; total.value = r.total; state.value = r.people.length || next ? '' : tr('Person not found'); } catch (e) { if (me === asked) { list.value = []; more.value = false; state.value = (e as Error).message; } }
}
const reset = (p: AdminPerson) => ui.open(PasswordDialog, { title: tr('Reset {name}’s password?', { name: p.name }), text: tr('First make sure it is really them asking. Their old password stops working right away and every device is signed out.'), yes: tr('Reset password'), bad: true,
  action: async (password: string) => { const temp = await api<TempPass>('POST', `/admin/people/${p.id}/password`, { password }); ui.open(TempPassDialog, { name: p.name, temp }); } });
onMounted(load); watch(q, () => { clearTimeout(wait); wait = setTimeout(load, 250); });
</script>

<template>
  <div class="stack">
    <p class="mute">{{ say(tr('If someone forgets their password, you can give them a temporary one.'), total && tr('{n} person in total. || {n} people in total.', { n: total })) }}</p>
    <input v-model="q" type="search" maxlength="100" autocomplete="off" :aria-label="tr('Search name or account')" :placeholder="tr('Search name or account')">
    <p v-if="state" class="card mute">{{ state }}</p>
    <div v-else class="list"><div v-for="p in list" :key="p.id"><Avatar :id="p.id" :name="p.name" /><div class="grow"><div class="row wrap" style="gap:4px 6px"><h3>{{ p.name }}</h3><span v-if="p.admin" class="tag gold">{{ tr('Site admin') }}</span></div><div class="small mute clip">{{ p.login }}</div></div><button v-if="!p.admin" type="button" class="btn sm" :aria-label="tr('Reset {name}’s password', { name: p.name })" @click="reset(p)">{{ tr('Reset password') }}</button></div></div>
    <div v-if="more"><Btn :action="() => load(true)">{{ tr('Show more') }}</Btn></div>
  </div>
</template>
