<script setup lang="ts">
// Managed member → full member: first show how much will move and what everyone will owe afterwards, and send only once confirmed
import { computed, ref } from 'vue';
import { balances, handOver, households } from '../../shared/calc.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { money } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useUi } from '../stores/ui.ts';
import type { Balance, Member } from '../../shared/types.ts';
const p = defineProps<{ m: Pick<Member, 'id' | 'name' | 'own' | 'guardian_id'> }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), id = p.m.id, guard = p.m.guardian_id!;
const list = computed(() => group.members.filter(x => x.status === 'active' && !x.is_ward)), keys = (x: Pick<Member, 'name' | 'own'>) => [x.name, x.own].filter(Boolean).map(s => s!.trim().toLowerCase());
const same = list.value.filter(x => keys(x).some(k => keys(p.m).includes(k))), to = ref<number | ''>(same.length === 1 ? same[0].id : ''); // If only one person has the same name, select them
const view = computed(() => {
  if (!to.value || !group.data) return null;
  const { expenses, members, group: g } = group.data, ms = members.filter(x => x.status !== 'merged' && x.id !== id), nets = (l: Balance[]) => new Map(l.map(h => [h.user_id, h.net]));
  const own = expenses.filter(e => e.users.includes(id)), before = nets(group.data.households);
  const after = nets(households(balances(expenses.map(e => handOver(e, id, to.value as number)), ms.map(x => x.id), g.base, g.rates).list, new Map(ms.filter(x => x.is_ward).map(x => [x.id, x.guardian_id]))));
  const diff = Math.max(0, ...[...after].filter(([u]) => u !== guard && u !== to.value).map(([u, v]) => Math.abs(v - (before.get(u) || 0))));
  return { base: g.base, n: own.length, both: own.filter(e => e.users.includes(to.value as number)).length, diff, sum: group.data.balances.find(b => b.user_id === id)?.owed || 0,
    rows: [...new Set([to.value, guard])].map(u => ({ u, before: before.get(u) || 0, after: after.get(u) || 0 })) };
});
const net = (v: number) => v ? `${v > 0 ? tr('Gets back') : tr('Owes')} ${money(Math.abs(v), view.value!.base)}` : tr('Settled');
async function save() {
  const name = group.real(to.value as number);
  await api('POST', `/groups/${group.id}/wards/${id}/convert`, { to: to.value });
  await group.refresh().catch(() => {}); emit('close'); ui.toast(tr('Moved to {name}', { name }));
}
</script>

<template>
  <BaseModal help="invite" :title="tr('Convert {name} to a full member', { name: m.name })" @close="emit('close')">
    <ActForm :action="save" :submit="tr('Convert')">
      <p class="mute">{{ tr('Choose their own account. All of {name}’s shares in this trip move to it, and they settle up themselves from then on.', { name: m.name }) }}</p>
      <label class="f">{{ tr('Which member are they?') }}<select v-model="to" required><option value="" disabled>{{ tr('Choose one') }}</option><option v-for="x in list" :key="x.id" :value="x.id">{{ x.name }}{{ x.id === guard ? tr(' (current guardian)') : '' }}</option></select></label>
      <p class="small mute">{{ tr('Not in the list? Invite them to sign up and join this trip first.') }}</p>
      <section v-if="view" class="stack" aria-live="polite">
        <div class="row between"><h3>{{ tr('Expenses to move') }}</h3><b class="num">{{ tr('{n} expense || {n} expenses', { n: view.n }) }} · {{ money(view.sum, view.base) }}</b></div>
        <div class="list"><div v-for="r in view.rows" :key="r.u"><div class="grow"><div>{{ group.real(r.u) }}</div><div class="small mute num">{{ tr('Now: {x}', { x: net(r.before) }) }}</div></div><b class="num" :class="{ in: r.after > 0, out: r.after < 0 }">{{ net(r.after) }}</b></div></div>
        <p v-if="view.both" class="small mute">{{ tr('{n} expense includes both of them. It will become a double share for one person. || {n} expenses include both of them. They will become a double share for one person.', { n: view.both }) }}</p>
        <p v-if="view.diff" class="small mute">{{ tr('Leftover cents are shared out again, so others may differ by up to {x}.', { x: money(view.diff, view.base) }) }}</p>
        <p class="small mute">{{ tr('This can’t be undone. The history will show the change.') }}</p>
      </section>
    </ActForm>
  </BaseModal>
</template>
