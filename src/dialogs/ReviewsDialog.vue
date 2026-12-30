<script setup lang="ts">
// Stars and comments for a member. The page never shows who wrote them (and the server does not send it)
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
async function save() { if (!f.stars) throw new Error(tr('Please choose 1 to 5 stars.')); await api('PUT', base + '/review', { stars: f.stars, body: f.body }); await after(tr('Review sent')); }
async function remove() { await api('DELETE', base + '/review'); await after(tr('Review withdrawn')); }
</script>

<template>
  <BaseModal help="members" keep="ask" :title="self ? tr('My reviews') : tr('Reviews of {name}', { name: m.name })" @close="emit('close')">
    <p v-if="error">{{ error }} <button type="button" class="btn sm" @click="load">{{ tr('Try again') }}</button></p>
    <p v-else-if="!d" class="mute">{{ tr('Loading…') }}</p>
    <template v-else>
      <div v-if="d.count" class="card rates"><div class="avg"><b class="num">{{ d.avg!.toFixed(1) }}</b><Stars :n="d.avg!" /><span class="small mute">{{ tr('{n} review || {n} reviews', { n: d.count }) }}</span></div>
        <div class="bars"><div v-for="s in [5, 4, 3, 2, 1]" :key="s" class="small num"><span>{{ s }}</span><i><b :style="{ width: `${d.by[s - 1] / top * 100}%` }"></b></i><span>{{ d.by[s - 1] }}</span></div></div></div>
      <p v-else class="card empty">{{ tr('No reviews yet') }}</p>
      <ActForm v-if="d.can" class="card" :action="save">
        <h3>{{ d.mine ? tr('Your review') : tr('Leave a rating') }}</h3>
        <div class="pickstars" role="radiogroup" :aria-label="tr('Star rating')"><button v-for="i in 5" :key="i" type="button" role="radio" :aria-checked="f.stars === i" :aria-label="tr('{n} star || {n} stars', { n: i })" :class="{ on: f.stars >= i }" @click="f.stars = i">★</button></div>
        <label class="f">{{ tr('Comment (optional)') }}<textarea v-model="f.body" rows="3" maxlength="500" :placeholder="tr('e.g. Always on time and helped everyone along the way')"></textarea></label>
        <p class="small mute">{{ tr('The app never shows your name, not even to them or the owner. In a small group people may still guess. The database keeps a record.') }}</p>
        <div :class="{ two: d.mine }"><Btn v-if="d.mine" class="bad" :action="remove">{{ tr('Withdraw') }}</Btn><button class="btn main" style="width:100%">{{ d.mine ? tr('Update') : tr('Send anonymously') }}</button></div>
      </ActForm>
      <div v-if="d.items.length" class="list"><div v-for="(r, i) in d.items" :key="i" style="align-items:flex-start"><div class="grow stack xs"><div class="row between"><Stars :n="r.stars" /><span class="small mute num">{{ r.day }}</span></div><p v-if="r.body" class="said">{{ r.body }}</p><div class="small mute">{{ r.mine ? tr('Yours (only you see this label)') : tr('Anonymous') }}</div></div></div></div>
      <p v-if="d.items.length" class="small mute">{{ tr('Includes reviews from other trips.') }}</p>
    </template>
  </BaseModal>
</template>
