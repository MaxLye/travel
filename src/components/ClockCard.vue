<script setup lang="ts">
import { computed } from 'vue';
import { api } from '../lib/api.ts';
import { hour12, timeText } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
const session = useSession(), ui = useUi(), now = computed(() => hour12.value ? 12 : 24);
const save = (n: 12 | 24) => ui.run(async () => {
  const user = session.me!.user, old = now.value, use = (x: 12 | 24) => { user.clock = x; hour12.value = x === 12; };
  if (n === old) return; use(n); // Change the page first and change it back if saving fails
  try { await api('PUT', '/me/clock', { clock: n }); } catch (e) { use(old); throw e; }
});
</script>

<template>
  <section class="card stack">
    <div><h2>{{ tr('Time format') }}</h2><p class="small mute">{{ tr('Only changes what you see. It follows you to other devices.') }}</p></div>
    <div class="seg" role="group" :aria-label="tr('Time format')"><button v-for="n in [24, 12] as const" :key="n" type="button" :class="{ on: n === now }" :aria-pressed="n === now" @click="save(n)">{{ tr('{n}-hour', { n }) }}<div class="small mute num">{{ timeText('23:47', n === 12) }}</div></button></div>
  </section>
</template>
