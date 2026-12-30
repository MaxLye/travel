<script setup lang="ts">
// 团员的星等与评论。画面上不显示是谁写的（后端也不会送过来）
import { computed, reactive, ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import Stars from '../components/Stars.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
interface Reviews { count: number; by: number[]; avg: number | null; can: boolean; mine: { stars: number; body: string } | null; items: { stars: number; body: string; day: string; mine: boolean }[] }
const p = defineProps<{ m: { id: number; name: string } }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi(), self = p.m.id === useSession().me!.user.id, base = `/groups/${group.id}/members/${p.m.id}`;
const d = ref<Reviews | null>(null), error = ref(''), f = reactive({ stars: 0, body: '' }), top = computed(() => Math.max(1, ...d.value!.by));
async function load() { error.value = ''; try { const r = await api<Reviews>('GET', base + '/reviews'); d.value = r; f.stars = r.mine?.stars || 0; f.body = r.mine?.body || ''; } catch (e) { error.value = (e as Error).message; } }
load();
const after = async (text: string) => { await load(); ui.toast(text); group.refresh().catch(() => {}); };
async function save() { if (!f.stars) throw new Error(tr('请选 1 到 5 颗星')); await api('PUT', base + '/review', { stars: f.stars, body: f.body }); await after(tr('评价已送出')); }
async function remove() { await api('DELETE', base + '/review'); await after(tr('评价已撤回')); }
</script>

<template>
  <BaseModal help="members" keep="ask" :title="self ? tr('我收到的评价') : tr('{name} 的评价', { name: m.name })" @close="emit('close')">
    <p v-if="error">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('再试一次') }}</button></p>
    <p v-else-if="!d" class="mute">{{ tr('读取中…') }}</p>
    <template v-else>
      <div v-if="d.count" class="card rates"><div class="avg"><b class="num">{{ d.avg!.toFixed(1) }}</b><Stars :n="d.avg!" /><span class="small mute">{{ tr('{n} 则评价', { n: d.count }) }}</span></div>
        <div class="bars"><div v-for="s in [5, 4, 3, 2, 1]" :key="s" class="small num"><span>{{ s }}</span><i><b :style="{ width: `${d.by[s - 1] / top * 100}%` }"></b></i><span>{{ d.by[s - 1] }}</span></div></div></div>
      <p v-else class="card empty">{{ tr('还没有人评价') }}</p>
      <ActForm v-if="d.can" class="card" :action="save">
        <h3>{{ d.mine ? tr('你的评价') : tr('打个分') }}</h3>
        <div class="pickstars" role="radiogroup" :aria-label="tr('星等')"><button v-for="i in 5" :key="i" type="button" role="radio" :aria-checked="f.stars === i" :aria-label="tr('{n} 颗星', { n: i })" :class="{ on: f.stars >= i }" @click="f.stars = i">★</button></div>
        <label class="f">{{ tr('评论（选填）') }}<textarea v-model="f.body" rows="3" maxlength="500" :placeholder="tr('例如：很准时，路上帮了大家很多忙')"></textarea></label>
        <p class="small mute">{{ tr('画面上不会显示你的名字，连本人和团主也看不到；人数少时别人还是可能猜得出来。系统资料库会留下记录。') }}</p>
        <div :class="{ two: d.mine }"><Btn v-if="d.mine" class="bad" :action="remove">{{ tr('撤回评价') }}</Btn><button class="btn main" style="width:100%">{{ d.mine ? tr('更新') : tr('匿名送出') }}</button></div>
      </ActForm>
      <div v-if="d.items.length" class="list"><div v-for="(r, i) in d.items" :key="i" style="align-items:flex-start"><div class="grow stack xs"><div class="row between"><Stars :n="r.stars" /><span class="small mute num">{{ r.day }}</span></div><p v-if="r.body" class="said">{{ r.body }}</p><div class="small mute">{{ r.mine ? tr('你写的，只有你看得到这个标示') : tr('匿名') }}</div></div></div></div>
      <p v-if="d.items.length" class="small mute">{{ tr('包括在其他团收到的评价。') }}</p>
    </template>
  </BaseModal>
</template>
