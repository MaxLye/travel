<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Btn from './Btn.vue';
import { story } from '../lib/admin.ts';
import { api } from '../lib/api.ts';
import { when } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import type { AdminLog, AdminNote } from '../../shared/types.ts';
// Every change made by a site admin, in the same style as a trip's history
const list = ref<AdminNote[]>([]), more = ref(false), state = ref(tr('Loading…')), rows = computed(() => list.value.map(n => ({ ...n, ...story(n) })));
async function load(next = false) { const r = await api<AdminLog>('GET', '/admin/log' + (next ? '?before=' + list.value.at(-1)!.id : '')); list.value = next ? [...list.value, ...r.items] : r.items; more.value = r.more; state.value = list.value.length ? '' : tr('No changes yet.'); }
onMounted(() => load().catch(e => { state.value = (e as Error).message; }));
</script>

<template>
  <div class="stack">
    <p class="mute">{{ tr('Every change a site admin makes is recorded here. No one can edit or delete it.') }}</p>
    <p v-if="state" class="card mute">{{ state }}</p>
    <ol v-else class="tl"><li v-for="n in rows" :key="n.id" class="update">
      <div><b>{{ n.name }}</b> {{ n.text }}</div><time class="small mute" :datetime="new Date(n.at).toISOString()">{{ when(n.at) }}</time>
      <div v-if="n.lines.length" class="chg"><div v-for="(l, i) in n.lines" :key="i"><template v-if="typeof l === 'object'">{{ tr('{label}: ', { label: l.label }) }}<s>{{ l.before }}</s> → {{ l.after }}</template><template v-else>{{ l }}</template></div></div>
    </li></ol>
    <div v-if="more"><Btn :action="() => load(true)">{{ tr('Show older history') }}</Btn></div>
  </div>
</template>
