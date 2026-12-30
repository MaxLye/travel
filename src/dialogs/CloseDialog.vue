<script setup lang="ts">
// 删除自己的账号：先看清楚会发生什么 → 输入密码（和验证码）→ 打一次账号名称，三步都过才删除
import { computed, nextTick, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import PasswordField from '../components/PasswordField.vue';
import { api, isCached } from '../lib/api.ts';
import { money } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import type { ApiError } from '../lib/api.ts';
import type { GroupData } from '../../shared/types.ts';
interface Trip { id: number; name: string; base: string; net: number; people: { id: number; name: string }[]; owner: boolean; stuck: boolean }
const emit = defineEmits<{ close: [] }>(), session = useSession(), sync = useSync(), ui = useUi(), my = session.me!.user.id, login = session.me!.user.login;
const step = ref(1), trips = ref<Trip[] | null>(null), twofa = ref(false), sure = ref(false), f = reactive({ password: '', code: '', login: '' }), owners = reactive<Record<number, number | ''>>({}), error = ref(''), el = useTemplateRef<HTMLElement>('el');
let pass = '';
async function load() {
  error.value = '';
  try {
    const [sec, ...list] = await Promise.all([api<{ twofa: boolean }>('GET', '/me/security'), ...session.me!.groups.map(g => api<GroupData>('GET', `/groups/${g.id}`))]);
    if (list.some(isCached)) throw new Error(tr('连不上网络，请稍后再试')); // 要看最新的账才能决定
    twofa.value = sec.twofa;
    trips.value = list.map(d => {
      const on = d.members.filter(m => m.status === 'active' && m.id !== my), people = on.filter(m => !m.is_ward).map(m => ({ id: m.id, name: session.nick(m.id, m.name) }));
      return { id: d.group.id, name: d.group.name, base: d.group.base, net: d.households.find(h => h.user_id === my)?.net || 0, people, owner: d.me.owner, stuck: people.length > 0 && on.some(m => m.guardian_id === my) };
    });
    for (const t of trips.value) if (t.owner && t.people.length) owners[t.id] ??= '';
  } catch (e) { error.value = (e as Error).message; }
}
onMounted(load);
const ok = computed(() => trips.value && sure.value && !trips.value.some(t => t.stuck || (t.owner && t.people.length && !owners[t.id])));
watch(step, async () => { await nextTick(); el.value?.querySelector<HTMLInputElement>('input:not([hidden])')?.focus(); });
async function check() { pass = (await api<{ step: string }>('POST', '/me/delete/check', { password: f.password, code: f.code || undefined, owners })).step; f.password = f.code = ''; step.value = 3; }
async function remove() {
  try { await api('POST', '/me/delete', { step: pass, login: f.login, owners }); } catch (e) { if ((e as ApiError).status === 400 && f.login.trim().toLowerCase() === login.toLowerCase()) step.value = 1, load(); throw e; } // 资料在途中变了，从头来过
  emit('close'); await session.closed(); ui.toast(tr('账号已删除'));
}
</script>

<template>
  <BaseModal help="me" keep="ask" :title="tr('删除账号')" @close="emit('close')">
    <div ref="el" class="stack">
      <p class="small mute">{{ tr('第 {n} 步，共 3 步', { n: step }) }}</p>
      <p v-if="error">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('再试一次') }}</button></p>
      <p v-else-if="!trips" class="mute">{{ tr('读取中…') }}</p>
      <ActForm v-else-if="step === 1" key="1" :action="async () => { step = 2; }">
        <p><b>{{ tr('删除后没有办法恢复。') }}</b></p>
        <ul class="plain"><li>{{ tr('你的密码、passkey、两步验证、联络方式和备注名会马上删除，所有装置都会登出，之后不能再登录。') }}</li><li>{{ tr('你会离开所有的团。你的名字、以前的账目、讯息和写过的评价会留着，其他人的账才对得上。') }}</li><li>{{ tr('只有你一个人的团，图片和录音会一起删除。') }}</li></ul>
        <p v-if="sync.left.length" class="keepbar">{{ tr('还有 {n} 笔没有同步', { n: sync.left.length }) }}</p>
        <div v-if="trips.length" class="stack"><h3>{{ tr('你目前的团') }}</h3>
          <div v-for="t in trips" :key="t.id" class="card stack" style="gap:8px"><div class="row between wrap" style="gap:4px 12px"><b>{{ t.name }}</b><span class="small" :class="{ out: t.net < 0, in: t.net > 0, mute: !t.net }">{{ t.net ? `${tr(t.net > 0 ? '应收' : '未付')} ${money(Math.abs(t.net), t.base)}` : tr('结清') }}</span></div>
            <p v-if="!t.people.length" class="small mute">{{ tr('团里没有其他人了。') }}</p>
            <p v-else-if="t.stuck" class="small">{{ tr('你还是代管成员的监护人，请先更换监护人或移除代管成员。') }} <RouterLink :to="`/g/${t.id}/members`">{{ tr('去处理') }}</RouterLink></p>
            <label v-else-if="t.owner" class="f">{{ tr('你是团主，要交给谁？') }}<select v-model="owners[t.id]"><option value="" disabled>{{ tr('选择新团主') }}</option><option v-for="m in t.people" :key="m.id" :value="m.id">{{ m.name }}</option></select></label></div>
        </div>
        <label class="check"><input v-model="sure" type="checkbox">{{ tr('我明白删除后不能恢复') }}</label>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('取消') }}</button><button class="btn bad" :disabled="!ok">{{ tr('继续') }}</button></div>
      </ActForm>
      <ActForm v-else-if="step === 2" key="2" :action="check">
        <p>{{ tr('请确认是你本人。') }}</p><PasswordField v-model="f.password" />
        <label v-if="twofa" class="f">{{ tr('验证器 App 的 6 位数，或一组备用码') }}<input v-model="f.code" required maxlength="40" autocomplete="one-time-code" autocapitalize="off"></label>
        <div class="two"><button type="button" class="btn" @click="step = 1">{{ tr('上一步') }}</button><button class="btn bad">{{ tr('继续') }}</button></div>
      </ActForm>
      <ActForm v-else key="3" :action="remove">
        <p>{{ tr('最后一次确认：按下去之后，账号会立刻删除，没有办法恢复。') }}</p>
        <label class="f">{{ tr('请输入你的账号名称：{login}', { login }) }}<input v-model="f.login" name="confirm" required maxlength="100" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <div class="two"><button type="button" class="btn" @click="emit('close')">{{ tr('不删了') }}</button><button class="btn danger" :disabled="f.login.trim().toLowerCase() !== login.toLowerCase()">{{ tr('永久删除账号') }}</button></div>
      </ActForm>
    </div>
  </BaseModal>
</template>
