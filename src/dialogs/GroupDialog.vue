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
const f = reactive({ name: p.g?.name || '', base: p.g?.base || (config.currency || (lang.value === 'zh-tw' ? 'TWD' : 'MYR')), // 新的团：架设的人没指定的话，繁体预设台币，其他语言预设马币
  start_date: p.g?.start_date || '', end_date: p.g?.end_date || '' });
const last = computed(() => lastDay(f.start_date, dayOf(p.g?.created_at || Date.now())));
let seq = 0; type Row = ReturnType<typeof row>;
const row = (cur = '', rate: string | number = '') => ({ id: ++seq, cur, rate: String(rate), auto: false, loading: false });
const rows = ref(Object.entries(p.g?.rates || {}).map(([c, r]) => row(c, r)));
// 自动填入当前汇率；使用者自己改过的数字不覆盖
async function fill(r: Row) {
  const c = r.cur, b = f.base; if (!c || c === b || (r.rate && !r.auto)) return;
  r.rate = ''; r.loading = true;
  try {
    const v = (await api<{ rates: Rates }>('GET', `/rates/${b}`)).rates[c];
    if (r.cur !== c || f.base !== b || r.rate) return;
    if (!v) throw new Error(tr('没有这个币别的参考汇率，请自己填写'));
    r.rate = String(v); r.auto = true;
  } catch (e) { ui.toast((e as Error).message); } finally { r.loading = false; }
}
function pick(r: Row) { r.auto = true; fill(r); }
async function save() {
  const rates: Rates = {};
  for (const { cur: c, rate } of rows.value) {
    const v = rate.trim();
    if ((!v && !c) || (!p.g && !v)) continue;
    if (!c || !(Number(v) > 0)) throw new Error(tr('请把币别和汇率填完整，或移除那一行'));
    if (rates[c]) throw new Error(tr('{c} 重复了', { c }));
    rates[c] = Number(v);
  }
  const r = await api<{ id: number }>(p.g ? 'PUT' : 'POST', p.g ? `/groups/${p.g.id}` : '/groups', { ...f, rates });
  await session.load();
  if (p.g) { await group.refresh(); emit('close'); } else router.push(`/g/${r.id}`);
}
</script>

<template>
  <BaseModal help="group" keep="ask" :title="g ? tr('团的设定') : tr('建立团')" @close="emit('close')">
    <ActForm :action="save" :submit="g ? tr('保存') : tr('建立')">
      <label class="f">{{ tr('团名') }}<input v-model="f.name" required maxlength="60" :placeholder="tr('例如：泰国合艾 3 天')" :disabled="!owner"></label>
      <div class="two"><label class="f">{{ tr('出发日期（选填）') }}<input v-model="f.start_date" type="date" :disabled="!owner"></label><label class="f">{{ tr('回程日期') }}<input v-model="f.end_date" type="date" required :min="f.start_date || undefined" :max="last" :disabled="!owner"></label></div>
      <p class="small mute">{{ tr('行程最长 1 年。') }}{{ tripKeep() }}</p>
      <label class="f">{{ tr('结算币别（建立后不能改）') }}<select v-model="f.base" :disabled="!!g" @change="rows.forEach(fill)"><option v-for="c in curs()" :key="c" :value="c">{{ curName(c) }}</option></select></label>
      <div class="stack">
        <div><h3>{{ tr('其他币别的汇率') }}</h3><p class="small mute">{{ g ? tr('修改汇率会重新换算这个团的所有外币账目，并留下记录。') : tr('会用到外币才需要加，之后也能再加。') }}</p></div>
        <div class="stack">
          <div v-for="r in rows" :key="r.id" class="row" style="gap:8px">
            <span class="num small">1 {{ f.base }} =</span>
            <input v-model="r.rate" inputmode="decimal" :aria-label="tr('汇率')" :placeholder="r.loading ? tr('读取中…') : tr('汇率')" @input="r.auto = false">
            <select v-model="r.cur" :aria-label="tr('币别')" @change="pick(r)"><option value="">{{ tr('选择币别') }}</option><option v-for="c in curs()" :key="c" :value="c">{{ curName(c) }}</option></select>
            <button type="button" class="icon" :aria-label="tr('移除这个币别')" @click="rows = rows.filter(x => x !== r)"><Icon n="x" /></button>
          </div>
        </div>
        <div><button type="button" class="btn sm" @click="rows.push(row())">{{ tr('加币别') }}</button></div>
        <p class="small mute">{{ tr('选好币别会自动填入参考汇率（每天更新），可以自己改。来源：') }}<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Exchange Rate API</a></p>
      </div>
    </ActForm>
  </BaseModal>
</template>
