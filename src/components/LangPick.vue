<script setup lang="ts">
// Each language is written in its own language, so people who cannot read the current one can still find it
import { LANGS, lang, tr, useLang } from '../lib/i18n.ts';
import type { Lang } from '../../shared/i18n/index.ts';
const emit = defineEmits<{ pick: [k: Lang] }>(), pick = (k: Lang) => { if (k !== lang.value) { useLang(k, true); emit('pick', k); } };
</script>

<template><select class="lang" :aria-label="tr('Language')" :value="lang" @change="pick(($event.target as HTMLSelectElement).value as Lang)"><option v-for="(n, k) in LANGS" :key="k" :value="k" :lang="k">{{ n }}</option></select></template>
