<script setup lang="ts">
import { computed, reactive, type Component } from 'vue';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import Stars from '../components/Stars.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { ctHref, ctName, vcards } from '../lib/contacts.ts';
import { download, when } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import AliasDialog from './AliasDialog.vue';
import ConvertDialog from './ConvertDialog.vue';
import ReportDialog from './ReportDialog.vue';
import ReviewsDialog from './ReviewsDialog.vue';
import WardDialog from './WardDialog.vue';
import type { GroupMe, Member } from '../../shared/types.ts';
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), session = useSession();
const m = computed(() => group.member(p.id)), me = computed<Partial<GroupMe>>(() => group.data?.me || {}), self = p.id === session.me!.user.id;
const now = () => ({ can_expenses: !!m.value.can_expenses, can_members: !!m.value.can_members, can_spots: !!m.value.can_spots }), f = reactive(now());
async function perm() {
  if (!await ui.run(() => api('PUT', `/groups/${group.id}/members/${p.id}`, { ...f }))) Object.assign(f, now()); else ui.toast(tr('Permissions updated'));
}
function remove() {
  const x = m.value, gid = group.id; emit('close');
  ui.confirm(tr('Remove {name}?', { name: x.name }), x.is_ward ? tr('Their existing shares stay and are still settled by the guardian.') : tr('Their expenses stay and still count, but they will no longer see this trip. Invite links that are still active will be turned off too.'), tr('Remove#person'), async () => { await api('DELETE', `/groups/${gid}/members/${x.id}`); await group.refresh(); });
}
const swap = (dialog: Component) => { const x = m.value; emit('close'); ui.open(dialog, { m: x }); }, merged = computed(() => group.members.filter(x => x.status === 'merged' && x.guardian_id === p.id));
</script>

<template>
  <BaseModal help="members" :title="m.name" @close="emit('close')">
    <Avatar v-if="session.face(id)" :id="id" open class="bigface" :name="m.name" />
    <div v-if="!self" class="row between"><span class="small mute">{{ m.own ? tr('Original name: {name}', { name: m.own }) : tr('Not sure who this is? Add a nickname only you can see.') }}</span><button type="button" class="btn sm" @click="swap(AliasDialog)">{{ m.own ? tr('Edit nickname') : tr('Add nickname') }}</button></div>
    <template v-if="m.is_ward">
      <p>{{ tr('Managed member. Costs are settled by {name}.', { name: group.nm(m.guardian_id!) }) }}</p><p class="small mute">{{ tr('{at} · added by {name}', { at: when(m.joined_at!), name: group.real(m.added_by!) }) }}</p>
      <template v-if="group.may.members">
        <button type="button" class="btn main" @click="swap(ConvertDialog)">{{ tr('Convert to full member') }}</button><p class="small mute">{{ tr('Once they sign up and join this trip, you can move their past expenses to their own account.') }}</p>
        <div class="two"><button type="button" class="btn bad" @click="remove">{{ tr('Remove from trip') }}</button><button type="button" class="btn" @click="swap(WardDialog)">{{ tr('Edit') }}</button></div>
      </template>
    </template>
    <template v-else>
      <RouterLink v-if="!self" class="btn main" :to="`/dm/${m.id}`"><Icon n="chat" />{{ tr('Direct messages') }}</RouterLink>
      <div class="list"><button type="button" class="ratebtn" @click="swap(ReviewsDialog)"><div class="grow"><template v-if="m.rated"><Stars :n="m.stars!" /> <b class="num">{{ m.stars!.toFixed(1) }}</b> <span class="small mute">{{ tr('{n} review || {n} reviews', { n: m.rated }) }}</span></template><span v-else class="mute">{{ tr('No reviews yet') }}</span></div><span class="btn sm">{{ self || !group.may.edit ? tr('View') : tr('Reviews and rating') }}</span></button></div>
      <div v-if="m.muted" class="row between keepbar" style="margin:0"><span>{{ tr('Muted. Can’t post in the group chat for now.') }}</span><button v-if="!self" type="button" class="btn sm" @click="swap(ReportDialog)">{{ me.can_members ? tr('Review') : tr('View') }}</button></div>
      <section class="stack">
        <h3>{{ tr('Contact details') }}</h3>
        <div v-if="m.contacts?.length" class="list">
          <div v-for="(c, i) in m.contacts" :key="i"><div class="grow"><div class="small mute">{{ ctName(c) }}</div>{{ c.value }}</div><a v-if="ctHref(c)" class="btn sm" :href="ctHref(c)" target="_blank" rel="noopener noreferrer">{{ tr('Open') }}</a><button type="button" class="btn sm" @click="ui.copy(c.value)">{{ tr('Copy') }}</button></div>
        </div>
        <p v-else class="mute">{{ self ? tr('You haven’t added any contact details yet.') : tr('They haven’t added any yet.') }}</p>
        <RouterLink v-if="self" class="btn" to="/me">{{ tr('Edit my contact details') }}</RouterLink>
        <button v-else-if="m.contacts?.length" type="button" class="btn" @click="download(`${m.name}.vcf`, vcards([m as Member]), 'text/vcard')">{{ tr('Save as contact file') }}</button>
      </section>
      <section v-if="group.may.owner && !m.owner" class="card"><h3>{{ tr('Permissions') }}</h3><label class="check"><input v-model="f.can_expenses" type="checkbox" @change="perm">{{ tr('Manage everyone’s expenses and rates') }}</label><label class="check"><input v-model="f.can_members" type="checkbox" @change="perm">{{ tr('Manage members (invite and remove)') }}</label><label class="check"><input v-model="f.can_spots" type="checkbox" @change="perm">{{ tr('Manage the plan and map (add, edit and delete)') }}</label></section>
      <section v-if="m.joins?.length || merged.length"><h3>{{ tr('How they joined') }}</h3><p v-for="(j, i) in m.joins" :key="i" class="small mute">{{ when(j.at) }} · {{ tr(j.method === 'qr' ? '{name}’s QR code (invitation #{id})' : '{name}’s link (invitation #{id})', { name: group.real(j.inviter_id), id: j.invite_id }) }}</p><p v-for="x in merged" :key="x.id" class="small mute">{{ when(x.ended_at!) }} · {{ tr('Converted from managed member “{name}”', { name: x.name }) }}</p></section>
      <button v-if="!self && !m.muted" type="button" class="btn" @click="swap(ReportDialog)"><Icon n="flag" />{{ tr('Report') }}</button>
      <button v-if="!self && !m.owner && (group.may.owner || (group.may.members && !m.can_expenses && !m.can_members && !m.can_spots))" type="button" class="btn bad" @click="remove">{{ tr('Remove from trip') }}</button>
    </template>
  </BaseModal>
</template>
