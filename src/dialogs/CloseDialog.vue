<script setup lang="ts">
// Deleting my own account: see what will happen → enter the password (and code) → type the username. Only then is it deleted
import { computed, nextTick, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import PasswordField from '../components/PasswordField.vue';
import { api, isCached } from '../lib/api.ts';
import { money } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import type { ApiError } from '../lib/api.ts';
import type { GroupData } from '../../shared/types.ts';
interface Trip { id: number; name: string; base: string; net: number; people: { id: number; name: string }[]; owner: boolean; stuck: boolean }
const emit = defineEmits<{ close: [] }>(), session = useSession(), sync = useSync(), ui = useUi(), my = session.me!.user.id, login = session.me!.user.login;
const step = ref(1), trips = ref<Trip[] | null>(null), twofa = ref(false), sure = ref(false), f = reactive({ password: '', code: '', login: '' }), owners = reactive<Record<number, number | ''>>({}), error = ref(''), el = useTemplateRef<HTMLElement>('el');
let pass = '';
async function load() {
  error.value = '';
  try {
    const [sec, ...list] = await Promise.all([api<{ twofa: boolean }>('GET', '/me/security'), ...session.me!.groups.map(g => api<GroupData>('GET', `/groups/${g.id}`))]);
    if (list.some(isCached)) throw new Error(tr('No connection. Please try again later.')); // The latest expenses are needed to decide
    twofa.value = sec.twofa;
    trips.value = list.map(d => {
      const on = d.members.filter(m => m.status === 'active' && m.id !== my), people = on.filter(m => !m.is_ward).map(m => ({ id: m.id, name: session.nick(m.id, m.name) }));
      return { id: d.group.id, name: d.group.name, base: d.group.base, net: d.households.find(h => h.user_id === my)?.net || 0, people, owner: d.me.owner, stuck: people.length > 0 && on.some(m => m.guardian_id === my) };
    });
    for (const t of trips.value) if (t.owner && t.people.length) owners[t.id] ??= '';
  } catch (e) { error.value = (e as Error).message; }
}
onMounted(load);
const ok = computed(() => trips.value && sure.value && !trips.value.some(t => t.stuck || (t.owner && t.people.length && !owners[t.id])));
watch(step, async () => { await nextTick(); el.value?.querySelector<HTMLInputElement>('input:not([hidden])')?.focus(); });
async function check() { pass = (await api<{ step: string }>('POST', '/me/delete/check', { password: f.password, code: f.code || undefined, owners })).step; f.password = f.code = ''; step.value = 3; }
async function remove() {
  try { await api('POST', '/me/delete', { step: pass, login: f.login, owners }); } catch (e) { if ((e as ApiError).status === 400 && f.login.trim().toLowerCase() === login.toLowerCase()) step.value = 1, load(); throw e; } // Something changed along the way, so start over
  emit('close'); await session.closed(); ui.toast(tr('Account deleted'));
}
</script>

<template>
  <BaseModal help="me" keep="ask" :title="tr('Delete account')" @close="emit('close')">
    <div ref="el" class="stack">
      <p class="small mute">{{ tr('Step {n} of 3', { n: step }) }}</p>
      <p v-if="error">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('Try again') }}</button></p>
      <p v-else-if="!trips" class="mute">{{ tr('Loading…') }}</p>
      <ActForm v-else-if="step === 1" key="1" :action="async () => { step = 2; }">
        <p><b>{{ tr('This can’t be undone.') }}</b></p>
        <ul class="plain"><li>{{ tr('Your password, passkeys, two-step verification, contact details and nicknames are deleted right away. Every device is signed out and you can’t sign in again.') }}</li><li>{{ tr('You leave every trip. Your name, past expenses, messages and the reviews you wrote stay, so everyone else’s totals still add up.') }}</li><li>{{ tr('In trips where you’re the only one, photos and voice messages are deleted too.') }}</li></ul>
        <p v-if="sync.left.length" class="keepbar">{{ tr('{n} change isn’t synced yet || {n} changes aren’t synced yet', { n: sync.left.length }) }}</p>
        <div v-if="trips.length" class="stack"><h3>{{ tr('Your current trips') }}</h3>
          <div v-for="t in trips" :key="t.id" class="card stack" style="gap:8px"><div class="row between wrap" style="gap:4px 12px"><b>{{ t.name }}</b><span class="small" :class="{ out: t.net < 0, in: t.net > 0, mute: !t.net }">{{ t.net ? `${tr(t.net > 0 ? 'Gets back' : 'Owes')} ${money(Math.abs(t.net), t.base)}` : tr('Settled') }}</span></div>
            <p v-if="!t.people.length" class="small mute">{{ tr('No one else is in this trip.') }}</p>
            <p v-else-if="t.stuck" class="small">{{ tr('You’re still the guardian of a managed member. Change the guardian or remove them first.') }} <RouterLink :to="`/g/${t.id}/members`">{{ tr('Fix this') }}</RouterLink></p>
            <label v-else-if="t.owner" class="f">{{ tr('You’re the owner. Who takes over?') }}<select v-model="owners[t.id]"><option value="" disabled>{{ tr('Choose the new owner') }}</option><option v-for="m in t.people" :key="m.id" :value="m.id">{{ m.name }}</option></select></label></div>
        </div>
        <label class="check"><input v-model="sure" type="checkbox">{{ tr('I understand this can’t be undone') }}</label>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('Cancel') }}</button><button class="btn bad" :disabled="!ok">{{ tr('Continue') }}</button></div>
      </ActForm>
      <ActForm v-else-if="step === 2" key="2" :action="check">
        <p>{{ tr('Please confirm it’s you.') }}</p><PasswordField v-model="f.password" />
        <label v-if="twofa" class="f">{{ tr('6 digits from your authenticator app, or a backup code') }}<input v-model="f.code" required maxlength="40" autocomplete="one-time-code" autocapitalize="off"></label>
        <div class="two"><button type="button" class="btn" @click="step = 1">{{ tr('Back#step') }}</button><button class="btn bad">{{ tr('Continue') }}</button></div>
      </ActForm>
      <ActForm v-else key="3" :action="remove">
        <p>{{ tr('Last check: once you press the button, your account is deleted immediately and can’t be restored.') }}</p>
        <label class="f">{{ tr('Type your username: {login}', { login }) }}<input v-model="f.login" name="confirm" required maxlength="100" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('Keep my account') }}</button><button class="btn danger" :disabled="f.login.trim().toLowerCase() !== login.toLowerCase()">{{ tr('Delete permanently') }}</button></div>
      </ActForm>
    </div>
  </BaseModal>
</template>
