<script setup lang="ts">
// 开小群，或替小群加人（id 是小群编号）。能选的人由后端给：同团的人、私讯过自己的人
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import ActForm from '../components/ActForm.vue';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Person } from '../../shared/types.ts';
const p = defineProps<{ id?: number }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), router = useRouter();
const got = ref<Person[] | null>(null), error = ref(''), sel = ref(new Set<number>()), name = ref(''), find = ref('');
async function load() { error.value = ''; try { got.value = await api<Person[]>('GET', '/me/people'); } catch (e) { error.value = (e as Error).message; } }
onMounted(load);
const pool = computed(() => { const inside = new Set(p.id ? session.circle(p.id)?.people.map(x => x.id) : []); return (got.value || []).filter(u => !inside.has(u.id)).map(u => ({ ...u, own: u.name, name: session.nick(u.id, u.name) })); });
const shown = computed(() => { const q = find.value.trim().toLowerCase(); return pool.value.filter(u => !q || u.name.toLowerCase().includes(q) || u.own.toLowerCase().includes(q)); });
const toggle = (id: number) => { const s = new Set(sel.value); if (!s.delete(id)) s.add(id); sel.value = s; }, one = computed(() => !p.id && sel.value.size === 1 && pool.value.find(u => sel.value.has(u.id)));
async function save() {
  const users = [...sel.value]; if (one.value) { emit('close'); return router.push(`/dm/${one.value.id}`); } // 只选一个人就是私讯
  if (p.id) { await api('POST', `/circles/${p.id}/members`, { users }); await session.load(); emit('close'); return ui.toast(tr('已加入小群')); }
  const { id } = await api<{ id: number }>('POST', '/circles', { users, name: name.value }); await session.load(); emit('close'); router.push(`/s/${id}`);
}
</script>

<template>
  <BaseModal help="talk" keep="ask" :title="p.id ? tr('加人到小群') : tr('开小群')" @close="emit('close')">
    <div v-if="error" class="empty stack"><p>{{ error }}</p><div><button type="button" class="btn" @click="load">{{ tr('再试一次') }}</button></div></div>
    <p v-else-if="!got" class="empty">{{ tr('读取中…') }}</p>
    <p v-else-if="!pool.length" class="empty">{{ tr('没有可以加的人。同一个团的团员、私讯过你的人才会列在这里；你在某个团被禁言时，那个团的人不会列出来。') }}</p>
    <ActForm v-else :action="save">
      <p class="mute">{{ p.id ? tr('新加的人只看得到加入之后的讯息。') : tr('只有群里的人看得到，团主也看不到。离开团之后，小群还是可以继续聊。') }}</p>
      <label v-if="!p.id" class="f">{{ tr('群名（可以不填）') }}<input v-model="name" maxlength="40" :placeholder="tr('不填就显示大家的名字')"></label>
      <section class="stack"><h3>{{ tr('选人') }}</h3>
        <input v-if="pool.length > 8" v-model="find" type="search" :placeholder="tr('搜寻名字')" :aria-label="tr('搜寻名字')">
        <div class="people" role="group" :aria-label="tr('选人')"><button v-for="u in shown" :key="u.id" type="button" :aria-pressed="sel.has(u.id)" @click="toggle(u.id)"><Avatar :id="u.id" :name="u.name" :own="u.avatar" /><span>{{ u.name }}</span><Icon n="check" /></button></div></section>
      <button class="btn main" :disabled="!sel.size">{{ p.id ? tr('加进小群') : one ? tr('私讯 {name}', { name: one.name }) : sel.size ? tr('开小群（{n} 人）', { n: sel.size + 1 }) : tr('开小群') }}</button>
    </ActForm>
  </BaseModal>
</template>
