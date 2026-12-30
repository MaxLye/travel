<script setup lang="ts">
// 开投票：问题、2 到 10 个选项、截止的日期和时间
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
watch(opts, l => { if (l.at(-1)!.trim() && l.length < MAX_OPTS) l.push(''); }, { deep: true }); // 最后一格填了，就再多一格
// 截止时间：预设明天这个时候（取整点），也可以按下面的按钮快速选
const set = (ms: number) => { const d = new Date(Date.now() + ms); if (ms > HOUR) d.setMinutes(0); f.date = ymd(d); f.time = `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
set(24 * HOUR); const QUICK: [string, number][] = [['1 小时后', 1], ['明天', 24], ['3 天后', 72], ['1 周后', 168]];
const ends = computed(() => new Date(`${f.date}T${f.time}`).getTime()), last = ymd(new Date(Date.now() + (MAX_DAYS - 1) * 864e5));
async function save() {
  const options = opts.value.map(s => s.trim()).filter(Boolean); if (options.length < 2) throw new Error(tr('至少要有 {n} 个选项', { n: 2 })); if (!(ends.value > Date.now())) throw new Error(tr('截止时间要在现在之后'));
  const m = await api<Message>('POST', `/rooms/${encodeURIComponent(p.room)}/polls`, { ask: f.ask, options, multi: f.multi, ends_at: ends.value, client_key: key }); emit('close'); p.done(m);
}
</script>

<template>
  <BaseModal help="chat" keep="ask" :title="tr('开投票')" @close="emit('close')">
    <ActForm :action="save" :submit="tr('发出投票')">
      <label class="f">{{ tr('要问大家什么') }}<input v-model="f.ask" name="ask" required :maxlength="MAX_ASK" autocomplete="off" :placeholder="tr('例如：明天去哪里？')"></label>
      <div class="pollopts" role="group" aria-labelledby="pollopts"><span id="pollopts">{{ tr('选项') }}</span><input v-for="(_, i) in opts" :key="i" v-model="opts[i]" class="polled" :maxlength="MAX_OPT" autocomplete="off" :required="i < 2" :aria-label="tr('选项 {n}', { n: i + 1 })" :placeholder="i < 2 ? tr('选项 {n}', { n: i + 1 }) : tr('再加一个（可以不填）')"></div>
      <label class="check"><input v-model="f.multi" type="checkbox">{{ tr('每个人可以选多个') }}</label>
      <div class="stack xs"><div class="two"><label class="f">{{ tr('截止日期') }}<input v-model="f.date" name="date" type="date" required :min="ymd(new Date())" :max="last"></label><label class="f">{{ tr('截止时间') }}<input v-model="f.time" name="time" type="time" required></label></div>
        <div class="row wrap" style="gap:6px"><button v-for="[t, h] in QUICK" :key="h" type="button" class="btn sm" @click="set(h * HOUR)">{{ tr(t) }}</button></div></div>
      <p class="small mute">{{ tr('大家都看得到谁投了什么。截止前可以改，你也可以提早结束。') }}</p>
    </ActForm>
  </BaseModal>
</template>
