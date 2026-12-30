<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { describe } from '../lib/activity.ts';
import { api } from '../lib/api.ts';
import { when } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import Btn from './Btn.vue';
import type { Activity } from '../../shared/types.ts';
interface Page { more: boolean; items: Activity[] }
const p = defineProps<{ expense?: number }>(), group = useGroup(), session = useSession(), items = ref<Activity[]>([]), more = ref(false), state = ref(tr('Loading…'));
const url = () => `/groups/${group.id}/activity?${p.expense ? `expense=${p.expense}&` : ''}`;
// New entries are added at the top; older ones already loaded stay
async function load() {
  try {
    const r = await api<Page>('GET', url()), first = !items.value.length, top = items.value[0]?.id ?? 0, fresh = r.items.filter(a => a.id > top);
    if (first || (r.items.length && r.items.at(-1)!.id > top)) { items.value = r.items; more.value = r.more; } else items.value = [...fresh, ...items.value];
    state.value = '';
  } catch (e) { state.value = (e as Error).message; }
}
async function older() { const r = await api<Page>('GET', `${url()}before=${items.value.at(-1)!.id}`); items.value.push(...r.items); more.value = r.more; }
watch(() => group.rev, load, { immediate: true });
const rows = computed(() => items.value.map(a => ({ ...a, ...describe(a, group.real, session.nick) })));
</script>

<template>
  <div v-if="state" class="mute small">{{ state }}</div>
  <div v-else>
    <ol class="tl">
      <li v-for="a in rows" :key="a.id" :class="a.action.split('.')[1]">
        <div><b v-if="!a.auto">{{ group.real(a.actor_id) }}</b> {{ a.text }}</div>
        <time class="small mute" :datetime="new Date(a.at).toISOString()">{{ when(a.at) }}</time>
        <div v-if="a.lines.length" class="chg"><template v-for="(l, i) in a.lines" :key="i"><div v-if="typeof l === 'object'">{{ tr('{label}: ', { label: l.label }) }}<s>{{ l.before }}</s> → {{ l.after }}</div><div v-else>{{ l }}</div></template></div>
      </li>
    </ol>
    <Btn v-if="more" :action="older">{{ tr('Show older history') }}</Btn>
  </div>
</template>
