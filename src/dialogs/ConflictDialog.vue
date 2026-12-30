<script setup lang="ts">
// 两个人改到同一笔账目的同一个地方：两边都列出来，让使用者选。选之前不会盖掉任何一边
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
const choose = async (mine: boolean) => { await (mine ? sync.useMine(it.value!) : sync.drop(it.value!)); await group.refresh().catch(() => {}); ui.toast(tr('已保存')); emit('close'); };
</script>

<template>
  <BaseModal help="history" v-if="it" :title="titleOf((it.theirs || it.mine)!)" @close="emit('close')">
    <p>{{ del ? tr('你删除了这笔账目，但对方刚改过内容。要用哪一边？') : gone ? tr('你改了这笔账目，但对方已经把它删掉。要用哪一边？') : tr('你和对方改到同一个地方。要用哪一边？') }}</p>
    <table v-if="diff.length" class="card both"><thead><tr><td /><th scope="col">{{ tr('我的') }}</th><th scope="col">{{ tr('对方的') }}</th></tr></thead>
      <tbody><tr v-for="l in diff" :key="l.label"><th scope="row">{{ l.label }}</th><td>{{ l.after }}</td><td>{{ l.before }}</td></tr></tbody></table>
    <div v-else class="card"><b>{{ gone ? tr('我的') : tr('对方的') }}</b><div v-for="(l, i) in whole" :key="i">{{ l }}</div></div>
    <p class="small mute">{{ tr('选好之前，两边的内容都不会被盖掉。') }}</p>
    <div class="two"><Btn :action="() => choose(false)">{{ gone ? tr('保持删除') : tr('用对方的') }}</Btn><Btn class="main" :action="() => choose(true)">{{ del ? tr('还是删除') : gone ? tr('重新加入这笔') : tr('用我的') }}</Btn></div>
  </BaseModal>
</template>
