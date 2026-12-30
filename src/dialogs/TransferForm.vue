<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { parseAmount } from '../../shared/calc.ts';
import { confirmBy } from '../../shared/expense.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import CurrencySelect from '../components/CurrencySelect.vue';
import PhotoPicker from '../components/PhotoPicker.vue';
import TimeInput from '../components/TimeInput.vue';
import { api } from '../lib/api.ts';
import { hms, hour12, newKey, plain, ymd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { MAX_PHOTOS } from '../lib/photo.ts';
import { tidyTime } from '../lib/time.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import ConflictDialog from './ConflictDialog.vue';
import { useUi } from '../stores/ui.ts';
import type { Pic } from '../stores/sync.ts';
import type { ExpenseCore, ExpenseView, Transfer } from '../../shared/types.ts';
const p = defineProps<{ e?: ExpenseView; pre?: Transfer }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), sync = useSync(), my = useSession().me!.user.id;
const e = p.e, { group: g, me, members } = group.data!, key = newKey(), x = p.pre, now = new Date();
const f = reactive({ from: e?.payer_id || x?.from || my, to: e?.users[0] || x?.to || '', amount: e ? plain(e.amount, e.currency) : x ? plain(x.amount, g.base) : '', currency: e?.currency || g.base, date: e?.date || ymd(now), time: e ? e.time || '' : hms(now), note: e?.note || '' });
const start = [f.from, f.to], list = members.filter(m => !m.is_ward && (m.status === 'active' || start.includes(m.id))), photos = ref<Pic[]>([]);
// New repayments after locking: when paying (pay), choose only people I owe; when receiving (got), only people who owe me; the owner recording for others has no limits
const dues = computed(() => group.data?.transfers || []), role = computed(() => e || !group.locked ? '' : !me.owner && f.from === my ? 'pay' : (!me.owner || x) && f.to === my ? 'got' : '');
const pays = computed(() => role.value !== 'pay' ? list : list.filter(m => dues.value.some(t => t.from === my && t.to === m.id))), gives = computed(() => role.value !== 'got' ? list : list.filter(m => dues.value.some(t => t.to === my && t.from === m.id)));
const due = () => dues.value.find(t => t.from === f.from && t.to === f.to)?.amount;
watch(() => [f.from, f.to], () => { const v = role.value && due(); if (v) { f.amount = plain(v, g.base); f.currency = g.base; } });
// Say before submitting whether someone has to confirm it
const wait = computed(() => { if (e || !group.locked || !f.to) return 0; const amount = parseAmount(f.amount, f.currency); try { return amount ? confirmBy(group.data!, { kind: 'transfer', payer_id: f.from, users: [f.to], amount, currency: f.currency } as ExpenseCore, me) || 0 : 0; } catch { return 0; } });
async function save() {
  f.time = tidyTime(f.time);
  if (!e && group.locked) { // The server decides whether it needs confirmation, so recording after locking needs a connection
    const r = await api<{ id: number; confirm_by?: number }>('POST', `/groups/${g.id}/expenses`, { kind: 'transfer', amount: f.amount, currency: f.currency, date: f.date, time: f.time, note: f.note, payer_id: f.from, users: [f.to], client_key: key });
    const { bad } = await sync.addPhotos(g.id, { kind: 'create', gid: g.id, eid: r.id, key }, photos.value); await group.refresh().catch(() => {}); emit('close');
    return ui.toast(bad ? tr('Saved, but {n} photo didn’t upload. Open the entry to add it again. || Saved, but {n} photos didn’t upload. Open the entry to add them again.', { n: bad }) : r.confirm_by ? tr('Sent. Waiting for {name} to confirm', { name: group.real(r.confirm_by) }) : tr('Saved'));
  }
  const r = await sync.saveExpense(g.id, e, { kind: 'transfer', amount: f.amount, currency: f.currency, date: f.date, time: f.time, note: f.note, payer_id: f.from, users: [f.to] }, key), { bad, queued } = await sync.addPhotos(g.id, r.it, photos.value);
  await group.refresh().catch(() => {}); emit('close'); if (r.conflict) return ui.open(ConflictDialog, { id: r.it.id! });
  ui.toast(r.queued || queued ? tr('Saved on this device. It will sync when you’re back online.') : bad ? tr('Saved, but {n} photo didn’t upload. Open the entry to add it again. || Saved, but {n} photos didn’t upload. Open the entry to add them again.', { n: bad }) : tr('Saved'));
}
</script>

<template>
  <BaseModal help="settle" keep="ask" :title="e ? tr('Edit payment') : role === 'pay' ? tr('I’ve paid') : role === 'got' ? tr('I got paid') : tr('Record a payment')" @close="emit('close')">
    <ActForm :action="save" :submit="wait ? tr('Send#submit') : tr('Save')">
      <div class="two">
        <label class="f">{{ tr('Who paid') }}<select v-model="f.from" :disabled="role === 'pay'"><option v-for="m in gives" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
        <label class="f">{{ tr('Who received') }}<select v-model="f.to" :disabled="role === 'got'" required><option value="">{{ tr('Choose a member') }}</option><option v-for="m in pays" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
      </div>
      <label class="f">{{ tr('Amount') }}<div class="amt"><input v-model="f.amount" inputmode="decimal" required><CurrencySelect v-model="f.currency" /></div></label>
      <div class="stack" style="gap:6px"><div :class="hour12 ? 'stack' : 'two'"><label class="f">{{ tr('Date') }}<input v-model="f.date" type="date" required></label><label class="f">{{ tr('Time (h:m:s)') }}<TimeInput v-model="f.time" :required="!e || !!e.time" /></label></div>
      <p class="small mute">{{ hour12 ? tr('Just type the digits: 114705 becomes 11:47:05.') : tr('24-hour clock. Just type the digits: 234705 becomes 23:47:05.') }}</p></div>
      <section class="stack"><h3>{{ e?.photos.length ? tr('Add more photos ({n} already)', { n: e.photos.length }) : tr('Transfer screenshot or photo (optional)') }}</h3><PhotoPicker v-model="photos" :room="MAX_PHOTOS - (e?.photos.length || 0)" /></section>
      <label class="f">{{ tr('Note (optional)') }}<input v-model="f.note" maxlength="500" :placeholder="tr('e.g. Touch ’n Go transfer')"></label>
      <p v-if="wait" class="card warn small">{{ wait === f.from ? tr('That’s more than what’s owed, so it won’t count until {name} confirms.', { name: group.real(wait) }) : tr('It won’t count until {name} confirms they got it.', { name: group.real(wait) }) }}</p>
      <p v-if="!me.can_expenses && !group.locked" class="small mute">{{ tr('You can record payments you made or received.') }}</p>
    </ActForm>
  </BaseModal>
</template>
