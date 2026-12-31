<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import Extra from '../components/Extra.vue';
import SaveImage from '../components/SaveImage.vue';
import { guide, type Topic } from '../lib/guide.ts';
import { tr } from '../lib/i18n.ts';
// Shows every page of the PDF right in the dialog: opening a PDF on a phone leaves the app, and from the home screen there is no way back
const p = defineProps<{ at?: Topic }>(), emit = defineEmits<{ close: [] }>(), box = useTemplateRef('box'), now = ref(0), g = guide.value; // Shows the guide in the language that was active when it was opened
const go = (i: number) => box.value!.querySelector(`[data-n="${g.pages.findIndex(x => x.at === i) + 1}"]`)!.scrollIntoView();
let eye: IntersectionObserver | undefined;
onMounted(async () => {
  await nextTick(); const i = g.chapters.findIndex(c => c.key === p.at); if (i > 0) go(i);
  eye = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) now.value = g.pages[Number((e.target as HTMLElement).dataset.n) - 1]!.at; }, { root: box.value!.closest('dialog'), rootMargin: '-50% 0px -50% 0px' }); // Which page is in the middle of the screen
  for (const x of box.value!.querySelectorAll('img')) eye.observe(x);
});
onBeforeUnmount(() => eye?.disconnect());
</script>

<template>
  <BaseModal :title="tr('User guide')" help="none" @close="emit('close')">
    <template #head><Extra at="guide" /></template>
    <div class="guidebar"><select name="chapter" :value="now" :aria-label="tr('Jump to chapter')" @change="go(Number(($event.target as HTMLSelectElement).value))"><option v-for="(c, i) in g.chapters" :key="c.key" :value="i">{{ c.title }}</option></select><SaveImage class="sm" :url="g.pdf" :name="tr('Easy Travel user guide')" :label="tr('Download PDF')" /></div>
    <div ref="box" class="guide"><img v-for="x in g.pages" :key="x.n" :data-n="x.n" :src="x.src" :width="g.w" :height="g.h" loading="lazy" decoding="async" :alt="tr('Page {n}: {title}', { n: x.n, title: x.title })"></div>
  </BaseModal>
</template>
