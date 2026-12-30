import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { api, isCached } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { overlay } from '../lib/overlay.ts';
import type { GroupData, Member } from '../../shared/types.ts';
import { useSession } from './session.ts';
import { useSync } from './sync.ts';

// The trip that is open now. raw comes from the server, data adds changes not synced yet. rev goes up with every update, so the tabs know they have to read their own data again
export const useGroup = defineStore('group', () => {
  const raw = shallowRef<GroupData | null>(null), rev = ref(0), id = computed(() => raw.value?.group.id ?? null);
  // Nicknames are filled in here, so name is already the familiar one on every page; own is the original name, only there when there is a nickname
  const named = computed(() => { const d = raw.value, { nick } = useSession(); return d && { ...d, members: d.members.map(m => { const name = nick(m.id); return name ? { ...m, name, own: m.name } : m; }) }; });
  const data = computed(() => named.value && overlay(named.value, useSync().items, useSession().me?.user.id));
  let want: number | null = null, seq = 0;
  function accept(d: GroupData) { raw.value = d; rev.value++; }
  async function load(gid: number) {
    want = gid; const n = ++seq;
    if (id.value !== gid) raw.value = null;
    const d = await api<GroupData>('GET', `/groups/${gid}`);
    if (want === gid && n === seq && !(isCached(d) && id.value === gid)) accept(d); // Without a connection, do not replace what is on the page with old data
  }
  // Someone is sharing their location: the green dot on the tab follows the live updates without reading the whole trip again
  function glow(gid: number, until: number) { const d = raw.value; if (d?.group.id === gid && !(d.group.live_until! >= until - 5000)) raw.value = { ...d, group: { ...d.group, live_until: until } }; }
  const refresh = async () => { if (want) await load(want); };
  function clear() { want = null; seq++; raw.value = null; }
  // What I can do in this trip. After locking it is read only, so pages should always ask may and never look at the permissions in me (handling reports is about chat and is not affected)
  const locked = computed(() => !!raw.value?.group.locked_at), may = computed(() => {
    const m = raw.value?.me, there = !!m, edit = there && !locked.value;
    return { edit, expenses: edit && m.can_expenses, members: edit && m.can_members, spots: edit && m.can_spots, owner: edit && m.owner, pay: edit || there && m.owner }; // pay: record repayments for anyone, after locking only the owner can; for my own see the settle page
  });
  const members = computed(() => named.value?.members || []), byId = computed(() => new Map(members.value.map(m => [m.id, m])));
  const member = (x: number): Partial<Member> & Pick<Member, 'id' | 'name'> => byId.value.get(x) || { id: x, name: tr('(unknown)') };
  const real = (x: number) => member(x).name, nm = (x: number, start?: boolean) => x === useSession().me?.user.id ? tr(start ? 'You' : 'you') : real(x);
  // How many repayments are waiting for me to confirm
  const asks = computed(() => (data.value?.expenses || []).filter(e => e.confirm_by && e.confirm_by === data.value!.me.id).length);
  return { raw, data, rev, id, locked, may, asks, glow, accept, load, refresh, clear, members, member, real, nm };
});
