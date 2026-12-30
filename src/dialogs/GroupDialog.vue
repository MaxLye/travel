<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { config } from '../../shared/config.ts';
import { dayOf, lastDay } from '../../shared/keep.ts';
import { useRouter } from 'vue-router';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { curName, curs } from '../lib/format.ts';
import { tripKeep } from '../lib/keep.ts';
import { lang, tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Group, Rates } from '../../shared/types.ts';
const p = withDefaults(defineProps<{ g?: Group; owner?: boolean }>(), { owner: true }), emit = defineEmits<{ close: [] }>();
const session = useSession(), group = useGroup(), ui = useUi(), router = useRouter();
const f = reactive({ name: p.g?.name || '', base: p.g?.base || (config.currency || (lang.value === 'zh-tw' ? 'TWD' : 'MYR')), // New trip: unless the host chose a currency, Traditional Chinese starts with New Taiwan dollars and the other languages with ringgit
  start_date: p.g?.start_date || '', end_date: p.g?.end_date || '' });
const last = computed(() => lastDay(f.start_date, dayOf(p.g?.created_at || Date.now())));
let seq = 0; type Row = ReturnType<typeof row>;
const row = (cur = '', rate: string | number = '') => ({ id: ++seq, cur, rate: String(rate), auto: false, loading: false });
const rows = ref(Object.entries(p.g?.rates || {}).map(([c, r]) => row(c, r)));
// Fill in the current rate, but never overwrite a number the user changed
async function fill(r: Row) {
  const c = r.cur, b = f.base; if (!c || c === b || (r.rate && !r.auto)) return;
  r.rate = ''; r.loading = true;
  try {
    const v = (await api<{ rates: Rates }>('GET', `/rates/${b}`)).rates[c];
    if (r.cur !== c || f.base !== b || r.rate) return;
    if (!v) throw new Error(tr('No reference rate for this currency. Please enter one.'));
    r.rate = String(v); r.auto = true;
  } catch (e) { ui.toast((e as Error).message); } finally { r.loading = false; }
}
function pick(r: Row) { r.auto = true; fill(r); }
async function save() {
  const rates: Rates = {};
  for (const { cur: c, rate } of rows.value) {
    const v = rate.trim();
    if ((!v && !c) || (!p.g && !v)) continue;
    if (!c || !(Number(v) > 0)) throw new Error(tr('Fill in both the currency and the rate, or remove that row.'));
    if (rates[c]) throw new Error(tr('{c} is listed twice.', { c }));
    rates[c] = Number(v);
  }
  const r = await api<{ id: number }>(p.g ? 'PUT' : 'POST', p.g ? `/groups/${p.g.id}` : '/groups', { ...f, rates });
  await session.load();
  if (p.g) { await group.refresh(); emit('close'); } else router.push(`/g/${r.id}`);
}
</script>

<template>
  <BaseModal help="group" keep="ask" :title="g ? tr('Trip settings') : tr('New trip')" @close="emit('close')">
    <ActForm :action="save" :submit="g ? tr('Save') : tr('Create')">
      <label class="f">{{ tr('Trip name') }}<input v-model="f.name" required maxlength="60" :placeholder="tr('e.g. Hat Yai, 3 days')" :disabled="!owner"></label>
      <div class="two"><label class="f">{{ tr('Start date (optional)') }}<input v-model="f.start_date" type="date" :disabled="!owner"></label><label class="f">{{ tr('End date') }}<input v-model="f.end_date" type="date" required :min="f.start_date || undefined" :max="last" :disabled="!owner"></label></div>
      <p class="small mute">{{ tr('Trips can last up to 1 year. ') }}{{ tripKeep() }}</p>
      <label class="f">{{ tr('Settlement currency (can’t be changed later)') }}<select v-model="f.base" :disabled="!!g" @change="rows.forEach(fill)"><option v-for="c in curs()" :key="c" :value="c">{{ curName(c) }}</option></select></label>
      <div class="stack">
        <div><h3>{{ tr('Rates for other currencies') }}</h3><p class="small mute">{{ g ? tr('Changing a rate converts all foreign-currency expenses in this trip again. The change is recorded.') : tr('Only needed if you’ll use foreign currency. You can add more later.') }}</p></div>
        <div class="stack">
          <div v-for="r in rows" :key="r.id" class="row" style="gap:8px">
            <span class="num small">1 {{ f.base }} =</span>
            <input v-model="r.rate" inputmode="decimal" :aria-label="tr('Exchange rate')" :placeholder="r.loading ? tr('Loading…') : tr('Exchange rate')" @input="r.auto = false">
            <select v-model="r.cur" :aria-label="tr('Currency')" @change="pick(r)"><option value="">{{ tr('Choose currency') }}</option><option v-for="c in curs()" :key="c" :value="c">{{ curName(c) }}</option></select>
            <button type="button" class="icon" :aria-label="tr('Remove this currency')" @click="rows = rows.filter(x => x !== r)"><Icon n="x" /></button>
          </div>
        </div>
        <div><button type="button" class="btn sm" @click="rows.push(row())">{{ tr('Add currency') }}</button></div>
        <p class="small mute">{{ tr('A reference rate (updated daily) is filled in for you, and you can change it. Source: ') }}<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Exchange Rate API</a></p>
      </div>
    </ActForm>
  </BaseModal>
</template>
