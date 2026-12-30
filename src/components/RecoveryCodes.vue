<script setup lang="ts">
import { download } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import Icon from './Icon.vue';
const p = defineProps<{ codes: string[] }>(), ui = useUi();
const save = () => download(tr('同行账-备用码.txt'), `${tr('同行账 备用码（{host}）', { host: location.hostname })}\n${tr('每组只能用一次')}\n\n${p.codes.join('\n')}\n`, 'text/plain');
</script>

<template>
  <p>{{ tr('手机不见时，用备用码登录。每组只能用一次，') }}<b>{{ tr('关掉这个视窗后就看不到了') }}</b>{{ tr('，请现在存好。') }}</p>
  <ul class="codes num"><li v-for="c in codes" :key="c">{{ c }}</li></ul>
  <div class="two"><button type="button" class="btn" @click="ui.copy(codes.join('\n'))">{{ tr('复制') }}</button><button type="button" class="btn" @click="save"><Icon n="down" />{{ tr('下载') }}</button></div>
</template>
