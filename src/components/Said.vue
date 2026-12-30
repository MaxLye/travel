<script setup lang="ts">
// 讯息文字，@ 到的人标出来；@ 到自己的更明显
import { computed } from 'vue';
import { pieces } from '../../shared/mention.ts';
import { useNames } from '../lib/names.ts';
import { useSession } from '../stores/session.ts';
import type { Who } from '../../shared/mention.ts';
const p = defineProps<{ body: string }>(), name = useNames(), session = useSession();
const list = computed(() => pieces(p.body).map((x, i) => { const n = i % 2 && name(x as Who); return n ? { n, you: x === 'all' || x === session.me?.user.id } : i % 2 ? `@{${x}}` : x; }).filter(Boolean));
</script>

<template><template v-for="(x, i) in list" :key="i"><span v-if="typeof x === 'object'" class="at" :class="{ you: x.you }">@{{ x.n }}</span><template v-else>{{ x }}</template></template></template>
