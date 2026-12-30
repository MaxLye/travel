<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref, useTemplateRef } from 'vue';
import HelpButton from './HelpButton.vue';
import Icon from './Icon.vue';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { Topic } from '../lib/guide.ts';
// 点视窗外面就关掉。keep="ask"：表单填过东西时先问；keep="lock"：只显示一次的内容，只能按按钮关。help：右上角的「?」打开指南的哪一章，none 是不放
const p = defineProps<{ title?: string; keep?: 'ask' | 'lock'; help?: Topic | 'none' }>(), emit = defineEmits<{ close: [] }>(), el = useTemplateRef('el'), ui = useUi(), busy = ref(false);
let touched = false, down = false as boolean;
provide('modalBusy', busy); // 正在送出时不关，才看得到结果
// 打开就停在第一个要填的栏位；没有表单时停在视窗本身，不会一打开就选到「关闭」
const FIELD = 'form :is(input:not([type=file], [type=checkbox], [type=color], [readonly], [hidden]), select, textarea):not(:disabled)';
onMounted(() => { const d = el.value!; d.showModal(); (d.querySelector<HTMLElement>(FIELD) || d).focus({ preventScroll: true }); });
onBeforeUnmount(() => el.value!.close()); // 让焦点回到原本的按钮
const outside = (e: MouseEvent) => { const r = el.value!.getBoundingClientRect(); return e.target === el.value && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
const touch = (e: Event) => { if ((e.target as Element).closest(e.type === 'click' ? 'form button' : 'form')) touched = true; };
const keepPage = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }; // 档案掉在视窗里时，浏览器不能离开这一页
function click(e: MouseEvent) {
  if (!down || !outside(e)) return touch(e); // 从里面拖到外面放开（例如选取文字）不算
  if (busy.value || p.keep === 'lock') return;
  if (p.keep === 'ask' && touched) ui.confirm(tr('还没保存，要关掉吗？'), tr('刚才填的内容会不见。'), tr('关掉'), async () => emit('close')); else emit('close');
}
</script>

<template>
  <dialog ref="el" tabindex="-1" :aria-label="title" @close="emit('close')" @pointerdown="down = outside($event)" @click="click" @input="touch" @change="touch" @dragover="keepPage" @drop="keepPage">
    <div class="head"><h2 class="grow">{{ title }}</h2><slot name="head" /><HelpButton v-if="help !== 'none'" :at="help" /><button class="icon" type="button" :aria-label="tr('关闭')" @click="emit('close')"><Icon n="x" /></button></div>
    <div class="body"><slot /></div>
  </dialog>
</template>
