import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { api, isCached } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { overlay } from '../lib/overlay.ts';
import type { GroupData, Member } from '../../shared/types.ts';
import { useSession } from './session.ts';
import { useSync } from './sync.ts';

// 目前打开的团；raw 是后端给的，data 再叠上还没同步的改动。rev 每次更新加一，让各分页知道要重新读取自己的资料
export const useGroup = defineStore('group', () => {
  const raw = shallowRef<GroupData | null>(null), rev = ref(0), id = computed(() => raw.value?.group.id ?? null);
  // 备注名在这里就换上，后面每个画面的 name 都是自己看得懂的；own 是对方原本的名字，有备注名时才有
  const named = computed(() => { const d = raw.value, { nick } = useSession(); return d && { ...d, members: d.members.map(m => { const name = nick(m.id); return name ? { ...m, name, own: m.name } : m; }) }; });
  const data = computed(() => named.value && overlay(named.value, useSync().items, useSession().me?.user.id));
  let want: number | null = null, seq = 0;
  function accept(d: GroupData) { raw.value = d; rev.value++; }
  async function load(gid: number) {
    want = gid; const n = ++seq;
    if (id.value !== gid) raw.value = null;
    const d = await api<GroupData>('GET', `/groups/${gid}`);
    if (want === gid && n === seq && !(isCached(d) && id.value === gid)) accept(d); // 连不上时不用旧资料盖掉画面上的
  }
  // 有人在分享位置：分页上的绿点跟着即时通知亮，不用整团重读
  function glow(gid: number, until: number) { const d = raw.value; if (d?.group.id === gid && !(d.group.live_until! >= until - 5000)) raw.value = { ...d, group: { ...d.group, live_until: until } }; }
  const refresh = async () => { if (want) await load(want); };
  function clear() { want = null; seq++; raw.value = null; }
  // 在这个团能做什么。锁团后只能看，所以各画面都问 may，不要直接看 me 的权限（处理检举是管聊天的，不受影响）
  const locked = computed(() => !!raw.value?.group.locked_at), may = computed(() => {
    const m = raw.value?.me, there = !!m, edit = there && !locked.value;
    return { edit, expenses: edit && m.can_expenses, members: edit && m.can_members, spots: edit && m.can_spots, owner: edit && m.owner, pay: edit || there && m.owner }; // pay：替任何人登记还款，锁团后只有团主可以；自己的还款看结算页
  });
  const members = computed(() => named.value?.members || []), byId = computed(() => new Map(members.value.map(m => [m.id, m])));
  const member = (x: number): Partial<Member> & Pick<Member, 'id' | 'name'> => byId.value.get(x) || { id: x, name: tr('（未知）') };
  const real = (x: number) => member(x).name, nm = (x: number, start?: boolean) => x === useSession().me?.user.id ? tr(start ? '你#start' : '你') : real(x);
  // 等我确认的还款有几笔
  const asks = computed(() => (data.value?.expenses || []).filter(e => e.confirm_by && e.confirm_by === data.value!.me.id).length);
  return { raw, data, rev, id, locked, may, asks, glow, accept, load, refresh, clear, members, member, real, nm };
});
