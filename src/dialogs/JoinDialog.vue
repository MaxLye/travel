<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { tr } from '../lib/i18n.ts';
defineEmits<{ close: [] }>();
const link = ref(''), router = useRouter();
function next() { const t = /([\w-]{16,})\/?$/.exec(link.value.trim()); if (!t) throw new Error(tr('This isn’t a valid invitation link.')); router.push('/join/' + t[1]); }
</script>

<template>
  <BaseModal help="start" :title="tr('Join a trip')" @close="$emit('close')">
    <ActForm :action="next" :submit="tr('Next')"><label class="f">{{ tr('Paste the invitation link') }}<input v-model="link" placeholder="https://…/join/…" required></label><p class="small mute">{{ tr('If you have a QR code, just scan it with your phone camera.') }}</p></ActForm>
  </BaseModal>
</template>
