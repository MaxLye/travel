<script setup lang="ts">
import { watch } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import Btn from '../components/Btn.vue';
import { titleOf, when } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
import ConflictDialog from './ConflictDialog.vue';
import type { Item } from '../stores/sync.ts';
const emit = defineEmits<{ close: [] }>(), sync = useSync(), ui = useUi(), session = useSession(), group = useGroup();
watch(() => sync.left.length, n => { if (!n) emit('close'); });
const VERB = { create: '新增：{x}', update: '修改：{x}', delete: '删除：{x}' };
const name = (i: Item) => i.kind === 'msg' ? tr('讯息：{x}', { x: (i.show || i.body)!.slice(0, 40) }) : i.kind === 'image' ? tr('图片') : i.kind === 'voice' ? tr('语音讯息') : i.kind === 'photo' ? tr('照片') : tr(VERB[i.gone ? 'delete' : i.kind], { x: titleOf((i.mine || i.base)!) });
const where = (i: Item) => session.me?.groups.find(g => g.id === i.gid || i.room === 'g:' + g.id)?.name || session.talks.find(t => t.room === i.room)?.name;
const drop = (i: Item) => ui.confirm(tr('放弃这个改动？'), tr('它只存在这台装置，放弃后找不回来。'), tr('放弃'), async () => { await sync.drop(i); });
async function look(i: Item) { if (group.id !== i.gid) await group.load(i.gid!); ui.open(ConflictDialog, { id: i.id }); }
</script>

<template>
  <BaseModal help="history" :title="tr('等待同步')" @close="emit('close')">
    <p class="small mute">{{ sync.online ? tr('连上网络后会自动送出，不用按任何按钮。') : tr('目前没有网络。连上后打开这个 App 就会自动送出，请不要清除浏览器资料。') }}</p>
    <div class="list"><div v-for="i in sync.left" :key="i.id" class="wrap">
      <div class="grow"><h3>{{ name(i) }}</h3><div class="small mute">{{ [where(i), when(i.at)].filter(Boolean).join(' · ') }}</div><div v-if="i.state === 'error'" class="small out">{{ tr('没有同步成功：{x}', { x: i.error! }) }}</div><div v-else-if="i.state === 'conflict'" class="small out">{{ tr('你和别人改到同一个地方，要选用哪一边。') }}</div></div>
      <Btn v-if="i.state === 'conflict'" class="sm main" :action="() => look(i)">{{ tr('看两边的内容') }}</Btn>
      <template v-else><Btn v-if="i.state === 'error'" class="sm" :action="() => sync.retry(i)">{{ tr('再试一次') }}</Btn><button type="button" class="btn sm bad" @click="drop(i)">{{ tr('放弃') }}</button></template>
    </div></div>
  </BaseModal>
</template>
