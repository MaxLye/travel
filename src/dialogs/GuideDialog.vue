<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import BaseModal from '../components/BaseModal.vue';
import SaveImage from '../components/SaveImage.vue';
import { guide, type Topic } from '../lib/guide.ts';
import { tr } from '../lib/i18n.ts';
// 直接把 PDF 的每一页显示在视窗里：手机浏览器打开 PDF 会离开 app，从主画面打开时还没有返回键
const p = defineProps<{ at?: Topic }>(), emit = defineEmits<{ close: [] }>(), box = useTemplateRef('box'), now = ref(0), g = guide.value; // 打开时是哪种语言就看哪一份
const go = (i: number) => box.value!.querySelector(`[data-n="${g.pages.findIndex(x => x.at === i) + 1}"]`)!.scrollIntoView();
let eye: IntersectionObserver | undefined;
onMounted(async () => {
  await nextTick(); const i = g.chapters.findIndex(c => c.key === p.at); if (i > 0) go(i);
  eye = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) now.value = g.pages[Number((e.target as HTMLElement).dataset.n) - 1]!.at; }, { root: box.value!.closest('dialog'), rootMargin: '-50% 0px -50% 0px' }); // 画面正中央是哪一页
  for (const x of box.value!.querySelectorAll('img')) eye.observe(x);
});
onBeforeUnmount(() => eye?.disconnect());
</script>

<template>
  <BaseModal :title="tr('使用指南')" help="none" @close="emit('close')">
    <div class="guidebar"><select name="chapter" :value="now" :aria-label="tr('跳到哪一章')" @change="go(Number(($event.target as HTMLSelectElement).value))"><option v-for="(c, i) in g.chapters" :key="c.key" :value="i">{{ c.title }}</option></select><SaveImage class="sm" :url="g.pdf" :name="tr('同行账使用指南')" :label="tr('下载 PDF')" /></div>
    <div ref="box" class="guide"><img v-for="x in g.pages" :key="x.n" :data-n="x.n" :src="x.src" :width="g.w" :height="g.h" loading="lazy" decoding="async" :alt="tr('第 {n} 页：{title}', { n: x.n, title: x.title })"></div>
  </BaseModal>
</template>
