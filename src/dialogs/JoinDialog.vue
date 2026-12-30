<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { tr } from '../lib/i18n.ts';
defineEmits<{ close: [] }>();
const link = ref(''), router = useRouter();
function next() { const t = /([\w-]{16,})\/?$/.exec(link.value.trim()); if (!t) throw new Error(tr('这不是有效的邀请链接')); router.push('/join/' + t[1]); }
</script>

<template>
  <BaseModal help="start" :title="tr('加入团')" @close="$emit('close')">
    <ActForm :action="next" :submit="tr('下一步')"><label class="f">{{ tr('贴上邀请链接') }}<input v-model="link" placeholder="https://…/join/…" required></label><p class="small mute">{{ tr('有 QR code 的话，直接用手机相机扫描就可以。') }}</p></ActForm>
  </BaseModal>
</template>
