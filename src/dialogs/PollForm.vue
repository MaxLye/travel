<script setup lang="ts">
// Start a poll: a question, 2 to 10 options, and the date and time it closes
import { computed, reactive, ref, watch } from 'vue';
import { MAX_ASK, MAX_DAYS, MAX_OPT, MAX_OPTS } from '../../shared/poll.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { newKey, p2, ymd } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import type { Message } from '../../shared/types.ts';
const p = defineProps<{ room: string; done: (m: Message) => void }>(), emit = defineEmits<{ close: [] }>(), key = newKey(), HOUR = 36e5;
const f = reactive({ ask: '', multi: false, date: '', time: '' }), opts = ref(['', '']);
watch(opts, l => { if (l.at(-1)!.trim() && l.length < MAX_OPTS) l.push(''); }, { deep: true }); // When the last box is filled in, add another
// Closing time: tomorrow at this time (on the hour) at first, with buttons below for quick choices
const set = (ms: number) => { const d = new Date(Date.now() + ms); if (ms > HOUR) d.setMinutes(0); f.date = ymd(d); f.time = `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
set(24 * HOUR); const QUICK: [string, number][] = [['In 1 hour', 1], ['Tomorrow', 24], ['In 3 days', 72], ['In 1 week', 168]];
const ends = computed(() => new Date(`${f.date}T${f.time}`).getTime()), last = ymd(new Date(Date.now() + (MAX_DAYS - 1) * 864e5));
async function save() {
  const options = opts.value.map(s => s.trim()).filter(Boolean); if (options.length < 2) throw new Error(tr('Add at least {n} options.', { n: 2 })); if (!(ends.value > Date.now())) throw new Error(tr('The end time must be in the future.'));
  const m = await api<Message>('POST', `/rooms/${encodeURIComponent(p.room)}/polls`, { ask: f.ask, options, multi: f.multi, ends_at: ends.value, client_key: key }); emit('close'); p.done(m);
}
</script>

<template>
  <BaseModal help="chat" keep="ask" :title="tr('Start a poll')" @close="emit('close')">
    <ActForm :action="save" :submit="tr('Send poll')">
      <label class="f">{{ tr('What do you want to ask?') }}<input v-model="f.ask" name="ask" required :maxlength="MAX_ASK" autocomplete="off" :placeholder="tr('e.g. Where to tomorrow?')"></label>
      <div class="pollopts" role="group" aria-labelledby="pollopts"><span id="pollopts">{{ tr('Options') }}</span><input v-for="(_, i) in opts" :key="i" v-model="opts[i]" class="polled" :maxlength="MAX_OPT" autocomplete="off" :required="i < 2" :aria-label="tr('Option {n}', { n: i + 1 })" :placeholder="i < 2 ? tr('Option {n}', { n: i + 1 }) : tr('Add another (optional)')"></div>
      <label class="check"><input v-model="f.multi" type="checkbox">{{ tr('People can pick more than one') }}</label>
      <div class="stack xs"><div class="two"><label class="f">{{ tr('Ends on') }}<input v-model="f.date" name="date" type="date" required :min="ymd(new Date())" :max="last"></label><label class="f">{{ tr('Ends at') }}<input v-model="f.time" name="time" type="time" required></label></div>
        <div class="row wrap" style="gap:6px"><button v-for="[t, h] in QUICK" :key="h" type="button" class="btn sm" @click="set(h * HOUR)">{{ tr(t) }}</button></div></div>
      <p class="small mute">{{ tr('Everyone can see who voted for what. Votes can be changed until the poll ends, and you can end it early.') }}</p>
    </ActForm>
  </BaseModal>
</template>
