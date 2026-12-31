<script setup lang="ts">
import { computed, reactive } from 'vue';
import { MIN_REPORTS, RATIOS, needed } from '../../shared/report.ts';
import { useRouter } from 'vue-router';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import Extra from '../components/Extra.vue';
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
const save = () => ui.run(async () => { await api('PUT', `/groups/${g.id}/notify`, { ...f }); await group.refresh(); ui.toast(tr('Saved')); });
// Report ratio: the trip owner can change it, others can see it
const ratio = computed(() => group.data?.group.report_ratio ?? g.report_ratio), voters = computed(() => group.members.filter(m => m.status === 'active' && !m.is_ward).length - 1), steps = computed(() => [...new Set([...RATIOS, ratio.value])].sort((a, b) => a - b));
const setRatio = (e: Event) => { const el = e.target as HTMLSelectElement; return ui.run(async () => { try { await api('PUT', `/groups/${g.id}/report-ratio`, { ratio: Number(el.value) }); await group.refresh(); ui.toast(tr('Saved')); } catch (x) { el.value = String(ratio.value); throw x; } }); };
// The trip's default maps: chosen by the owner; each person can choose their own on the map page
const { team } = useMaps(), setMap = (e: Event) => { const el = e.target as HTMLSelectElement; return ui.run(async () => { try { await api('PUT', `/groups/${g.id}/map`, { map: el.value }); await group.refresh(); ui.toast(tr('Saved')); } catch (x) { el.value = team.value; throw x; } }); };
// Lock the trip: the owner can lock and unlock. While it is locked, only my notifications and unlocking are left here
const locked = computed(() => group.locked), setLock = (on: boolean) => ui.run(async () => { await api('PUT', `/groups/${g.id}/lock`, { on }); await group.refresh(); ui.toast(on ? tr('Trip locked') : tr('Trip unlocked')); });
function edit() { emit('close'); ui.open(GroupDialog, { g, owner: me.owner }); }
function leave() {
  emit('close');
  ui.confirm(tr('Leave this trip?'), tr('Your expenses stay in the trip, but you will no longer see it. Make sure you’ve settled up first.'), tr('Leave'), async () => { await api('DELETE', `/groups/${g.id}/members/${session.me!.user.id}`); await session.load(); router.replace('/'); });
}
</script>

<template>
  <BaseModal help="group" :title="g.name" @close="emit('close')">
    <div class="card">
      <h3>{{ tr('Notifications for this trip') }}</h3>
      <label class="f">{{ tr('Group chat') }}<select v-model="f.chat" name="chat" @change="save"><option value="all">{{ tr('All messages') }}</option><option value="mention">{{ tr('Only when I’m mentioned or @everyone') }}</option><option value="off">{{ tr('Off#all') }}</option></select></label>
      <label class="check"><input v-model="f.expense" type="checkbox" @change="save">{{ tr('Changes to expenses that involve me') }}</label>
      <p class="small mute">{{ tr('Only affects you. When off, you get no notifications but still see unread counts.') }}</p>
      <p class="small mute">{{ tr('Notifications must be turned on once on each device.') }}</p><RouterLink to="/me" class="small">{{ tr('Turn on in “My profile”') }}</RouterLink>
    </div>
    <div v-if="me.owner || locked" class="card lock">
      <h3><Icon v-if="locked" n="lock" />{{ locked ? tr('Trip locked') : tr('Lock trip') }}</h3>
      <p class="small mute">{{ !locked ? tr('Trip over and everything added? Lock it, and expenses, the plan, the map, members and trip settings become view-only, for you too. Chat still works, and payments are recorded in “Settle up” and confirmed by whoever gets the money. You can unlock it any time.') : me.owner ? tr('Expenses, the plan, the map, members and trip settings are view-only, for you too. Chat still works, and payments are recorded in “Settle up” and confirmed by whoever gets the money. Unlock it to make changes.') : tr('Expenses, the plan, the map, members and trip settings are view-only. Chat still works, and payments are recorded in “Settle up” and confirmed by whoever gets the money. To leave this trip, ask the owner to unlock it first.') }}</p>
      <Btn v-if="me.owner" :action="() => setLock(!locked)">{{ locked ? tr('Unlock') : tr('Lock trip') }}</Btn>
    </div>
    <div class="card">
      <h3>{{ tr('Reports and muting') }}</h3>
      <label v-if="group.may.owner" class="f">{{ tr('Share of members needed for a report to succeed') }}<select name="ratio" :value="ratio" @change="setRatio"><option v-for="r in steps" :key="r" :value="r">{{ r }}%</option></select></label>
      <p v-else>{{ tr('Reports succeed at {n}% of members (set by the owner)', { n: ratio }) }}</p>
      <p class="small mute" style="margin-top:8px">{{ voters >= MIN_REPORTS ? tr('At the current size, {need} people reporting the same person mutes them in the group chat until the owner or a member manager lifts it. The reported messages are hidden too.', { need: needed(ratio, voters) }) : tr('Too few people. Reporting needs at least 3 members with accounts.') }}</p>
    </div>
    <div class="card">
      <h3>{{ tr('Map') }}</h3>
      <label v-if="group.may.owner" class="f">{{ tr('Default map for this trip') }}<select name="map" :value="team" @change="setMap"><option v-for="(_, k) in MAPS" :key="k" :value="k">{{ mapName(k) }}</option></select></label>
      <p v-else>{{ tr('Default map for this trip: {map} (set by the owner)', { map: mapName(team) }) }}</p>
      <p class="small mute" style="margin-top:8px">{{ tr('Anyone can switch to their own choice on the Map page. It only affects them.') }}</p>
    </div>
    <button v-if="group.may.expenses" type="button" class="btn" @click="edit">{{ me.owner ? tr('Edit name, dates and rates') : tr('Edit rates') }}</button>
    <p class="small mute">{{ tripKeep() }}</p>
    <Extra at="settings" />
    <button v-if="group.may.edit && !me.owner" type="button" class="btn bad" @click="leave">{{ tr('Leave this trip') }}</button>
  </BaseModal>
</template>
