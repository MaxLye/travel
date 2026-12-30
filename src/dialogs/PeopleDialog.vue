<script setup lang="ts">
// Start a group, or add people to one (id is the group). The server decides who can be chosen: people in the same trips, and people who have written to me
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import ActForm from '../components/ActForm.vue';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Person } from '../../shared/types.ts';
const p = defineProps<{ id?: number }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), router = useRouter();
const got = ref<Person[] | null>(null), error = ref(''), sel = ref(new Set<number>()), name = ref(''), find = ref('');
async function load() { error.value = ''; try { got.value = await api<Person[]>('GET', '/me/people'); } catch (e) { error.value = (e as Error).message; } }
onMounted(load);
const pool = computed(() => { const inside = new Set(p.id ? session.circle(p.id)?.people.map(x => x.id) : []); return (got.value || []).filter(u => !inside.has(u.id)).map(u => ({ ...u, own: u.name, name: session.nick(u.id, u.name) })); });
const shown = computed(() => { const q = find.value.trim().toLowerCase(); return pool.value.filter(u => !q || u.name.toLowerCase().includes(q) || u.own.toLowerCase().includes(q)); });
const toggle = (id: number) => { const s = new Set(sel.value); if (!s.delete(id)) s.add(id); sel.value = s; }, one = computed(() => !p.id && sel.value.size === 1 && pool.value.find(u => sel.value.has(u.id)));
async function save() {
  const users = [...sel.value]; if (one.value) { emit('close'); return router.push(`/dm/${one.value.id}`); } // Choosing just one person makes it a direct message
  if (p.id) { await api('POST', `/circles/${p.id}/members`, { users }); await session.load(); emit('close'); return ui.toast(tr('Added to the group')); }
  const { id } = await api<{ id: number }>('POST', '/circles', { users, name: name.value }); await session.load(); emit('close'); router.push(`/s/${id}`);
}
</script>

<template>
  <BaseModal help="talk" keep="ask" :title="p.id ? tr('Add people to the group') : tr('New group')" @close="emit('close')">
    <div v-if="error" class="empty stack"><p>{{ error }}</p><div><button type="button" class="btn" @click="load">{{ tr('Try again') }}</button></div></div>
    <p v-else-if="!got" class="empty">{{ tr('Loading…') }}</p>
    <p v-else-if="!pool.length" class="empty">{{ tr('There’s no one to add. You can add people who share a trip with you or have messaged you directly. While you’re muted in a trip, its members aren’t listed.') }}</p>
    <ActForm v-else :action="save">
      <p class="mute">{{ p.id ? tr('People you add only see messages sent after they join.') : tr('Only people in the group can see it, not even the trip owner. You can keep talking after you leave the trip.') }}</p>
      <label v-if="!p.id" class="f">{{ tr('Group name (optional)') }}<input v-model="name" maxlength="40" :placeholder="tr('Leave empty to show everyone’s names')"></label>
      <section class="stack"><h3>{{ tr('Choose people') }}</h3>
        <input v-if="pool.length > 8" v-model="find" type="search" :placeholder="tr('Search names')" :aria-label="tr('Search names')">
        <div class="people" role="group" :aria-label="tr('Choose people')"><button v-for="u in shown" :key="u.id" type="button" :aria-pressed="sel.has(u.id)" @click="toggle(u.id)"><Avatar :id="u.id" :name="u.name" :own="u.avatar" /><span>{{ u.name }}</span><Icon n="check" /></button></div></section>
      <button class="btn main" :disabled="!sel.size">{{ p.id ? tr('Add to group') : one ? tr('Message {name}', { name: one.name }) : sel.size ? tr('Start group ({n} people)', { n: sel.size + 1 }) : tr('New group') }}</button>
    </ActForm>
  </BaseModal>
</template>
