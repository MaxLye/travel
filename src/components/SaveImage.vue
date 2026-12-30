<script setup lang="ts">
import { isIOS } from '../lib/device.ts';
import { tr } from '../lib/i18n.ts';
import { canShare, fetchImage, put } from '../lib/save.ts';
import Btn from './Btn.vue';
import Icon from './Icon.vue';
const p = defineProps<{ url: string; name: string; label?: string }>(), load = () => fetchImage(p);
// iPhone 按下后等太久就不给开分享选单，所以先准备好
let early: File | null | Promise<File | null> = isIOS && !p.url.endsWith('.pdf') ? load().catch(() => null) : null;
async function save() {
  const file = await early || await load(); early = file;
  if (canShare([file])) try { return await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name === 'AbortError') return; } // 自己取消的不算失败
  put(file);
}
</script>

<template><Btn class="main" :action="save"><Icon n="down" />{{ label || tr('下载') }}</Btn></template>
