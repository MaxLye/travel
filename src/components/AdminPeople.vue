<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import Avatar from './Avatar.vue';
import Btn from './Btn.vue';
import PasswordDialog from '../dialogs/PasswordDialog.vue';
import TempPassDialog from '../dialogs/TempPassDialog.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { AdminPeople, AdminPerson, TempPass } from '../../shared/types.ts';
// 有人忘记密码时，从这里帮忙重设
const ui = useUi(), q = ref(''), list = ref<AdminPerson[]>([]), total = ref(0), more = ref(false), state = ref(tr('读取中…'));
let asked = 0, wait: ReturnType<typeof setTimeout> | undefined;
async function load(next = false) {
  const me = ++asked, last = next ? list.value.at(-1)?.id : 0;
  try { const r = await api<AdminPeople>('GET', `/admin/people?q=${encodeURIComponent(q.value)}${last ? '&before=' + last : ''}`); if (me !== asked) return; list.value = next ? [...list.value, ...r.people] : r.people; more.value = r.more; total.value = r.total; state.value = r.people.length || next ? '' : tr('找不到这个人'); } catch (e) { if (me === asked) { list.value = []; more.value = false; state.value = (e as Error).message; } }
}
const reset = (p: AdminPerson) => ui.open(PasswordDialog, { title: tr('重设 {name} 的密码？', { name: p.name }), text: tr('先确认真的是本人来找你。重设后，对方原本的密码马上不能用，所有装置都会登出。'), yes: tr('重设密码'), bad: true,
  action: async (password: string) => { const temp = await api<TempPass>('POST', `/admin/people/${p.id}/password`, { password }); ui.open(TempPassDialog, { name: p.name, temp }); } });
onMounted(load); watch(q, () => { clearTimeout(wait); wait = setTimeout(load, 250); });
</script>

<template>
  <div class="stack">
    <p class="mute">{{ tr('有人忘记密码时，可以给对方一组临时密码。') }}<template v-if="total"> {{ tr('一共 {n} 人。', { n: total }) }}</template></p>
    <input v-model="q" type="search" maxlength="100" autocomplete="off" :aria-label="tr('找名字或账号')" :placeholder="tr('找名字或账号')">
    <p v-if="state" class="card mute">{{ state }}</p>
    <div v-else class="list"><div v-for="p in list" :key="p.id"><Avatar :id="p.id" :name="p.name" /><div class="grow"><div class="row wrap" style="gap:4px 6px"><h3>{{ p.name }}</h3><span v-if="p.admin" class="tag gold">{{ tr('站长') }}</span></div><div class="small mute clip">{{ p.login }}</div></div><button v-if="!p.admin" type="button" class="btn sm" :aria-label="tr('重设 {name} 的密码', { name: p.name })" @click="reset(p)">{{ tr('重设密码') }}</button></div></div>
    <div v-if="more"><Btn :action="() => load(true)">{{ tr('看更多') }}</Btn></div>
  </div>
</template>
