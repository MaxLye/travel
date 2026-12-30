<script setup lang="ts">
import { isIOS } from '../lib/device.ts';
import { tr } from '../lib/i18n.ts';
import { canShare, fetchImage, put } from '../lib/save.ts';
import Btn from './Btn.vue';
import Icon from './Icon.vue';
const p = defineProps<{ url: string; name: string; label?: string }>(), load = () => fetchImage(p);
// iPhone refuses to open the share sheet if it takes too long after the tap, so get it ready first
let early: File | null | Promise<File | null> = isIOS && !p.url.endsWith('.pdf') ? load().catch(() => null) : null;
async function save() {
  const file = await early || await load(); early = file;
  if (canShare([file])) try { return await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name === 'AbortError') return; } // Cancelling it yourself is not a failure
  put(file);
}
</script>

<template><Btn class="main" :action="save"><Icon n="down" />{{ label || tr('Download') }}</Btn></template>
