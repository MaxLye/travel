<script setup lang="ts">
// Report someone. If they are already muted, people who can lift it see the reasons here. No room means the trip, s: is a group, d: is a direct message
import { computed, ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import { api } from '../lib/api.ts';
import { say, tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
// Direct messages only return dm, told and mine; left is only there for trips, can only for groups
interface Status { dm?: boolean; told: number[]; mine: boolean; left?: boolean; can?: boolean; ratio: number; need: number; enough: boolean; count: number; muted: boolean; mutes: number; why: { reason: string; message_id: number | null }[] }
const p = defineProps<{ m: { id: number; name: string }; msg?: number; room?: string }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), session = useSession(), ui = useUi(), small = p.room?.[0] === 's', id = p.room?.slice(2), name = p.m.name;
const url = `${p.room ? `/rooms/${encodeURIComponent(p.room)}` : `/groups/${group.id}`}/members/${p.m.id}`, chat = small ? `/s/${id}` : `/g/${group.id}/chat`;
const d = ref<Status | null>(null), error = ref(''), reason = ref(''), told = computed(() => !!p.msg && d.value!.told.includes(p.msg)), can = computed(() => small ? d.value!.can : group.data?.me.can_members); // told: I have already reported this message
const fresh = () => (p.room ? session.load() : group.refresh()).catch(() => {});
async function load() { error.value = ''; try { d.value = await api<Status>('GET', url + '/report'); } catch (e) { error.value = (e as Error).message; } }
load();
async function send() { const was = d.value!.muted; d.value = await api<Status>('POST', url + '/report', { reason: reason.value, message_id: p.msg }); ui.toast(d.value.muted && !was ? tr('Threshold reached. {name} is now muted', { name }) : tr('Report sent')); fresh(); if (d.value.dm) emit('close'); }
async function undo() { d.value = await api<Status>('DELETE', url + '/report'); reason.value = ''; ui.toast(tr('Report withdrawn')); if (d.value.dm) emit('close'); }
async function unmute() { await api('POST', (small ? `/circles/${id}/members/${p.m.id}` : url) + '/unmute'); emit('close'); ui.toast(tr('Unmuted')); await fresh(); }
</script>

<template>
  <BaseModal help="members" :title="d?.muted ? tr('{name} is muted', { name }) : tr('Report {name}', { name })" @close="emit('close')">
    <p v-if="error">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('Try again') }}</button></p>
    <p v-else-if="!d" class="mute">{{ tr('Loading…') }}</p>
    <p v-else-if="d.left">{{ tr('They’ve left this trip.') }}</p>
    <template v-else-if="d.dm">
      <template v-if="told || !msg"><p>{{ msg ? tr('You’ve already reported this message.') : tr('You reported {name}, so neither of you can send messages now.', { name }) }}</p><p class="small mute">{{ tr('Withdraw it to keep talking. The reported messages will show again too.') }}</p><Btn v-if="d.mine" :action="undo">{{ tr('Withdraw my report') }}</Btn></template>
      <ActForm v-else :action="send">
        <div class="card stack xs"><p>{{ tr('They won’t be able to message you until you withdraw the report. This message is hidden, and they can’t delete it.') }}</p><p><b>{{ tr('There are only two of you here, so they’ll guess it was you.') }}</b></p></div>
        <label class="f">{{ tr('Reason (optional)') }}<textarea v-model="reason" rows="3" maxlength="300"></textarea></label>
        <p class="small mute">{{ tr('They won’t see your reason. Our database keeps a record.') }}</p>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('Cancel') }}</button><button class="btn bad">{{ tr('Report') }}</button></div>
      </ActForm>
    </template>
    <template v-else>
      <template v-if="d.muted">
        <p>{{ small ? tr('They can’t post in this group until the owner or an admin lifts it. This is time number {n}.', { n: d.mutes }) : tr('Can’t post in the group chat until the owner or a member manager lifts it. Times muted so far: {n}.', { n: d.mutes }) }}</p>
        <section v-if="d.why.length" class="stack"><h3>{{ tr('Reasons given') }}</h3><div class="list"><div v-for="(w, i) in d.why" :key="i"><div class="grow">{{ w.reason || tr('(No reason given)') }}</div><RouterLink v-if="w.message_id" class="btn sm" :to="`${chat}?m=${w.message_id}`">{{ tr('See message') }}</RouterLink></div></div></section>
        <Btn v-if="can" class="main" :action="unmute">{{ tr('Unmute') }}</Btn>
      </template>
      <div v-if="!d.muted || msg" class="card stack xs"><p>{{ small ? d.muted ? tr('In this group, a message is hidden once {ratio}% of people report it.', { ratio: d.ratio }) : tr('In this group, someone is muted once {ratio}% of people report them, and the reported messages are hidden.', { ratio: d.ratio }) : d.muted ? tr('In this trip, reported messages are hidden once {ratio}% of members report.', { ratio: d.ratio }) : tr('In this trip, someone is muted in the group chat once {ratio}% of members report them, and the reported messages are hidden.', { ratio: d.ratio }) }}</p><p v-if="d.enough"><b>{{ tr('{need} needed, {n} so far', { need: d.need, n: d.count }) }}</b></p><p v-else><b>{{ small ? tr('Too few people. A group needs at least 3 to report someone.') : tr('Too few people. Reporting needs at least 3 members with accounts.') }}</b></p></div>
      <template v-if="told || (d.mine && !msg)"><p>{{ msg ? tr('You’ve already reported this message.') : tr('You’ve already reported them.') }}</p><Btn v-if="d.mine" :action="undo">{{ tr('Withdraw my report') }}</Btn></template>
      <ActForm v-else-if="d.enough && (msg || !d.muted)" :action="send">
        <p v-if="msg">{{ say(tr('Once enough people report, this message is hidden for everyone until they tap to show it, and the sender can’t delete it.'), d.mine && tr('You’ve already reported this person, so you won’t be counted twice.')) }}</p>
        <label class="f">{{ tr('Reason (optional)') }}<textarea v-model="reason" rows="3" maxlength="300"></textarea></label>
        <p class="small mute">{{ small ? tr('No one is shown who reported. Once it counts, the owner and admins can see the reason but not your name. Our database keeps a record.') : tr('The app never shows who reported. If it succeeds, the owner and member managers see the reason but not your name. The database keeps a record.') }}</p>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('Cancel') }}</button><button class="btn bad">{{ tr('Report') }}</button></div>
      </ActForm>
    </template>
  </BaseModal>
</template>
