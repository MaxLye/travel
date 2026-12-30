<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import CurrencySelect from '../components/CurrencySelect.vue';
import Icon from '../components/Icon.vue';
import PhotoPicker from '../components/PhotoPicker.vue';
import { SPLIT, dec, money, newKey, plain, ymd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { MAX_PHOTOS } from '../lib/photo.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import ConflictDialog from './ConflictDialog.vue';
import { useUi } from '../stores/ui.ts';
import type { Pic } from '../stores/sync.ts';
import type { ExpenseView, SplitMode } from '../../shared/types.ts';
const p = defineProps<{ e?: ExpenseView }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), sync = useSync(), my = useSession().me!.user.id;
// 打开时的资料；填写途中别人改了团，不会打断正在填的内容
const e = p.e, { group: g, me, members, expenses } = group.data!, key = newKey();
const prev = expenses.filter(x => x.kind === 'expense').reduce<ExpenseView | null>((a, x) => !a || x.id > a.id ? x : a, null);
const pool = members.filter(m => m.status === 'active' || (e && (e.users.includes(m.id) || e.payer_id === m.id))), active = pool.filter(m => m.status === 'active').map(m => m.id);
const f = reactive({ title: e?.title || '', amount: e?.amount ? plain(e.amount, e.currency) : '', currency: e?.currency || prev?.currency || g.base, date: e?.date || ymd(new Date()), place: e?.place || '', note: e?.note || '', payer_id: e?.payer_id || my });
const places = [...new Set(expenses.map(x => x.place).filter(Boolean))], find = ref(''), photos = ref<Pic[]>([]);

// 分账方式：平均 / 比例 / 实际金额；切换时各自填过的数字都留着
const sel = ref(new Set(e ? e.users : [my])), mode = ref<SplitMode>(e?.split || 'equal'), wt = reactive<Record<'ratio' | 'exact', Record<number, string>>>({ ratio: {}, exact: {} });
if (e && e.split !== 'equal') e.users.forEach((u, i) => { wt[e.split as 'ratio' | 'exact'][u] = e.split === 'exact' ? plain(e.weights[i], e.currency) : String(e.weights[i] / 100); });
const num = (s: unknown) => Number(String(s ?? '').replace(/,/g, '')) || 0, minor = (s: unknown) => Math.round(num(s) * 10 ** dec(f.currency)), ratioOf = (id: number) => wt.ratio[id] ?? '1';
const chosen = computed(() => pool.filter(m => sel.value.has(m.id))), shown = computed(() => { const q = find.value.trim().toLowerCase(); return pool.filter(m => [m.name, m.own].some(n => n?.toLowerCase().includes(q))); });
const toggle = (id: number) => { sel.value.has(id) ? sel.value.delete(id) : sel.value.add(id); }, pick = (ids: number[]) => { sel.value = new Set(ids); };
const totalRatio = computed(() => chosen.value.reduce((s, m) => s + num(ratioOf(m.id)), 0)), sumExact = computed(() => chosen.value.reduce((s, m) => s + minor(wt.exact[m.id]), 0));
const ratioText = (id: number) => { const t = minor(f.amount); return t && totalRatio.value ? money(Math.round(t * num(ratioOf(id)) / totalRatio.value), f.currency) : ''; };
const info = computed(() => {
  const t = minor(f.amount), n = sel.value.size;
  if (mode.value === 'exact') { const d = t - sumExact.value; return !t ? tr('合计 {x}', { x: money(sumExact.value, f.currency) }) : d === 0 ? tr('金额刚好分完') : d > 0 ? tr('还差 {x}', { x: money(d, f.currency) }) : tr('超出 {x}', { x: money(-d, f.currency) }); }
  return mode.value === 'equal' && t > 0 && n ? tr('已选 {n} 人，每人约 {x}', { n, x: money(t / n, f.currency) }) : tr('已选 {n} 人', { n });
});
function fillRest() {
  const empty = chosen.value.filter(m => !num(wt.exact[m.id])), rest = minor(f.amount) - sumExact.value;
  if (!num(f.amount)) return ui.toast(tr('请先填总金额'));
  if (!empty.length) return ui.toast(tr('每个人都已经填了'));
  if (rest < empty.length) return ui.toast(tr('没有剩下的金额可以分'));
  empty.forEach((m, i) => { wt.exact[m.id] = plain(Math.floor(rest / empty.length) + (i < rest % empty.length ? 1 : 0), f.currency); });
}
async function save() {
  if (!sel.value.size) throw new Error(tr('请至少勾选一位分账的人'));
  const ids = chosen.value.map(m => m.id);
  if (mode.value === 'exact' && !f.amount.trim()) f.amount = plain(sumExact.value, f.currency); // 没填总额就用合计
  const r = await sync.saveExpense(g.id, e, { ...f, users: ids, split: mode.value, weights: mode.value === 'equal' ? undefined : ids.map(u => mode.value === 'ratio' ? ratioOf(u) : wt.exact[u] || '') }, key), { bad, queued } = await sync.addPhotos(g.id, r.it, photos.value);
  await group.refresh().catch(() => {});
  emit('close'); if (r.conflict) return ui.open(ConflictDialog, { id: r.it.id! });
  ui.toast(r.queued || queued ? tr('已存在这台装置，连上网络就会自动同步') : bad ? tr('已保存，但有 {n} 张照片没传上去，请打开这笔再补', { n: bad }) : tr('已保存'));
}
</script>

<template>
  <BaseModal help="expense" keep="ask" :title="e ? tr('修改账目') : tr('加一笔账目')" @close="emit('close')">
    <ActForm :action="save" :submit="tr('保存')">
      <label class="f">{{ tr('项目') }}<input v-model="f.title" required maxlength="100" :placeholder="tr('例如：晚餐、火车票')"></label>
      <label class="f">{{ tr('金额') }}<div class="amt"><input v-model="f.amount" inputmode="decimal" :placeholder="tr('可以之后再补')"><CurrencySelect v-model="f.currency" /></div></label>
      <div class="two">
        <label class="f">{{ tr('日期') }}<input v-model="f.date" type="date" required></label>
        <label class="f">{{ tr('付款人') }}<select v-model="f.payer_id" :disabled="!me.can_expenses"><option v-for="m in pool.filter(x => !x.is_ward)" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
      </div>
      <section class="stack">
        <div class="row between wrap" style="gap:4px 12px"><h3>{{ tr('谁一起分') }}</h3><span class="small mute num" aria-live="polite">{{ info }}</span></div>
        <div class="row wrap" style="gap:8px"><button type="button" class="btn sm" @click="pick(active)">{{ tr('全选') }}</button><button type="button" class="btn sm" @click="pick([])">{{ tr('清空') }}</button><button v-if="!e && prev" type="button" class="btn sm" @click="pick(prev.users.filter(u => active.includes(u)))">{{ tr('跟上一笔一样') }}</button></div>
        <input v-if="pool.length > 8" v-model="find" type="search" :placeholder="tr('搜寻团员')" :aria-label="tr('搜寻团员')">
        <div class="people" role="group" :aria-label="tr('谁一起分账')">
          <button v-for="m in shown" :key="m.id" type="button" :aria-pressed="sel.has(m.id)" @click="toggle(m.id)"><Avatar :id="m.id" :name="m.name" /><span>{{ m.name }}<div v-if="m.guardian_id" class="small mute">{{ tr('{name}代管', { name: group.nm(m.guardian_id) }) }}</div></span><Icon n="check" /></button>
        </div>
        <div class="seg"><button v-for="(t, k) in SPLIT" :key="k" type="button" :class="{ on: k === mode }" :aria-pressed="k === mode" @click="mode = k">{{ tr(t) }}</button></div>
        <div v-if="mode !== 'equal' && sel.size" class="stack">
          <div class="list">
            <label v-for="m in chosen" :key="m.id" class="share"><Avatar :id="m.id" :name="m.name" /><span class="grow">{{ m.name }}</span>
              <template v-if="mode === 'ratio'"><span class="small mute num" :data-o="m.id">{{ ratioText(m.id) }}</span><input :value="ratioOf(m.id)" inputmode="decimal" placeholder="1" :aria-label="tr('{name} 的比例', { name: m.name })" :data-u="m.id" @input="wt.ratio[m.id] = ($event.target as HTMLInputElement).value"></template>
              <input v-else v-model="wt.exact[m.id]" inputmode="decimal" placeholder="0.00" :aria-label="tr('{name} 的金额', { name: m.name })" :data-u="m.id">
            </label>
          </div>
          <div v-if="mode === 'exact'"><button type="button" class="btn sm" @click="fillRest">{{ tr('剩下的平分给没填的人') }}</button></div>
          <p v-else class="small mute">{{ tr('填份数或百分比都可以，例如大人 1、小孩 0.5。') }}</p>
        </div>
      </section>
      <section class="stack"><h3>{{ e?.photos.length ? tr('再加收据照片（已有 {n} 张）', { n: e.photos.length }) : tr('收据照片（可不加）') }}</h3><PhotoPicker v-model="photos" :room="MAX_PHOTOS - (e?.photos.length || 0)" /></section>
      <label class="f">{{ tr('地点（可不填）') }}<input v-model="f.place" maxlength="100" list="places"></label><datalist id="places"><option v-for="x in places" :key="x" :value="x" /></datalist>
      <label class="f">{{ tr('备注（可不填）') }}<textarea v-model="f.note" rows="2" maxlength="500" /></label>
    </ActForm>
  </BaseModal>
</template>
