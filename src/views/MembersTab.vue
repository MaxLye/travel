<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import Avatar from '../components/Avatar.vue';
import Btn from '../components/Btn.vue';
import Icon from '../components/Icon.vue';
import { tr } from '../lib/i18n.ts';
import AliasDialog from '../dialogs/AliasDialog.vue';
import ConvertDialog from '../dialogs/ConvertDialog.vue';
import InviteDialog from '../dialogs/InviteDialog.vue';
import MemberDialog from '../dialogs/MemberDialog.vue';
import WardDialog from '../dialogs/WardDialog.vue';
import { api } from '../lib/api.ts';
import { vcards } from '../lib/contacts.ts';
import { download, tree, when } from '../lib/format.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { ApiError } from '../lib/api.ts';
import type { Invite, Member } from '../../shared/types.ts';
const group = useGroup(), ui = useUi(), my = useSession().me!.user.id, me = computed(() => group.data!.me), invites = ref<Invite[]>([]);
const on = computed(() => group.members.filter(m => m.status === 'active'));
// 代管成员排在监护人下面；监护人不在名单里的照样自己一行
const rows = computed(() => { const ids = new Set(on.value.map(m => m.id)), under = (m: Member) => m.is_ward && ids.has(m.guardian_id!); return tree(on.value.filter(m => !under(m)), m => on.value.filter(k => under(k) && k.guardian_id === m.id)); });
// 已离团的只列出还跟账目有关的：付款、分账、登记过账目，或监护的代管成员有账。其他的不显示（资料还在，时间线照样看得到名字）
const off = computed(() => {
  const s = new Set(group.data!.expenses.flatMap(e => [e.payer_id, e.created_by, ...e.users]));
  for (const m of group.members) if (m.status !== 'merged' && s.has(m.id)) s.add(m.guardian_id!);
  return group.members.filter(m => m.status !== 'active' && m.status !== 'merged' && s.has(m.id));
});
const load = async () => { invites.value = me.value.can_members ? await api<Invite[]>('GET', `/groups/${group.id}/invites`) : []; };
watch(() => group.rev, () => ui.run(async () => { try { await load(); } catch (e) { if (!(e as ApiError).offline) throw e; } }), { immediate: true }); // 没网络时看不到邀请，其他照样显示
const via = (m: Member) => { const j = m.joins.at(-1); return m.is_ward ? tr('由{a}代管 · {b}加入', { a: group.nm(m.guardian_id!), b: group.nm(m.added_by!) }) : j ? tr(j.method === 'qr' ? '通过 {name} 的 QR code 加入' : '通过 {name} 的链接加入', { name: group.real(j.inviter_id) }) : tr('建立这个团'); }; // 没有邀请记录的正式成员只有建团的人；团主可能换过，不能看 owner
const from = (m: Member) => [m.own && tr('原名：{name}', { name: m.own }), via(m)].filter(Boolean).join(' · ');
async function invite() { const { id } = await api<{ id: number }>('POST', `/groups/${group.id}/invites`, {}); await load(); ui.open(InviteDialog, { invite: invites.value.find(i => i.id === id)! }); }
const revoke = (i: Invite) => ui.confirm(tr('停用这个邀请？'), tr('之后没有人能再用它加入，已加入的团员不受影响。'), tr('停用'), async () => { await api('DELETE', `/groups/${group.id}/invites/${i.id}`); await load(); });
const book = () => download(`${group.data!.group.name}-${tr('通讯录')}.vcf`, vcards(on.value.filter(m => !m.is_ward)), 'text/vcard');
</script>

<template>
  <div class="stack lg">
    <div class="row wrap">
      <Btn v-if="group.may.members" class="gold" :action="invite"><Icon n="plus" />{{ tr('邀请组员') }}</Btn>
      <button v-if="group.may.members" type="button" class="btn" @click="ui.open(WardDialog)"><Icon n="plus" />{{ tr('加代管成员') }}</button>
      <button type="button" class="btn" @click="book"><Icon n="down" />{{ tr('下载全团通讯录') }}</button>
    </div>
    <section class="stack">
      <h2>{{ tr('团员 {n} 人', { n: on.length }) }}</h2>
      <div class="list"><button v-for="{ m, cls } in rows" :key="m.id" type="button" :class="cls" @click="ui.open(MemberDialog, { id: m.id })">
        <Avatar :id="m.id" :name="m.name" />
        <div class="grow"><div class="row wrap" style="gap:4px 6px"><h3>{{ m.name }}</h3><span v-if="m.owner" class="tag gold">{{ tr('团主') }}</span><span v-if="m.is_ward" class="tag">{{ tr('代管') }}</span><span v-if="!m.owner && m.can_expenses" class="tag">{{ tr('管账目') }}</span><span v-if="!m.owner && m.can_members" class="tag">{{ tr('管组员') }}</span><span v-if="!m.owner && m.can_spots" class="tag">{{ tr('管行程与地图') }}</span><span v-if="m.muted" class="tag muted">{{ tr('禁言中') }}</span></div><div class="small mute">{{ from(m) }} · {{ when(m.joined_at) }}</div></div><span v-if="m.rated" class="small num score" :aria-label="tr('评价 {n} 颗星', { n: m.stars! })"><i>★</i> {{ m.stars!.toFixed(1) }}</span>
      </button></div>
    </section>
    <section v-if="invites.length" class="stack">
      <h2>{{ tr('邀请记录') }}</h2>
      <div class="list"><div v-for="i in invites" :key="i.id" style="align-items:flex-start">
        <div class="grow"><div><b>{{ tr('{name} 的邀请 #{id}', { name: group.real(i.creator_id), id: i.id }) }}</b>&nbsp;<span v-if="!i.usable" class="tag">{{ tr('已停用') }}</span></div><div class="small mute">{{ tr('{at} 建立', { at: when(i.created_at) }) }}</div>
          <div v-for="(j, k) in i.joins" :key="k" class="small">{{ group.real(j.user_id) }} · {{ j.method === 'qr' ? 'QR code' : tr('链接') }} · {{ when(j.at) }}</div><div v-if="!i.joins.length" class="small mute">{{ tr('还没有人使用') }}</div></div>
        <button v-if="group.may.edit && i.usable && i.link_token" type="button" class="btn sm" @click="ui.open(InviteDialog, { invite: i })">{{ tr('分享') }}</button>
        <button v-if="group.may.edit && i.usable && (me.owner || i.creator_id === my)" type="button" class="btn sm bad" @click="revoke(i)">{{ tr('停用') }}</button>
      </div></div>
    </section>
    <section v-if="off.length" class="stack">
      <h2>{{ tr('已离团') }}</h2>
      <div class="list"><div v-for="m in off" :key="m.id"><Avatar open :id="m.id" :name="m.name" /><div class="grow"><h3>{{ m.name }}</h3><div class="small mute">{{ from(m) }} · {{ when(m.ended_at!) }} {{ m.deleted ? tr('账号已删除') : m.status === 'left' ? tr('自行退出') : tr('被移除') }}</div></div><div class="acts"><button type="button" class="btn sm" @click="ui.open(AliasDialog, { m })">{{ tr('备注名') }}</button><button v-if="m.is_ward && group.may.members" type="button" class="btn sm" @click="ui.open(ConvertDialog, { m })">{{ tr('转成正式成员') }}</button></div></div></div>
    </section>
  </div>
</template>
