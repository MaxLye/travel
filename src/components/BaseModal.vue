<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref, useTemplateRef } from 'vue';
import HelpButton from './HelpButton.vue';
import Icon from './Icon.vue';
import { tr } from '../lib/i18n.ts';
import { useSheet } from '../lib/sheet.ts';
import { useUi } from '../stores/ui.ts';
import type { Topic } from '../lib/guide.ts';
// Clicking outside closes it, and so does pulling it down on a phone. keep="ask": ask first if the form has been filled in; keep="lock": content shown only once, so it closes only with its button. help: which chapter of the guide the "?" at the top right opens; none hides it
const p = defineProps<{ title?: string; keep?: 'ask' | 'lock'; help?: Topic | 'none' }>(), emit = defineEmits<{ close: [] }>(), el = useTemplateRef('el'), ui = useUi(), busy = ref(false);
let touched = false, down = false as boolean;
provide('modalBusy', busy); // Do not close while submitting, so the result can be seen
// Start on the first field to fill in. Without a form, focus the dialog itself so "Close" is not selected right away
const FIELD = 'form :is(input:not([type=file], [type=checkbox], [type=color], [readonly], [hidden]), select, textarea):not(:disabled)';
onMounted(() => { const d = el.value!; d.showModal(); (d.querySelector<HTMLElement>(FIELD) || d).focus({ preventScroll: true }); });
onBeforeUnmount(() => el.value!.close()); // Give the focus back to the button that opened it
const outside = (e: MouseEvent) => { const r = el.value!.getBoundingClientRect(); return e.target === el.value && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
const touch = (e: Event) => { if ((e.target as Element).closest(e.type === 'click' ? 'form button' : 'form')) touched = true; };
const keepPage = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }; // Dropping a file on the dialog must not make the browser leave the page
function click(e: MouseEvent) {
  if (!down || !outside(e)) return touch(e); // Dragging from inside to outside (selecting text, for example) does not count
  if (may()) leave();
}
const may = () => !busy.value && p.keep !== 'lock', asks = () => p.keep === 'ask' && touched;
function leave() { if (asks()) ui.confirm(tr('Discard unsaved changes?'), tr('What you entered will be lost.'), tr('Discard'), async () => emit('close')); else emit('close'); }
const { look, on } = useSheet(el, may, asks, leave);
</script>

<template>
  <dialog ref="el" tabindex="-1" :aria-label="title" v-bind="look" v-on="on" @close="emit('close')" @pointerdown="down = outside($event)" @click="click" @input="touch" @change="touch" @dragover="keepPage" @drop="keepPage">
    <div class="head" :class="{ grip: keep !== 'lock' }"><h2 class="grow">{{ title }}</h2><slot name="head" /><HelpButton v-if="help !== 'none'" :at="help" /><button class="icon" type="button" :aria-label="tr('Close')" @click="emit('close')"><Icon n="x" /></button></div>
    <div class="body"><slot /></div>
  </dialog>
</template>
