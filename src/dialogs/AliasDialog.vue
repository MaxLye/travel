<script setup lang="ts">
import { reactive } from 'vue';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { Member } from '../../shared/types.ts';
// 给别人取一个只有自己看得到的名字；m.own 是对方自己的名字（还没取过备注名时就是 m.name）
const p = defineProps<{ m: Pick<Member, 'id' | 'name' | 'own'> }>(), emit = defineEmits<{ close: [] }>(), session = useSession(), ui = useUi(), own = p.m.own || p.m.name, f = reactive({ name: p.m.own ? p.m.name : '' });
async function save() { await api('PUT', `/me/aliases/${p.m.id}`, { name: f.name }); await session.load(); emit('close'); ui.toast(f.name.trim() ? tr('已保存') : tr('已恢复原名')); }
</script>

<template>
  <BaseModal help="members" keep="ask" :title="tr('给 {name} 的备注名', { name: own })" @close="emit('close')">
    <ActForm :action="save" :submit="tr('保存')">
      <label class="f">{{ tr('备注名') }}<input v-model="f.name" maxlength="40" :placeholder="own"></label>
      <p class="small mute">{{ tr('只有你自己看得到，对方不会知道，别人看到的名字也不变。留空就恢复原名。') }}</p>
    </ActForm>
  </BaseModal>
</template>
