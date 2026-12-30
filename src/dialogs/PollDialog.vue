<script setup lang="ts">
// Who voted for what and who has not voted. get() is a function, so this updates when someone votes
import { computed, watch } from 'vue';
import { voters } from '../../shared/poll.ts';
import Avatar from '../components/Avatar.vue';
import BaseModal from '../components/BaseModal.vue';
import { names } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import type { Message } from '../../shared/types.ts';
const p = defineProps<{ get: () => Message | undefined }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), group = useGroup(), my = session.me!.user.id, m = computed(p.get), poll = computed(() => m.value?.poll);
watch(poll, v => { if (!v) emit('close'); }); // The message was deleted
const name = (id: number, own: string) => id === my ? tr('you') : session.nick(id, own);
// People in this trip (or group) now who have not voted; managed members have no account and do not count
const people = computed(() => { const r = m.value?.room || ''; return r[0] === 'g' ? group.members.filter(x => x.status === 'active' && !x.is_ward) : session.circle(Number(r.slice(2)))?.people || []; });
const rest = computed(() => { const done = new Set(poll.value?.options.flatMap(o => o.by.map(v => v.id))); return people.value.filter(x => !done.has(x.id)); });
</script>

<template>
  <BaseModal v-if="m && poll" help="chat" :title="tr('Poll')" @close="emit('close')">
    <h3>{{ m.body }}</h3>
    <p class="small mute">{{ tr('{n} voted', { n: voters(poll) }) }}</p>
    <section v-for="(o, i) in poll.options" :key="i" class="stack xs"><div class="day"><h3>{{ o.text }}</h3><span class="num small mute">{{ tr('{n}', { n: o.by.length }) }}</span></div>
      <div v-if="o.by.length" class="list slim"><div v-for="v in o.by" :key="v.id"><Avatar open :id="v.id" :name="session.nick(v.id, v.name)" /><span class="grow">{{ name(v.id, v.name) }}</span></div></div><p v-else class="small mute" style="padding:0 4px">{{ tr('No one') }}</p></section>
    <section v-if="rest.length"><h3>{{ tr('{n} haven’t voted', { n: rest.length }) }}</h3><p class="mute">{{ names(rest.map(x => name(x.id, x.name))) }}</p></section>
  </BaseModal>
</template>
