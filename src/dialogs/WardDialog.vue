<script setup lang="ts">
import { reactive } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Member } from '../../shared/types.ts';
const p = defineProps<{ m?: Pick<Member, 'id' | 'name' | 'own' | 'guardian_id'> }>(), emit = defineEmits<{ close: [] }>(), group = useGroup(), ui = useUi();
const f = reactive({ name: p.m?.own || p.m?.name || '', guardian_id: p.m?.guardian_id || useSession().me!.user.id });
async function save() { await api(p.m ? 'PUT' : 'POST', `/groups/${group.id}/wards${p.m ? '/' + p.m.id : ''}`, { ...f }); await group.refresh().catch(() => {}); emit('close'); ui.toast(tr('已保存')); }
</script>

<template>
  <BaseModal help="invite" keep="ask" :title="m ? tr('修改代管成员') : tr('加代管成员')" @close="emit('close')">
    <ActForm :action="save" :submit="tr('保存')">
      <p class="mute">{{ tr('给没有手机或不用自己付钱的人，例如小孩。分账时照样算他一份，结算时由监护人一起付。') }}</p>
      <label class="f">{{ tr('名字') }}<input v-model="f.name" required maxlength="40"></label>
      <label class="f">{{ tr('监护人') }}<select v-model="f.guardian_id"><option v-for="x in group.members.filter(y => y.status === 'active' && !y.is_ward)" :key="x.id" :value="x.id">{{ x.name }}</option></select></label>
      <p v-if="m" class="small mute">{{ tr('更换监护人后，他在这个团的全部份额都会改由新的监护人结算。') }}</p>
    </ActForm>
  </BaseModal>
</template>
