<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import Avatar from '../components/Avatar.vue';
import Btn from '../components/Btn.vue';
import Icon from '../components/Icon.vue';
import { tr } from '../lib/i18n.ts';
import AliasDialog from '../dialogs/AliasDialog.vue';
import ConvertDialog from '../dialogs/ConvertDialog.vue';
import InviteDialog from '../dialogs/InviteDialog.vue';
import MemberDialog from '../dialogs/MemberDialog.vue';
import WardDialog from '../dialogs/WardDialog.vue';
import { api } from '../lib/api.ts';
import { vcards } from '../lib/contacts.ts';
import { download, tree, when } from '../lib/format.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { ApiError } from '../lib/api.ts';
import type { Invite, Member } from '../../shared/types.ts';
const group = useGroup(), ui = useUi(), my = useSession().me!.user.id, me = computed(() => group.data!.me), invites = ref<Invite[]>([]);
const on = computed(() => group.members.filter(m => m.status === 'active'));
// Managed members come after their guardian; if the guardian is not in the list they get their own row
const rows = computed(() => { const ids = new Set(on.value.map(m => m.id)), under = (m: Member) => m.is_ward && ids.has(m.guardian_id!); return tree(on.value.filter(m => !under(m)), m => on.value.filter(k => under(k) && k.guardian_id === m.id)); });
// Of the people who left, list only those still connected to expenses: they paid, shared or recorded one, or a managed member they look after has some. The others are not shown (their data is still there, and the history shows their names)
const off = computed(() => {
  const s = new Set(group.data!.expenses.flatMap(e => [e.payer_id, e.created_by, ...e.users]));
  for (const m of group.members) if (m.status !== 'merged' && s.has(m.id)) s.add(m.guardian_id!);
  return group.members.filter(m => m.status !== 'active' && m.status !== 'merged' && s.has(m.id));
});
const load = async () => { invites.value = me.value.can_members ? await api<Invite[]>('GET', `/groups/${group.id}/invites`) : []; };
watch(() => group.rev, () => ui.run(async () => { try { await load(); } catch (e) { if (!(e as ApiError).offline) throw e; } }), { immediate: true }); // Offline we cannot see invitations, but everything else still shows
const via = (m: Member) => { const j = m.joins.at(-1); return m.is_ward ? tr('Managed by {a} · added by {b}', { a: group.nm(m.guardian_id!), b: group.nm(m.added_by!) }) : j ? tr(j.method === 'qr' ? 'Joined with {name}’s QR code' : 'Joined with {name}’s link', { name: group.real(j.inviter_id) }) : tr('Created this trip'); }; // The only full member without an invitation is the person who created the trip; owner does not tell, because it may have changed
const from = (m: Member) => [m.own && tr('Original name: {name}', { name: m.own }), via(m)].filter(Boolean).join(' · ');
async function invite() { const { id } = await api<{ id: number }>('POST', `/groups/${group.id}/invites`, {}); await load(); ui.open(InviteDialog, { invite: invites.value.find(i => i.id === id)! }); }
const revoke = (i: Invite) => ui.confirm(tr('Turn off this invitation?'), tr('Nobody will be able to join with it any more. Members who already joined aren’t affected.'), tr('Turn off#invite'), async () => { await api('DELETE', `/groups/${group.id}/invites/${i.id}`); await load(); });
const book = () => download(`${group.data!.group.name}-${tr('contacts')}.vcf`, vcards(on.value.filter(m => !m.is_ward)), 'text/vcard');
</script>

<template>
  <div class="stack lg">
    <div class="row wrap">
      <Btn v-if="group.may.members" class="gold" :action="invite"><Icon n="plus" />{{ tr('Invite people') }}</Btn>
      <button v-if="group.may.members" type="button" class="btn" @click="ui.open(WardDialog)"><Icon n="plus" />{{ tr('Add managed member') }}</button>
      <button type="button" class="btn" @click="book"><Icon n="down" />{{ tr('Download contacts') }}</button>
    </div>
    <section class="stack">
      <h2>{{ tr('{n} member || {n} members', { n: on.length }) }}</h2>
      <div class="list"><button v-for="{ m, cls } in rows" :key="m.id" type="button" :class="cls" @click="ui.open(MemberDialog, { id: m.id })">
        <Avatar :id="m.id" :name="m.name" />
        <div class="grow"><div class="row wrap" style="gap:4px 6px"><h3>{{ m.name }}</h3><span v-if="m.owner" class="tag gold">{{ tr('Owner#trip') }}</span><span v-if="m.is_ward" class="tag">{{ tr('Managed') }}</span><span v-if="!m.owner && m.can_expenses" class="tag">{{ tr('Expenses#perm') }}</span><span v-if="!m.owner && m.can_members" class="tag">{{ tr('Members#perm') }}</span><span v-if="!m.owner && m.can_spots" class="tag">{{ tr('Plan & map') }}</span><span v-if="m.muted" class="tag muted">{{ tr('Muted') }}</span></div><div class="small mute">{{ from(m) }} · {{ when(m.joined_at) }}</div></div><span v-if="m.rated" class="small num score" :aria-label="tr('Rated {n} star || Rated {n} stars', { n: m.stars! })"><i>★</i> {{ m.stars!.toFixed(1) }}</span>
      </button></div>
    </section>
    <section v-if="invites.length" class="stack">
      <h2>{{ tr('Invitations') }}</h2>
      <div class="list"><div v-for="i in invites" :key="i.id" style="align-items:flex-start">
        <div class="grow"><div><b>{{ tr('{name}’s invitation #{id}', { name: group.real(i.creator_id), id: i.id }) }}</b>&nbsp;<span v-if="!i.usable" class="tag">{{ tr('Turned off') }}</span></div><div class="small mute">{{ tr('Created {at}', { at: when(i.created_at) }) }}</div>
          <div v-for="(j, k) in i.joins" :key="k" class="small">{{ group.real(j.user_id) }} · {{ j.method === 'qr' ? 'QR code' : tr('link') }} · {{ when(j.at) }}</div><div v-if="!i.joins.length" class="small mute">{{ tr('Not used yet') }}</div></div>
        <button v-if="group.may.edit && i.usable && i.link_token" type="button" class="btn sm" @click="ui.open(InviteDialog, { invite: i })">{{ tr('Share') }}</button>
        <button v-if="group.may.edit && i.usable && (me.owner || i.creator_id === my)" type="button" class="btn sm bad" @click="revoke(i)">{{ tr('Turn off#invite') }}</button>
      </div></div>
    </section>
    <section v-if="off.length" class="stack">
      <h2>{{ tr('Left the trip') }}</h2>
      <div class="list"><div v-for="m in off" :key="m.id"><Avatar open :id="m.id" :name="m.name" /><div class="grow"><h3>{{ m.name }}</h3><div class="small mute">{{ from(m) }} · {{ when(m.ended_at!) }} {{ m.deleted ? tr('Account deleted') : m.status === 'left' ? tr('left') : tr('removed') }}</div></div><div class="acts"><button type="button" class="btn sm" @click="ui.open(AliasDialog, { m })">{{ tr('Nickname') }}</button><button v-if="m.is_ward && group.may.members" type="button" class="btn sm" @click="ui.open(ConvertDialog, { m })">{{ tr('Convert to full member') }}</button></div></div></div>
    </section>
  </div>
</template>
