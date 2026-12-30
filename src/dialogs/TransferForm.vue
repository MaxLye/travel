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
// 锁团后新登记的：自己还钱（pay）只能选结算里要还的人，收款（got）只能选要还给自己的人；团主替别人登记不限
const dues = computed(() => group.data?.transfers || []), role = computed(() => e || !group.locked ? '' : !me.owner && f.from === my ? 'pay' : (!me.owner || x) && f.to === my ? 'got' : '');
const pays = computed(() => role.value !== 'pay' ? list : list.filter(m => dues.value.some(t => t.from === my && t.to === m.id))), gives = computed(() => role.value !== 'got' ? list : list.filter(m => dues.value.some(t => t.to === my && t.from === m.id)));
const due = () => dues.value.find(t => t.from === f.from && t.to === f.to)?.amount;
watch(() => [f.from, f.to], () => { const v = role.value && due(); if (v) { f.amount = plain(v, g.base); f.currency = g.base; } });
// 送出前先说清楚要不要等人确认
const wait = computed(() => { if (e || !group.locked || !f.to) return 0; const amount = parseAmount(f.amount, f.currency); try { return amount ? confirmBy(group.data!, { kind: 'transfer', payer_id: f.from, users: [f.to], amount, currency: f.currency } as ExpenseCore, me) || 0 : 0; } catch { return 0; } });
async function save() {
  f.time = tidyTime(f.time);
  if (!e && group.locked) { // 要不要等确认由后端决定，所以锁团后要连着网络才能登记
    const r = await api<{ id: number; confirm_by?: number }>('POST', `/groups/${g.id}/expenses`, { kind: 'transfer', amount: f.amount, currency: f.currency, date: f.date, time: f.time, note: f.note, payer_id: f.from, users: [f.to], client_key: key });
    const { bad } = await sync.addPhotos(g.id, { kind: 'create', gid: g.id, eid: r.id, key }, photos.value); await group.refresh().catch(() => {}); emit('close');
    return ui.toast(bad ? tr('已保存，但有 {n} 张照片没传上去，请打开这笔再补', { n: bad }) : r.confirm_by ? tr('已提交，等 {name} 确认', { name: group.real(r.confirm_by) }) : tr('已保存'));
  }
  const r = await sync.saveExpense(g.id, e, { kind: 'transfer', amount: f.amount, currency: f.currency, date: f.date, time: f.time, note: f.note, payer_id: f.from, users: [f.to] }, key), { bad, queued } = await sync.addPhotos(g.id, r.it, photos.value);
  await group.refresh().catch(() => {}); emit('close'); if (r.conflict) return ui.open(ConflictDialog, { id: r.it.id! });
  ui.toast(r.queued || queued ? tr('已存在这台装置，连上网络就会自动同步') : bad ? tr('已保存，但有 {n} 张照片没传上去，请打开这笔再补', { n: bad }) : tr('已保存'));
}
</script>

<template>
  <BaseModal help="settle" keep="ask" :title="e ? tr('修改还款') : role === 'pay' ? tr('我已还款') : role === 'got' ? tr('我收到还款') : tr('登记还款')" @close="emit('close')">
    <ActForm :action="save" :submit="wait ? tr('提交') : tr('保存')">
      <div class="two">
        <label class="f">{{ tr('谁付出') }}<select v-model="f.from" :disabled="role === 'pay'"><option v-for="m in gives" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
        <label class="f">{{ tr('谁收到') }}<select v-model="f.to" :disabled="role === 'got'" required><option value="">{{ tr('选择团员') }}</option><option v-for="m in pays" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
      </div>
      <label class="f">{{ tr('金额') }}<div class="amt"><input v-model="f.amount" inputmode="decimal" required><CurrencySelect v-model="f.currency" /></div></label>
      <div class="stack" style="gap:6px"><div :class="hour12 ? 'stack' : 'two'"><label class="f">{{ tr('日期') }}<input v-model="f.date" type="date" required></label><label class="f">{{ tr('时间（时:分:秒）') }}<TimeInput v-model="f.time" :required="!e || !!e.time" /></label></div>
      <p class="small mute">{{ hour12 ? tr('直接打数字就行：114705 就是 11:47:05。') : tr('24 小时制，直接打数字就行：234705 就是 23:47:05。') }}</p></div>
      <section class="stack"><h3>{{ e?.photos.length ? tr('再加照片（已有 {n} 张）', { n: e.photos.length }) : tr('转账截图或照片（可不加）') }}</h3><PhotoPicker v-model="photos" :room="MAX_PHOTOS - (e?.photos.length || 0)" /></section>
      <label class="f">{{ tr('备注（可不填）') }}<input v-model="f.note" maxlength="500" :placeholder="tr('例如：Touch ’n Go 转账')"></label>
      <p v-if="wait" class="card warn small">{{ wait === f.from ? tr('比该还的多，要等 {name} 确认才算数。', { name: group.real(wait) }) : tr('要等 {name} 确认收到，才会算进结算。', { name: group.real(wait) }) }}</p>
      <p v-if="!me.can_expenses && !group.locked" class="small mute">{{ tr('你可以登记自己付出或收到的还款。') }}</p>
    </ActForm>
  </BaseModal>
</template>
