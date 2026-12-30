<script setup lang="ts">
// 聊天里的一个投票：按选项就投，截止前可以改或收回；下面看得到谁投了什么
import { computed, ref } from 'vue';
import { isOver, picksOf, toggle, voters } from '../../shared/poll.ts';
import PollDialog from '../dialogs/PollDialog.vue';
import { api } from '../lib/api.ts';
import { clock, dayText, ymd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { left, now } from '../lib/now.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
import type { Message, Poll } from '../../shared/types.ts';
const p = defineProps<{ m: Message & { poll: Poll }; get: () => Message | undefined }>(), emit = defineEmits<{ poll: [id: number, poll: Poll] }>(), session = useSession(), ui = useUi(), my = session.me!.user.id;
const poll = computed(() => p.m.poll), over = computed(() => isOver(poll.value, now.value)), count = computed(() => voters(poll.value)), most = computed(() => Math.max(...poll.value.options.map(o => o.by.length)));
// want 是刚按下、还没送到的选择：勾先显示出来；连续按时等前一次送完，再送最后的结果
// 等回应时如果已经收到即时通知，就以通知为准：别人可能刚好也投了，回应反而比较旧
const want = ref<number[] | null>(null), mine = computed(() => want.value || picksOf(poll.value, my)); let busy = false;
async function press(i: number) {
  want.value = toggle(mine.value, i, poll.value.multi); if (busy) return; busy = true;
  await ui.run(async () => { while (want.value) { const picks = want.value, was = poll.value, v = await api<Poll>('PUT', `/rooms/${encodeURIComponent(p.m.room)}/polls/${p.m.id}/vote`, { picks }); if (poll.value === was) emit('poll', p.m.id, v); if (want.value === picks) want.value = null; } });
  want.value = null; busy = false;
}
const day = (t: number) => `${dayText(ymd(new Date(t)))} ${clock(t)}`;
const until = computed(() => poll.value.closed_at ? tr('投票已提早结束') : over.value ? tr('投票已截止 · {time}', { time: day(poll.value.ends_at) }) : tr('{time} 截止', { time: day(poll.value.ends_at) }));
const rest = computed(() => !over.value && poll.value.ends_at - now.value < 864e5 ? left(poll.value.ends_at) : ''); // 剩不到一天才写还剩多久
</script>

<template>
  <div class="bub poll" :class="{ over }">
    <div class="ask"><Icon n="poll" /><b>{{ m.body }}</b></div>
    <div class="small mute">{{ until }}<template v-if="rest"> · <span class="nowrap">{{ rest }}</span></template></div>
    <div v-if="!over" class="small mute">{{ poll.multi ? tr('可以选多个，截止前可以改') : tr('选一个，截止前可以改') }}</div>
    <button v-for="(o, i) in poll.options" :key="i" type="button" class="opt" :class="{ on: mine.includes(i), won: over && o.by.length && o.by.length === most, many: poll.multi }" :aria-pressed="mine.includes(i)" :disabled="over" @click="press(i)"><span class="tick"><Icon v-if="mine.includes(i)" n="check" /></span><span class="grow">{{ o.text }}</span><span class="num small">{{ tr('{n} 票', { n: o.by.length }) }}</span><span class="bar"><i :style="{ width: `${count ? o.by.length / count * 100 : 0}%` }"></i></span></button>
    <button type="button" class="votes small" @click="ui.open(PollDialog, { get })">{{ count ? tr('{n} 人投了 · 看谁投了什么', { n: count }) : tr('还没有人投 · 看还有谁没投') }}</button>
  </div>
</template>
