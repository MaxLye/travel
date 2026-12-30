<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
import { encode, people, typing } from '../../shared/mention.ts';
import { secs } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { DESKTOP, PASTE_KEY, useDrop } from '../lib/drop.ts';
import { toWebp } from '../lib/photo.ts';
import { useViewer } from '../lib/viewer.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import Avatar from './Avatar.vue';
import Icon from './Icon.vue';
import Quote from './Quote.vue';
import PollForm from '../dialogs/PollForm.vue';
import type { Callable } from '../../shared/mention.ts';
import type { Message, Reply } from '../../shared/types.ts';
import type { Draft } from '../lib/item.ts';
type Pend = Awaited<ReturnType<typeof toWebp>> & { url: string };
type Target = Callable & { keys?: string[] }; // keys：「所有人」也能用英文找
type Recorder = MediaRecorder & { parts: Blob[]; t0: number };
const reply = defineModel<Reply | null>('reply', { required: true }), p = defineProps<{ room: string }>(), emit = defineEmits<{ sent: [m: Message] }>(), ui = useUi(), sync = useSync(), text = ref(''), ta = useTemplateRef('ta'), sending = ref(false), sec = ref(-1);
// 图片先放在输入栏上方，按发送才传出去
const MAX = 10, pics = ref<Pend[]>([]), bar = useTemplateRef('bar'), { busy, over, pick } = useDrop(bar, add, () => sec.value < 0);
async function add(files: File[]) {
  for (const f of files) {
    if (pics.value.length >= MAX) { ui.toast(tr('一次最多传 {n} 张图片', { n: MAX })); break; }
    const x = await toWebp(f); if (!alive) return; pics.value.push({ ...x, url: URL.createObjectURL(x.blob) });
  }
  ta.value?.focus();
}
function remove(x: Pend) { URL.revokeObjectURL(x.url); pics.value = pics.value.filter(y => y !== x); }
const view = useViewer(() => pics.value.map(x => ({ key: x.url, url: x.url, w: x.w, h: x.h, title: tr('待传送的图片'), remove: sending.value ? undefined : { text: tr('移除这张图片'), run: () => remove(x) } })));
let rec: Recorder | null = null, stream: MediaStream | null = null, tick: ReturnType<typeof setInterval> | undefined, asking = false, alive = true;
function grow() { const t = ta.value; if (!t) return; t.style.height = ''; if (t.value) t.style.height = Math.min(t.scrollHeight + 2, 130) + 'px'; }
// @人：打 @ 就跳出名单。代管成员没有账号，收不到通知，所以不列；私讯只有两个人，不需要
const group = useGroup(), session = useSession(), me = session.me!.user.id, kind = p.room[0], room = kind !== 'd', hint = ref<{ at: number; list: Target[]; cur: number } | null>(null), pop = useTemplateRef('pop'); let done = '';
const all = computed<Target>(() => ({ id: 'all', name: tr('所有人'), label: tr('所有人'), keys: ['all', 'everyone'] }));
const who = computed<Target[]>(() => { const l = kind === 'g' ? people(group.members.filter(m => m.status === 'active' && !m.is_ward && m.id !== me)) : kind === 's' ? people((session.circle(Number(p.room.slice(2)))?.people || []).filter(u => u.id !== me).map(u => { const name = session.nick(u.id, u.name); return { id: u.id, name, own: name === u.name ? undefined : u.name }; })) : []; return l.length ? [all.value, ...l] : l; });
function look() {
  const t = ta.value!, v = t.value, x = who.value.length && t.selectionStart === t.selectionEnd ? typing(v.slice(0, t.selectionStart)) : null;
  if (!x || (done && v.startsWith(done, x.at))) { hint.value = null; return; }
  const at = (m: Target) => { const l = ([m.label, m.own, ...(m.keys || [])].filter(Boolean) as string[]).map(s => s.toLowerCase()); return l.some(s => s.startsWith(x.q)) ? 0 : l.some(s => s.includes(x.q)) ? 1 : 2; };
  const list = who.value.map(m => ({ m, n: at(m) })).filter(y => y.n < 2).sort((a, b) => a.n - b.n).map(y => y.m);
  hint.value = list.length ? { at: x.at, list, cur: list[0].id === 'all' && list[1] ? 1 : 0 } : null; // 预设停在第一个人，不会不小心 @ 到所有人
}
function choose(x: Target) {
  const t = ta.value!, { at } = hint.value!, rest = t.value.slice(t.selectionStart).replace(/^ /, ''); done = `@${x.label} `; const head = t.value.slice(0, at) + done;
  hint.value = null; text.value = head + rest; nextTick(() => { t.focus(); t.setSelectionRange(head.length, head.length); grow(); });
}
function move(n: number) { const h = hint.value!; h.cur = (h.cur + n + h.list.length) % h.list.length; nextTick(() => pop.value?.children[h.cur]?.scrollIntoView({ block: 'nearest' })); }
// 送得出去就直接显示；没网络时排队，ChatRoom 会显示成「待同步」
async function out(v: Draft, blob: Blob | null, q: Reply | null) { const r = await sync.send(p.room, q ? { ...v, reply: { ...q } } : v, blob); if (!r.queued) emit('sent', r.result as Message); }
// 正在回复的那一则：按发送就收起来，跟着第一则出去；没送成再放回来
const take = () => { const q = reply.value; reply.value = null; return q; }, giveBack = (q: Reply | null) => { if (q && !reply.value) reply.value = q; };
watch(reply, q => { if (q) ta.value?.focus(); });
async function send() {
  const v = text.value.trim(), list = pics.value; if (sending.value || busy.value || (!v && !list.length)) return;
  let q = take(); sending.value = true; text.value = ''; hint.value = null; done = ''; nextTick(grow);
  const ok = await ui.run(async () => {
    for (const x of [...list]) { await out({ kind: 'image', w: x.w, h: x.h }, x.blob, q); q = null; remove(x); }
    if (v) { await out({ kind: 'msg', body: encode(v, who.value), show: v }, null, q); q = null; }
  });
  giveBack(q); if (!ok && !text.value) text.value = v; // 没传成功的图片和文字都还留着
  sending.value = false; ta.value?.focus(); nextTick(grow);
}
// 电脑按 Enter 送出、Shift+Enter 换行；选字中不送出
function key(e: KeyboardEvent) {
  if (hint.value && !e.isComposing && e.keyCode !== 229) {
    const h = hint.value, act = ({ ArrowDown: () => move(1), ArrowUp: () => move(-1), Enter: () => choose(h.list[h.cur]), Tab: () => choose(h.list[h.cur]), Escape: () => { hint.value = null; } } as Record<string, (() => void) | undefined>)[e.key];
    if (act && !e.shiftKey) { e.preventDefault(); return act(); }
  }
  if (e.key === 'Escape' && reply.value) { reply.value = null; return; } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); }
}
async function record() {
  if (rec || asking) return; // asking：麦克风还没开好，又按了一次
  if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error(tr('录音需要使用 https 网址与较新的浏览器'));
  asking = true;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { throw new Error(tr('没有麦克风权限，请在浏览器设定中允许')); } finally { asking = false; }
  if (!alive) return stream.getTracks().forEach(t => t.stop());
  const mimeType = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)), parts: Blob[] = [], t0 = Date.now();
  rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 }) as Recorder; rec.parts = parts; rec.t0 = t0;
  rec.ondataavailable = e => parts.push(e.data);
  tick = setInterval(() => { sec.value = (Date.now() - t0) / 1000; if (sec.value >= 300) stop(true); }, 250);
  rec.start(); sec.value = 0;
}
function stop(ok: boolean) {
  const r = rec, s = stream; if (!r) return;
  rec = null; clearInterval(tick); sec.value = -1;
  const n = Math.max(1, Math.round((Date.now() - r.t0) / 1000));
  r.onstop = () => { s!.getTracks().forEach(t => t.stop()); if (!ok) return; const q = take(); ui.run(out, { kind: 'voice', sec: n }, new Blob(r.parts, { type: r.mimeType }), q).then(sent => { if (!sent) giveBack(q); }); };
  r.stop();
}
onBeforeUnmount(() => { alive = false; stop(false); pics.value.forEach(x => URL.revokeObjectURL(x.url)); });
</script>

<template>
  <div v-if="reply" class="quote replying"><Quote :q="reply" replying /><button type="button" class="icon" :aria-label="tr('取消回复')" @click="reply = null"><Icon n="x" /></button></div>
  <div v-if="pics.length || busy" class="thumbs pend">
    <div v-for="x in pics" :key="x.url" class="thumb"><button type="button" class="see" :aria-label="tr('看大图')" @click="view(x.url)"><img :src="x.url" :alt="tr('待传送的图片')"></button><button type="button" class="del" :aria-label="tr('移除这张图片')" :disabled="sending" @click="remove(x)"><Icon n="x" /></button></div>
    <div v-if="busy" class="thumb wait small mute">{{ tr('处理中…') }}</div>
  </div>
  <div ref="bar" class="composer" :class="{ over }">
    <template v-if="sec >= 0">
      <button type="button" class="btn" @click="stop(false)">{{ tr('取消') }}</button><span class="rec num grow">● {{ secs(sec) }}</span><button type="button" class="btn main" @click="stop(true)"><Icon n="send" />{{ tr('发送') }}</button>
    </template>
    <template v-else>
      <button class="icon" type="button" :aria-label="tr('录语音讯息')" @click="ui.run(record)"><Icon n="mic" /></button>
      <label class="icon" :title="DESKTOP ? tr('也可以把图片拖进来，或按 {key} 贴上', { key: PASTE_KEY }) : undefined"><Icon n="image" /><input type="file" accept="image/*" multiple class="pick" :aria-label="tr('传图片')" :disabled="busy || sending" @change="pick"></label>
      <ul v-if="hint" id="at-list" ref="pop" class="picker" role="listbox" :aria-label="tr('选择要提到的人')"><li v-for="(x, i) in hint.list" :id="`at-${i}`" :key="x.id" role="option" :aria-selected="i === hint.cur" @mousedown.prevent @click="choose(x)"><span v-if="x.id === 'all'" class="all"><Icon n="people" /></span><Avatar v-else :id="x.id" :name="x.name" /><span class="grow">{{ x.label }}<span v-if="x.own" class="small mute" style="margin-left:8px">{{ x.own }}</span></span></li></ul>
      <textarea ref="ta" v-model="text" rows="1" maxlength="4000" :role="room ? 'combobox' : undefined" :aria-autocomplete="room ? 'list' : undefined" :aria-expanded="room ? !!hint : undefined" :aria-controls="hint ? 'at-list' : undefined" :aria-activedescendant="hint ? `at-${hint.cur}` : undefined" :placeholder="over ? tr('放开加入图片') : tr('输入讯息')" :aria-label="tr('输入讯息')" @input="grow(); look()" @click="look" @keyup.left="look" @keyup.right="look" @blur="hint = null" @keydown="key" />
      <button v-if="room && !text" class="icon ask-all" type="button" :aria-label="tr('开投票')" :title="tr('开投票')" @click="ui.open(PollForm, { room: p.room, done: m => emit('sent', m) })"><Icon n="poll" /></button>
      <button class="icon" type="button" :aria-label="tr('发送')" style="color:var(--pri)" :disabled="sending || busy" @click="send"><Icon n="send" /></button>
    </template>
  </div>
</template>
