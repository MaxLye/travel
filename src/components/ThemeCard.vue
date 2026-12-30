<script setup lang="ts">
import { computed } from 'vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { NAVY, PRESETS, setTheme, useTheme } from '../lib/theme.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
const session = useSession(), ui = useUi(), now = computed(() => session.me!.user.theme || NAVY), own = computed(() => !PRESETS.some(([, c]) => c === now.value));
const save = (c: string) => ui.run(async () => {
  const user = session.me!.user, old = user.theme, v = c === NAVY ? null : c;
  user.theme = v; useTheme(v);
  try { await api('PUT', '/me/theme', { theme: v }); } catch (e) { user.theme = old; useTheme(old); throw e; }
});
</script>

<template>
  <section class="card stack">
    <div><h2>{{ tr('Theme colour') }}</h2><p class="small mute">{{ tr('Only changes what you see. It follows you to other devices.') }}</p></div>
    <div class="sw">
      <button v-for="[n, c] in PRESETS" :key="c" type="button" :class="{ on: c === now }" :aria-pressed="c === now" @click="save(c)"><i :style="{ background: c }"><Icon n="check" /></i>{{ tr(n) }}</button>
      <label :class="{ on: own }"><i :style="own ? { background: now } : null"><Icon n="check" /></i>{{ tr('Custom') }}<input type="color" :value="now" :aria-label="tr('Custom colour')" @input="setTheme(($event.target as HTMLInputElement).value)" @change="save(($event.target as HTMLInputElement).value)"></label>
    </div>
  </section>
</template>
