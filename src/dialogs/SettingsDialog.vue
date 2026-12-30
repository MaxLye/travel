<script setup lang="ts">
import { computed, reactive } from 'vue';
import { MIN_REPORTS, RATIOS, needed } from '../../shared/report.ts';
import { useRouter } from 'vue-router';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import Icon from '../components/Icon.vue';
import { MAPS } from '../../shared/maps.ts';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { tripKeep } from '../lib/keep.ts';
import { mapName, useMaps } from '../lib/maps.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import GroupDialog from './GroupDialog.vue';
const emit = defineEmits<{ close: [] }>(), group = useGroup(), session = useSession(), ui = useUi(), router = useRouter(), { group: g, me } = group.data!;
const f = reactive({ chat: me.notify_chat, expense: me.notify_expense });
const save = () => ui.run(async () => { await api('PUT', `/groups/${g.id}/notify`, { ...f }); await group.refresh(); ui.toast(tr('已保存')); });
// 检举比例：团主可以改，其他人看得到
const ratio = computed(() => group.data?.group.report_ratio ?? g.report_ratio), voters = computed(() => group.members.filter(m => m.status === 'active' && !m.is_ward).length - 1), steps = computed(() => [...new Set([...RATIOS, ratio.value])].sort((a, b) => a - b));
const setRatio = (e: Event) => { const el = e.target as HTMLSelectElement; return ui.run(async () => { try { await api('PUT', `/groups/${g.id}/report-ratio`, { ratio: Number(el.value) }); await group.refresh(); ui.toast(tr('已保存')); } catch (x) { el.value = String(ratio.value); throw x; } }); };
// 团预设的地图：团主选，个人可以在地图页改成自己的
const { team } = useMaps(), setMap = (e: Event) => { const el = e.target as HTMLSelectElement; return ui.run(async () => { try { await api('PUT', `/groups/${g.id}/map`, { map: el.value }); await group.refresh(); ui.toast(tr('已保存')); } catch (x) { el.value = team.value; throw x; } }); };
// 锁团：团主可以锁、可以再解开。锁住时这里只剩自己的推播与解锁
const locked = computed(() => group.locked), setLock = (on: boolean) => ui.run(async () => { await api('PUT', `/groups/${g.id}/lock`, { on }); await group.refresh(); ui.toast(on ? tr('已锁团') : tr('已解锁')); });
function edit() { emit('close'); ui.open(GroupDialog, { g, owner: me.owner }); }
function leave() {
  emit('close');
  ui.confirm(tr('退出这个团？'), tr('你的账目会保留在团里，但你将看不到团内资料。请先确认已结清。'), tr('退出'), async () => { await api('DELETE', `/groups/${g.id}/members/${session.me!.user.id}`); await session.load(); router.replace('/'); });
}
</script>

<template>
  <BaseModal help="group" :title="g.name" @close="emit('close')">
    <div class="card">
      <h3>{{ tr('这个团的推播') }}</h3>
      <label class="f">{{ tr('群组聊天') }}<select v-model="f.chat" name="chat" @change="save"><option value="all">{{ tr('所有讯息') }}</option><option value="mention">{{ tr('只有 @我 或 @所有人 时') }}</option><option value="off">{{ tr('完全关闭') }}</option></select></label>
      <label class="check"><input v-model="f.expense" type="checkbox" @change="save">{{ tr('与我有关的账目异动') }}</label>
      <p class="small mute">{{ tr('只影响你自己。关闭后不会跳通知，未读数字还是看得到。') }}</p>
      <p class="small mute">{{ tr('推播要先在每台装置上开启一次。') }}</p><RouterLink to="/me" class="small">{{ tr('到「我的资料」开启') }}</RouterLink>
    </div>
    <div v-if="me.owner || locked" class="card lock">
      <h3><Icon v-if="locked" n="lock" />{{ locked ? tr('已锁团') : tr('锁团') }}</h3>
      <p class="small mute">{{ !locked ? tr('旅途结束、账都记完了，可以锁团：账目、行程、地图、成员和团的设定都只能看，你也一样。聊天照常，还款在「结算」登记，由收款的人确认。之后随时可以解锁。') : me.owner ? tr('账目、行程、地图、成员和团的设定都只能看，你也一样。聊天照常，还款在「结算」登记，由收款的人确认。要修改的话，先解锁。') : tr('账目、行程、地图、成员和团的设定都只能看。聊天照常，还款在「结算」登记，由收款的人确认。想退出这个团，要先请团主解锁。') }}</p>
      <Btn v-if="me.owner" :action="() => setLock(!locked)">{{ locked ? tr('解锁') : tr('锁团') }}</Btn>
    </div>
    <div class="card">
      <h3>{{ tr('检举与禁言') }}</h3>
      <label v-if="group.may.owner" class="f">{{ tr('多少比例的团员检举才成立') }}<select name="ratio" :value="ratio" @change="setRatio"><option v-for="r in steps" :key="r" :value="r">{{ r }}%</option></select></label>
      <p v-else>{{ tr('检举成立的比例：{n}%（由团主设定）', { n: ratio }) }}</p>
      <p class="small mute" style="margin-top:8px">{{ voters >= MIN_REPORTS ? tr('以目前的人数，{need} 人检举同一个人，对方就会在群聊禁言，直到团主或管理组员解除；被检举的讯息也会同时遮住。', { need: needed(ratio, voters) }) : tr('人数太少，至少要有 3 位正式团员才能检举') }}</p>
    </div>
    <div class="card">
      <h3>{{ tr('地图') }}</h3>
      <label v-if="group.may.owner" class="f">{{ tr('团预设的地图') }}<select name="map" :value="team" @change="setMap"><option v-for="(_, k) in MAPS" :key="k" :value="k">{{ mapName(k) }}</option></select></label>
      <p v-else>{{ tr('团预设的地图：{map}（由团主设定）', { map: mapName(team) }) }}</p>
      <p class="small mute" style="margin-top:8px">{{ tr('每个人都可以在「地图」页改成自己想用的，只影响自己。') }}</p>
    </div>
    <button v-if="group.may.expenses" type="button" class="btn" @click="edit">{{ me.owner ? tr('修改团名、日期与汇率') : tr('修改汇率') }}</button>
    <p class="small mute">{{ tripKeep() }}</p>
    <button v-if="group.may.edit && !me.owner" type="button" class="btn bad" @click="leave">{{ tr('退出这个团') }}</button>
  </BaseModal>
</template>
