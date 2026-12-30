<script lang="ts">
let playing: HTMLAudioElement | null = null; // Only one plays at a time
</script>
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { secs } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
const p = defineProps<{ m: { id: number | string; duration?: number | null }; local?: string }>(), on = ref(false), ui = useUi();
let au: HTMLAudioElement | undefined, url: string | undefined; // local: a recording not sent yet, played from this device
async function toggle() {
  if (!au) try {
    if (!p.local) { const r = await fetch(`/api/voice/${p.m.id}`); if (!r.ok) throw new Error(); url = URL.createObjectURL(await r.blob()); }
    au = new Audio(p.local || url);
    au.onplay = () => { if (playing && playing !== au) playing.pause(); playing = au!; on.value = true; };
    au.onpause = au.onended = () => { on.value = false; };
  } catch { return ui.toast(tr('Couldn’t load the voice message.')); }
  au.paused ? au.play().catch(() => ui.toast(tr('This device can’t play this voice message.'))) : au.pause();
}
onBeforeUnmount(() => { au?.pause(); if (url) URL.revokeObjectURL(url); });
</script>

<template><button type="button" class="voice" :aria-label="tr('Play {n}-second voice message', { n: m.duration! })" @click="toggle"><Icon :n="on ? 'pause' : 'play'" />{{ secs(m.duration!) }}</button></template>
