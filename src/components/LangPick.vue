<script setup lang="ts">
// 语言名称一律用该语言自己的写法，看不懂目前语言的人也找得到
import { LANGS, lang, tr, useLang } from '../lib/i18n.ts';
import type { Lang } from '../../shared/i18n/index.ts';
const emit = defineEmits<{ pick: [k: Lang] }>(), pick = (k: Lang) => { if (k !== lang.value) { useLang(k, true); emit('pick', k); } };
</script>

<template><select class="lang" :aria-label="tr('语言')" :value="lang" @change="pick(($event.target as HTMLSelectElement).value as Lang)"><option v-for="(n, k) in LANGS" :key="k" :value="k" :lang="k">{{ n }}</option></select></template>
