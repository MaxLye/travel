<script setup lang="ts">
// 代管成员 → 正式成员：先算给使用者看会转多少、转完各人欠多少，确认后才送出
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
const same = list.value.filter(x => keys(x).some(k => keys(p.m).includes(k))), to = ref<number | ''>(same.length === 1 ? same[0].id : ''); // 同名只有一位时先帮忙选好
const view = computed(() => {
  if (!to.value || !group.data) return null;
  const { expenses, members, group: g } = group.data, ms = members.filter(x => x.status !== 'merged' && x.id !== id), nets = (l: Balance[]) => new Map(l.map(h => [h.user_id, h.net]));
  const own = expenses.filter(e => e.users.includes(id)), before = nets(group.data.households);
  const after = nets(households(balances(expenses.map(e => handOver(e, id, to.value as number)), ms.map(x => x.id), g.base, g.rates).list, new Map(ms.filter(x => x.is_ward).map(x => [x.id, x.guardian_id]))));
  const diff = Math.max(0, ...[...after].filter(([u]) => u !== guard && u !== to.value).map(([u, v]) => Math.abs(v - (before.get(u) || 0))));
  return { base: g.base, n: own.length, both: own.filter(e => e.users.includes(to.value as number)).length, diff, sum: group.data.balances.find(b => b.user_id === id)?.owed || 0,
    rows: [...new Set([to.value, guard])].map(u => ({ u, before: before.get(u) || 0, after: after.get(u) || 0 })) };
});
const net = (v: number) => v ? `${v > 0 ? tr('应收') : tr('未付')} ${money(Math.abs(v), view.value!.base)}` : tr('结清');
async function save() {
  const name = group.real(to.value as number);
  await api('POST', `/groups/${group.id}/wards/${id}/convert`, { to: to.value });
  await group.refresh().catch(() => {}); emit('close'); ui.toast(tr('已转到 {name} 名下', { name }));
}
</script>

<template>
  <BaseModal help="invite" :title="tr('把 {name} 转成正式成员', { name: m.name })" @close="emit('close')">
    <ActForm :action="save" :submit="tr('确认转换')">
      <p class="mute">{{ tr('选他本人的账号。{name} 在这个团的旧账会全部转到对方名下，之后由对方自己结算。', { name: m.name }) }}</p>
      <label class="f">{{ tr('转成哪一位团员') }}<select v-model="to" required><option value="" disabled>{{ tr('请选择') }}</option><option v-for="x in list" :key="x.id" :value="x.id">{{ x.name }}{{ x.id === guard ? tr('（目前的监护人）') : '' }}</option></select></label>
      <p class="small mute">{{ tr('名单里没有他？请先邀请他注册并加入这个团。') }}</p>
      <section v-if="view" class="stack" aria-live="polite">
        <div class="row between"><h3>{{ tr('会转过去的账目') }}</h3><b class="num">{{ tr('{n} 笔', { n: view.n }) }} · {{ money(view.sum, view.base) }}</b></div>
        <div class="list"><div v-for="r in view.rows" :key="r.u"><div class="grow"><div>{{ group.real(r.u) }}</div><div class="small mute num">{{ tr('现在：{x}', { x: net(r.before) }) }}</div></div><b class="num" :class="{ in: r.after > 0, out: r.after < 0 }">{{ net(r.after) }}</b></div></div>
        <p v-if="view.both" class="small mute">{{ tr('有 {n} 笔账目两个人本来都有份，会合并成一个人付两份。', { n: view.both }) }}</p>
        <p v-if="view.diff" class="small mute">{{ tr('除不尽的零头会重新分配，其他人最多相差 {x}。', { x: money(view.diff, view.base) }) }}</p>
        <p class="small mute">{{ tr('转换后不能复原，时间线会留下记录。') }}</p>
      </section>
    </ActForm>
  </BaseModal>
</template>
