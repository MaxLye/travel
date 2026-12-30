<script lang="ts">
let playing: HTMLAudioElement | null = null; // 同时只播一段
</script>
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { secs } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
const p = defineProps<{ m: { id: number | string; duration?: number | null }; local?: string }>(), on = ref(false), ui = useUi();
let au: HTMLAudioElement | undefined, url: string | undefined; // local：还没送出去的录音，直接播这台装置里的
async function toggle() {
  if (!au) try {
    if (!p.local) { const r = await fetch(`/api/voice/${p.m.id}`); if (!r.ok) throw new Error(); url = URL.createObjectURL(await r.blob()); }
    au = new Audio(p.local || url);
    au.onplay = () => { if (playing && playing !== au) playing.pause(); playing = au!; on.value = true; };
    au.onpause = au.onended = () => { on.value = false; };
  } catch { return ui.toast(tr('语音读取失败')); }
  au.paused ? au.play().catch(() => ui.toast(tr('这台装置无法播放这段语音'))) : au.pause();
}
onBeforeUnmount(() => { au?.pause(); if (url) URL.revokeObjectURL(url); });
</script>

<template><button type="button" class="voice" :aria-label="tr('播放 {n} 秒语音', { n: m.duration! })" @click="toggle"><Icon :n="on ? 'pause' : 'play'" />{{ secs(m.duration!) }}</button></template>
