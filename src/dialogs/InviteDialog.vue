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
// QR code 与链接是两组不同的代号，才分得出对方是怎么加入的
onMounted(async () => { qr.value = await QRCode.toDataURL(`${location.origin}/join/${p.invite.qr_token}`, { width: 640, margin: 3, errorCorrectionLevel: 'M' }); });
const share = () => navigator.share({ title: g.name, text: tr('加入「{name}」一起分账', { name: g.name }), url }).catch(() => {});
</script>

<template>
  <BaseModal help="invite" :title="tr('邀请组员')" @close="emit('close')">
    <img v-if="qr" class="qr" :alt="tr('加入这个团的 QR code')" :src="qr" width="260" height="260">
    <p class="small mute" style="text-align:center">{{ tr('让对方用手机相机扫描，或把链接传给对方。通过这个邀请加入的人，会记录为 {name} 邀请。', { name: me.name }) }}</p>
    <input :value="url" readonly :aria-label="tr('邀请链接')" @click="($event.target as HTMLInputElement).select()">
    <div :class="canShare ? 'two' : 'stack'"><button type="button" class="btn main" @click="ui.copy(url)">{{ tr('复制链接') }}</button><button v-if="canShare" type="button" class="btn" @click="share">{{ tr('分享…') }}</button></div>
  </BaseModal>
</template>
