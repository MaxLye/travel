<script setup lang="ts">
import { onMounted, ref } from 'vue';
import QRCode from 'qrcode';
import BaseModal from '../components/BaseModal.vue';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Invite } from '../../shared/types.ts';
const p = defineProps<{ invite: Invite }>(), emit = defineEmits<{ close: [] }>(), g = useGroup().data!.group, me = useSession().me!.user, ui = useUi(), qr = ref('');
const url = `${location.origin}/join/${p.invite.link_token}`, canShare = !!navigator.share;
// The QR code and the link use two different codes, so we can tell how someone joined
onMounted(async () => { qr.value = await QRCode.toDataURL(`${location.origin}/join/${p.invite.qr_token}`, { width: 640, margin: 3, errorCorrectionLevel: 'M' }); });
const share = () => navigator.share({ title: g.name, text: tr('Join “{name}” to split the bills', { name: g.name }), url }).catch(() => {});
</script>

<template>
  <BaseModal help="invite" :title="tr('Invite people')" @close="emit('close')">
    <img v-if="qr" class="qr" :alt="tr('QR code to join this trip')" :src="qr" width="260" height="260">
    <p class="small mute" style="text-align:center">{{ tr('Ask them to scan this with their phone camera, or send them the link. Anyone who joins with it is recorded as invited by {name}.', { name: me.name }) }}</p>
    <input :value="url" readonly :aria-label="tr('Invitation link')" @click="($event.target as HTMLInputElement).select()">
    <div :class="canShare ? 'two' : 'stack'"><button type="button" class="btn main" @click="ui.copy(url)">{{ tr('Copy link') }}</button><button v-if="canShare" type="button" class="btn" @click="share">{{ tr('Share…') }}</button></div>
  </BaseModal>
</template>
