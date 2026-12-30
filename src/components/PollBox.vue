<script setup lang="ts">
// A poll in chat: tap an option to vote, and change it or take it back until the poll closes. Below it, who voted for what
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
// want is the choice just made and not sent yet: show the tick first; with quick taps, wait for the previous one and then send only the final result
// If a live update arrived while waiting for the response, trust the update: someone else may have voted too, which makes the response older
const want = ref<number[] | null>(null), mine = computed(() => want.value || picksOf(poll.value, my)); let busy = false;
async function press(i: number) {
  want.value = toggle(mine.value, i, poll.value.multi); if (busy) return; busy = true;
  await ui.run(async () => { while (want.value) { const picks = want.value, was = poll.value, v = await api<Poll>('PUT', `/rooms/${encodeURIComponent(p.m.room)}/polls/${p.m.id}/vote`, { picks }); if (poll.value === was) emit('poll', p.m.id, v); if (want.value === picks) want.value = null; } });
  want.value = null; busy = false;
}
const day = (t: number) => `${dayText(ymd(new Date(t)))} ${clock(t)}`;
const until = computed(() => poll.value.closed_at ? tr('Poll ended early') : over.value ? tr('Poll ended · {time}', { time: day(poll.value.ends_at) }) : tr('Ends {time}', { time: day(poll.value.ends_at) }));
const rest = computed(() => !over.value && poll.value.ends_at - now.value < 864e5 ? left(poll.value.ends_at) : ''); // Only say how long is left when it is less than a day
</script>

<template>
  <div class="bub poll" :class="{ over }">
    <div class="ask"><Icon n="poll" /><b>{{ m.body }}</b></div>
    <div class="small mute">{{ until }}<template v-if="rest"> · <span class="nowrap">{{ rest }}</span></template></div>
    <div v-if="!over" class="small mute">{{ poll.multi ? tr('Pick one or more. You can change it until it ends.') : tr('Pick one. You can change it until it ends.') }}</div>
    <button v-for="(o, i) in poll.options" :key="i" type="button" class="opt" :class="{ on: mine.includes(i), won: over && o.by.length && o.by.length === most, many: poll.multi }" :aria-pressed="mine.includes(i)" :disabled="over" @click="press(i)"><span class="tick"><Icon v-if="mine.includes(i)" n="check" /></span><span class="grow">{{ o.text }}</span><span class="num small">{{ tr('{n}', { n: o.by.length }) }}</span><span class="bar"><i :style="{ width: `${count ? o.by.length / count * 100 : 0}%` }"></i></span></button>
    <button type="button" class="votes small" @click="ui.open(PollDialog, { get })">{{ count ? tr('{n} voted · See who picked what', { n: count }) : tr('No votes yet · See who hasn’t voted') }}</button>
  </div>
</template>
