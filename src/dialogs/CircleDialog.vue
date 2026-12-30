<script setup lang="ts">
// 小群的设定：成员与管理员、群名、推播、检举比例、离开
import { computed, ref, shallowRef, watch } from 'vue';
import { MIN_REPORTS, RATIOS, needed } from '../../shared/report.ts';
import ActForm from '../components/ActForm.vue';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import Icon from '../components/Icon.vue';
import MsgMenu from '../components/MsgMenu.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { talkKeep } from '../lib/keep.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import PeopleDialog from './PeopleDialog.vue';
import ReportDialog from './ReportDialog.vue';
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), me = session.me!.user.id, url = `/circles/${p.id}`;
const c = computed(() => session.circle(p.id)), name = ref(c.value?.name || ''); watch(c, v => { if (!v) emit('close'); });
const people = computed(() => (c.value?.people || []).map(u => ({ ...u, real: u.name, owner: u.id === c.value!.owner, name: u.id === me ? tr('你#start') : session.nick(u.id, u.name) })));
const owner = computed(() => c.value?.owner === me), man = computed(() => owner.value || !!people.value.find(u => u.id === me)?.admin);
const voters = computed(() => people.value.length - 1), steps = computed(() => [...new Set([...RATIOS, c.value!.ratio])].sort((a, b) => a - b));
const put = async (path: string, v: unknown) => { await api('PUT', url + path, v); await session.load(); ui.toast(tr('已保存')); };
const pick = (e: Event, path: string, v: unknown, was: string | number) => { const el = e.target as HTMLSelectElement; return ui.run(async () => { try { await put(path, v); } catch (x) { el.value = String(was); throw x; } }); };
const remove = (u: { id: number; name: string }) => ui.confirm(tr('把 {name} 移出小群？', { name: u.name }), tr('他会看不到这个小群，之前的讯息会留着。'), tr('移出'), async () => { await api('DELETE', `${url}/members/${u.id}`); await session.load(); });
const leave = () => ui.confirm(tr('离开这个小群？'), people.value.length > 1 ? tr('你会看不到这里的讯息。之后再被加进来，也只看得到新的。') : tr('你是最后一个人，离开后这里的图片和录音会一起删除。'), tr('离开小群'), async () => { await api('DELETE', `${url}/members/${me}`); await session.load(); });
// 每个人能做的事收在「⋯」里
const menu = shallowRef<{ id: number; anchor: HTMLElement } | null>(null), acts = (u: typeof people.value[number]) => u.id === me ? [] : [
  owner.value && { k: 'admin', icon: 'key', text: u.admin ? tr('取消管理员') : tr('设为管理员'), run: () => ui.run(put, `/members/${u.id}`, { admin: !u.admin }) },
  { k: 'flag', icon: 'flag', text: u.muted ? man.value ? tr('处理禁言') : tr('查看禁言') : tr('检举'), bad: !u.muted, run: () => ui.open(ReportDialog, { m: { id: u.id, name: u.name }, room: `s:${p.id}` }) },
  (owner.value || (man.value && !u.owner && !u.admin)) && { k: 'out', icon: 'x', text: tr('移出小群'), bad: true, run: () => remove(u) },
].filter(x => !!x);
const menuItems = computed(() => { const u = menu.value && people.value.find(x => x.id === menu.value!.id); return u ? acts(u) : []; });
</script>

<template>
  <BaseModal help="talk" v-if="c" :title="session.titleOf(c)" @close="emit('close')">
    <section class="stack"><div class="row between"><h3>{{ tr('{n} 人', { n: people.length }) }}</h3><button v-if="man" type="button" class="btn sm" @click="ui.open(PeopleDialog, { id })">{{ tr('加人') }}</button></div>
      <div class="list"><div v-for="u in people" :key="u.id" class="mate"><Avatar open :id="u.id" :name="u.id === me ? u.real : u.name" /><div class="grow row wrap" style="gap:4px 6px"><span>{{ u.name }}</span><span v-if="u.owner" class="tag gold">{{ tr('群主') }}</span><span v-else-if="u.admin" class="tag">{{ tr('管理员') }}</span><span v-if="u.muted" class="tag muted">{{ tr('禁言中') }}</span></div><button v-if="u.id !== me" type="button" class="icon" aria-haspopup="menu" :aria-expanded="menu?.id === u.id" :aria-label="tr('{name} 的选项', { name: u.name })" @click="menu = menu?.id === u.id ? null : { id: u.id, anchor: $event.currentTarget as HTMLElement }"><Icon n="dots" /></button></div></div>
      <MsgMenu v-if="menuItems.length" :key="menu!.id" :anchor="menu!.anchor" :items="menuItems" :label="tr('成员的选项')" @close="menu = null" />
      <p class="small mute">{{ tr('群主和管理员可以加人、移出人、改群名和解除禁言。群主离开后，由管理员接手；没有管理员就是最早加入的人。') }}</p></section>
    <div v-if="man" class="card"><ActForm :action="() => put('', { name })" :submit="tr('保存')"><label class="f">{{ tr('群名') }}<input v-model="name" maxlength="40" :placeholder="tr('不填就显示大家的名字')"></label></ActForm></div>
    <div class="card"><label class="f">{{ tr('这个小群的推播') }}<select name="chat" :value="c.notify" @change="pick($event, '/notify', { chat: ($event.target as HTMLSelectElement).value }, c.notify)"><option value="all">{{ tr('所有讯息') }}</option><option value="mention">{{ tr('只有 @我 或 @所有人 时') }}</option><option value="off">{{ tr('完全关闭') }}</option></select></label></div>
    <div class="card">
      <h3>{{ tr('检举与禁言') }}</h3>
      <label v-if="owner" class="f">{{ tr('多少比例的人检举才成立') }}<select name="ratio" :value="c.ratio" @change="pick($event, '', { ratio: Number(($event.target as HTMLSelectElement).value) }, c.ratio)"><option v-for="r in steps" :key="r" :value="r">{{ r }}%</option></select></label>
      <p v-else>{{ tr('检举成立的比例：{n}%（由群主设定）', { n: c.ratio }) }}</p>
      <p class="small mute" style="margin-top:8px">{{ voters >= MIN_REPORTS ? tr('以目前的人数，{need} 人检举同一个人，对方就会在这个小群禁言，直到群主或管理员解除；被检举的讯息也会同时遮住。', { need: needed(c.ratio, voters) }) : tr('人数太少，至少要有 3 个人才能检举') }}</p>
    </div>
    <p class="small mute">{{ talkKeep() }}</p>
    <button type="button" class="btn bad" @click="leave">{{ tr('离开小群') }}</button>
  </BaseModal>
</template>
