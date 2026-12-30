<script setup lang="ts">
import { onMounted, ref } from 'vue';
import ActForm from './ActForm.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useUi } from '../stores/ui.ts';
import type { Settings } from '../../shared/types.ts';
// 保存期限、币别、地图金钥这些由架设的人写在环境变数里，不在这里改（见 .env.example）
const ui = useUi(), contact = ref(''), ready = ref(false), error = ref('');
onMounted(async () => { try { contact.value = (await api<Settings>('GET', '/admin/site')).contact; ready.value = true; } catch (e) { error.value = (e as Error).message; } });
async function save() { await api('PUT', '/admin/site', { contact: contact.value }); ui.toast(tr('已保存')); }
</script>

<template>
  <p v-if="!ready" class="card mute">{{ error || tr('读取中…') }}</p>
  <ActForm v-else class="card stack" :action="save" :submit="tr('保存')">
    <label class="f">{{ tr('对外联络方式') }}<input v-model="contact" name="contact" maxlength="200" autocomplete="off" :placeholder="tr('例如客服邮箱')"></label>
    <p class="small mute">{{ tr('会公开显示在隐私说明和条款里，不要填私人的邮箱或电话。') }}</p>
  </ActForm>
</template>
