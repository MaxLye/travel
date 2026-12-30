<script setup lang="ts">
import { computed, reactive, type Component } from 'vue';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import Stars from '../components/Stars.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { ctHref, ctName, vcards } from '../lib/contacts.ts';
import { download, when } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import AliasDialog from './AliasDialog.vue';
import ConvertDialog from './ConvertDialog.vue';
import ReportDialog from './ReportDialog.vue';
import ReviewsDialog from './ReviewsDialog.vue';
import WardDialog from './WardDialog.vue';
import type { GroupMe, Member } from '../../shared/types.ts';
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), session = useSession();
const m = computed(() => group.member(p.id)), me = computed<Partial<GroupMe>>(() => group.data?.me || {}), self = p.id === session.me!.user.id;
const now = () => ({ can_expenses: !!m.value.can_expenses, can_members: !!m.value.can_members, can_spots: !!m.value.can_spots }), f = reactive(now());
async function perm() {
  if (!await ui.run(() => api('PUT', `/groups/${group.id}/members/${p.id}`, { ...f }))) Object.assign(f, now()); else ui.toast(tr('权限已更新'));
}
function remove() {
  const x = m.value, gid = group.id; emit('close');
  ui.confirm(tr('把 {name} 移出？', { name: x.name }), x.is_ward ? tr('已有的份额会保留，继续由监护人结算。') : tr('对方的账目会保留并继续计算，但对方看不到团内资料。还没用的邀请链接也会一起停用。'), tr('移出'), async () => { await api('DELETE', `/groups/${gid}/members/${x.id}`); await group.refresh(); });
}
const swap = (dialog: Component) => { const x = m.value; emit('close'); ui.open(dialog, { m: x }); }, merged = computed(() => group.members.filter(x => x.status === 'merged' && x.guardian_id === p.id));
</script>

<template>
  <BaseModal help="members" :title="m.name" @close="emit('close')">
    <Avatar v-if="session.face(id)" :id="id" open class="bigface" :name="m.name" />
    <div v-if="!self" class="row between"><span class="small mute">{{ m.own ? tr('原名：{name}', { name: m.own }) : tr('认不出是谁？可以取一个只有你看得到的名字。') }}</span><button type="button" class="btn sm" @click="swap(AliasDialog)">{{ m.own ? tr('修改备注名') : tr('加备注名') }}</button></div>
    <template v-if="m.is_ward">
      <p>{{ tr('代管成员，费用由{name}结算。', { name: group.nm(m.guardian_id!) }) }}</p><p class="small mute">{{ tr('{at} 由 {name} 加入', { at: when(m.joined_at!), name: group.real(m.added_by!) }) }}</p>
      <template v-if="group.may.members">
        <button type="button" class="btn main" @click="swap(ConvertDialog)">{{ tr('转成正式成员') }}</button><p class="small mute">{{ tr('他自己注册并加入这个团之后，可以把旧账转到他的账号。') }}</p>
        <div class="two"><button type="button" class="btn bad" @click="remove">{{ tr('移出这个团') }}</button><button type="button" class="btn" @click="swap(WardDialog)">{{ tr('修改') }}</button></div>
      </template>
    </template>
    <template v-else>
      <RouterLink v-if="!self" class="btn main" :to="`/dm/${m.id}`"><Icon n="chat" />{{ tr('私讯') }}</RouterLink>
      <div class="list"><button type="button" class="ratebtn" @click="swap(ReviewsDialog)"><div class="grow"><template v-if="m.rated"><Stars :n="m.stars!" /> <b class="num">{{ m.stars!.toFixed(1) }}</b> <span class="small mute">{{ tr('{n} 则评价', { n: m.rated }) }}</span></template><span v-else class="mute">{{ tr('还没有人评价') }}</span></div><span class="btn sm">{{ self || !group.may.edit ? tr('查看') : tr('看评价和打分') }}</span></button></div>
      <div v-if="m.muted" class="row between keepbar" style="margin:0"><span>{{ tr('禁言中，暂时不能在群聊发言。') }}</span><button v-if="!self" type="button" class="btn sm" @click="swap(ReportDialog)">{{ me.can_members ? tr('处理') : tr('查看') }}</button></div>
      <section class="stack">
        <h3>{{ tr('联络方式') }}</h3>
        <div v-if="m.contacts?.length" class="list">
          <div v-for="(c, i) in m.contacts" :key="i"><div class="grow"><div class="small mute">{{ ctName(c) }}</div>{{ c.value }}</div><a v-if="ctHref(c)" class="btn sm" :href="ctHref(c)" target="_blank" rel="noopener noreferrer">{{ tr('打开') }}</a><button type="button" class="btn sm" @click="ui.copy(c.value)">{{ tr('复制') }}</button></div>
        </div>
        <p v-else class="mute">{{ self ? tr('你还没有填写联络方式。') : tr('对方还没有填写。') }}</p>
        <RouterLink v-if="self" class="btn" to="/me">{{ tr('编辑我的联络方式') }}</RouterLink>
        <button v-else-if="m.contacts?.length" type="button" class="btn" @click="download(`${m.name}.vcf`, vcards([m as Member]), 'text/vcard')">{{ tr('存成联络人档案') }}</button>
      </section>
      <section v-if="group.may.owner && !m.owner" class="card"><h3>{{ tr('权限') }}</h3><label class="check"><input v-model="f.can_expenses" type="checkbox" @change="perm">{{ tr('管理所有人的账目与汇率') }}</label><label class="check"><input v-model="f.can_members" type="checkbox" @change="perm">{{ tr('管理组员（邀请与移除）') }}</label><label class="check"><input v-model="f.can_spots" type="checkbox" @change="perm">{{ tr('管理行程与地图（新增、修改与删除）') }}</label></section>
      <section v-if="m.joins?.length || merged.length"><h3>{{ tr('加入记录') }}</h3><p v-for="(j, i) in m.joins" :key="i" class="small mute">{{ when(j.at) }} · {{ tr(j.method === 'qr' ? '{name} 的 QR code（邀请 #{id}）' : '{name} 的链接（邀请 #{id}）', { name: group.real(j.inviter_id), id: j.invite_id }) }}</p><p v-for="x in merged" :key="x.id" class="small mute">{{ when(x.ended_at!) }} · {{ tr('由代管成员「{name}」转成正式成员', { name: x.name }) }}</p></section>
      <button v-if="!self && !m.muted" type="button" class="btn" @click="swap(ReportDialog)"><Icon n="flag" />{{ tr('检举') }}</button>
      <button v-if="!self && !m.owner && (group.may.owner || (group.may.members && !m.can_expenses && !m.can_members && !m.can_spots))" type="button" class="btn bad" @click="remove">{{ tr('移出这个团') }}</button>
    </template>
  </BaseModal>
</template>
