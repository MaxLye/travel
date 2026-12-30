<script setup lang="ts">
import { download } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
const p = defineProps<{ codes: string[] }>(), ui = useUi();
const save = () => download(tr('Easy Travel backup codes.txt'), `${tr('Easy Travel backup codes ({host})', { host: location.hostname })}\n${tr('Each code works once')}\n\n${p.codes.join('\n')}\n`, 'text/plain');
</script>

<template>
  <p>{{ tr('Lost your phone? Sign in with a backup code. Each code works once. ') }}<b>{{ tr('You can’t see them again after closing this window') }}</b>{{ tr(', so save them now.') }}</p>
  <ul class="codes num"><li v-for="c in codes" :key="c">{{ c }}</li></ul>
  <div class="two"><button type="button" class="btn" @click="ui.copy(codes.join('\n'))">{{ tr('Copy') }}</button><button type="button" class="btn" @click="save"><Icon n="down" />{{ tr('Download') }}</button></div>
</template>
