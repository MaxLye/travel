<script setup lang="ts">
// Two people changed the same part of the same expense: show both and let the user choose. Neither is overwritten until then
import { computed, watch } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import { describe } from '../lib/activity.ts';
import { titleOf } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import type { Change } from '../lib/activity.ts';
const p = defineProps<{ id: number }>(), emit = defineEmits<{ close: [] }>(), sync = useSync(), group = useGroup(), ui = useUi();
const it = computed(() => sync.items.find(i => i.id === p.id && i.state === 'conflict')), del = computed(() => it.value!.kind === 'delete'), gone = computed(() => !it.value!.theirs);
watch(it, x => { if (!x) emit('close'); });
const text = (action: string, data: unknown) => describe({ action, data }, group.real).lines;
const diff = computed(() => del.value || gone.value ? [] : text('expense.update', { before: it.value!.theirs, after: it.value!.mine }) as Change[]), whole = computed(() => text('expense.create', { after: it.value!.theirs || it.value!.mine }));
const choose = async (mine: boolean) => { await (mine ? sync.useMine(it.value!) : sync.drop(it.value!)); await group.refresh().catch(() => {}); ui.toast(tr('Saved')); emit('close'); };
</script>

<template>
  <BaseModal help="history" v-if="it" :title="titleOf((it.theirs || it.mine)!)" @close="emit('close')">
    <p>{{ del ? tr('You deleted this expense, but someone just edited it. Which one should be used?') : gone ? tr('You edited this expense, but someone deleted it. Which one should be used?') : tr('You both changed the same thing. Which one should be used?') }}</p>
    <table v-if="diff.length" class="card both"><thead><tr><td /><th scope="col">{{ tr('Mine') }}</th><th scope="col">{{ tr('Theirs') }}</th></tr></thead>
      <tbody><tr v-for="l in diff" :key="l.label"><th scope="row">{{ l.label }}</th><td>{{ l.after }}</td><td>{{ l.before }}</td></tr></tbody></table>
    <div v-else class="card"><b>{{ gone ? tr('Mine') : tr('Theirs') }}</b><div v-for="(l, i) in whole" :key="i">{{ l }}</div></div>
    <p class="small mute">{{ tr('Nothing is overwritten until you choose.') }}</p>
    <div class="two"><Btn :action="() => choose(false)">{{ gone ? tr('Keep deleted') : tr('Use theirs') }}</Btn><Btn class="main" :action="() => choose(true)">{{ del ? tr('Delete anyway') : gone ? tr('Add it again') : tr('Use mine') }}</Btn></div>
  </BaseModal>
</template>
