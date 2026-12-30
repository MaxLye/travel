<script setup lang="ts">
// 检举一个人；已经禁言的，能解除的人在这里看理由并解除。没给 room 就是团，s: 是小群，d: 是私讯
import { computed, ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
// 私讯只回 dm、told、mine；left 只有团有，can 只有小群有
interface Status { dm?: boolean; told: number[]; mine: boolean; left?: boolean; can?: boolean; ratio: number; need: number; enough: boolean; count: number; muted: boolean; mutes: number; why: { reason: string; message_id: number | null }[] }
const p = defineProps<{ m: { id: number; name: string }; msg?: number; room?: string }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), session = useSession(), ui = useUi(), small = p.room?.[0] === 's', id = p.room?.slice(2), name = p.m.name;
const url = `${p.room ? `/rooms/${encodeURIComponent(p.room)}` : `/groups/${group.id}`}/members/${p.m.id}`, chat = small ? `/s/${id}` : `/g/${group.id}/chat`;
const d = ref<Status | null>(null), error = ref(''), reason = ref(''), told = computed(() => !!p.msg && d.value!.told.includes(p.msg)), can = computed(() => small ? d.value!.can : group.data?.me.can_members); // told：这则讯息自己检举过了
const fresh = () => (p.room ? session.load() : group.refresh()).catch(() => {});
async function load() { error.value = ''; try { d.value = await api<Status>('GET', url + '/report'); } catch (e) { error.value = (e as Error).message; } }
load();
async function send() { const was = d.value!.muted; d.value = await api<Status>('POST', url + '/report', { reason: reason.value, message_id: p.msg }); ui.toast(d.value.muted && !was ? tr('已达到比例，{name} 被禁言了', { name }) : tr('检举已送出')); fresh(); if (d.value.dm) emit('close'); }
async function undo() { d.value = await api<Status>('DELETE', url + '/report'); reason.value = ''; ui.toast(tr('已撤回检举')); if (d.value.dm) emit('close'); }
async function unmute() { await api('POST', (small ? `/circles/${id}/members/${p.m.id}` : url) + '/unmute'); emit('close'); ui.toast(tr('已解除禁言')); await fresh(); }
</script>

<template>
  <BaseModal help="members" :title="d?.muted ? tr('{name} 被禁言中', { name }) : tr('检举 {name}', { name })" @close="emit('close')">
    <p v-if="error">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('再试一次') }}</button></p>
    <p v-else-if="!d" class="mute">{{ tr('读取中…') }}</p>
    <p v-else-if="d.left">{{ tr('对方已经离开这个团了。') }}</p>
    <template v-else-if="d.dm">
      <template v-if="told || !msg"><p>{{ msg ? tr('这则讯息你已经检举过了。') : tr('你检举了 {name}，现在你们都不能传讯息。', { name }) }}</p><p class="small mute">{{ tr('撤回之后可以继续聊，被检举的讯息也会恢复显示。') }}</p><Btn v-if="d.mine" :action="undo">{{ tr('撤回我的检举') }}</Btn></template>
      <ActForm v-else :action="send">
        <div class="card stack xs"><p>{{ tr('检举后对方不能再传讯息给你，直到你撤回；这则讯息会先遮住，对方也不能删除它。') }}</p><p><b>{{ tr('私讯只有两个人，对方会猜到是你检举的。') }}</b></p></div>
        <label class="f">{{ tr('原因（选填）') }}<textarea v-model="reason" rows="3" maxlength="300"></textarea></label>
        <p class="small mute">{{ tr('原因不会给对方看，系统资料库会留下记录。') }}</p>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('取消') }}</button><button class="btn bad">{{ tr('检举') }}</button></div>
      </ActForm>
    </template>
    <template v-else>
      <template v-if="d.muted">
        <p>{{ small ? tr('暂时不能在这个小群发言，要由群主或管理员解除。这是第 {n} 次。', { n: d.mutes }) : tr('暂时不能在群聊发言，要由团主或管理组员解除。这是第 {n} 次。', { n: d.mutes }) }}</p>
        <section v-if="d.why.length" class="stack"><h3>{{ tr('检举的理由') }}</h3><div class="list"><div v-for="(w, i) in d.why" :key="i"><div class="grow">{{ w.reason || tr('（没有写理由）') }}</div><RouterLink v-if="w.message_id" class="btn sm" :to="`${chat}?m=${w.message_id}`">{{ tr('看那则讯息') }}</RouterLink></div></div></section>
        <Btn v-if="can" class="main" :action="unmute">{{ tr('解除禁言') }}</Btn>
      </template>
      <div v-if="!d.muted || msg" class="card stack xs"><p>{{ small ? d.muted ? tr('这个小群设定 {ratio}% 的人检举，被检举的讯息就会遮住。', { ratio: d.ratio }) : tr('这个小群设定 {ratio}% 的人检举，就会在小群禁言，被检举的讯息也会遮住。', { ratio: d.ratio }) : d.muted ? tr('这个团设定 {ratio}% 的团员检举，被检举的讯息就会遮住。', { ratio: d.ratio }) : tr('这个团设定 {ratio}% 的团员检举，就会在群聊禁言，被检举的讯息也会遮住。', { ratio: d.ratio }) }}</p><p v-if="d.enough"><b>{{ tr('需要 {need} 人，目前 {n} 人', { need: d.need, n: d.count }) }}</b></p><p v-else><b>{{ small ? tr('人数太少，至少要有 3 个人才能检举') : tr('人数太少，至少要有 3 位正式团员才能检举') }}</b></p></div>
      <template v-if="told || (d.mine && !msg)"><p>{{ msg ? tr('这则讯息你已经检举过了。') : tr('你已经检举过了。') }}</p><Btn v-if="d.mine" :action="undo">{{ tr('撤回我的检举') }}</Btn></template>
      <ActForm v-else-if="d.enough && (msg || !d.muted)" :action="send">
        <p v-if="msg">{{ tr('达到比例后，这则讯息会对所有人遮住，要另外点开才看得到，对方也不能删除它。') }}<template v-if="d.mine"> {{ tr('你检举过对方了，人数不会重复计算。') }}</template></p>
        <label class="f">{{ tr('原因（选填）') }}<textarea v-model="reason" rows="3" maxlength="300"></textarea></label>
        <p class="small mute">{{ small ? tr('画面上不会显示是谁检举的。成立之后，群主和管理员看得到原因，但看不到你的名字。系统资料库会留下记录。') : tr('画面上不会显示是谁检举的。成立之后，团主和管理组员看得到原因，但看不到你的名字。系统资料库会留下记录。') }}</p>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('取消') }}</button><button class="btn bad">{{ tr('检举') }}</button></div>
      </ActForm>
    </template>
  </BaseModal>
</template>
