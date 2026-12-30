<script setup lang="ts">
import { reactive, ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import AvatarCard from '../components/AvatarCard.vue';
import Btn from '../components/Btn.vue';
import ClockCard from '../components/ClockCard.vue';
import Icon from '../components/Icon.vue';
import InfoLinks from '../components/InfoLinks.vue';
import LangCard from '../components/LangCard.vue';
import MapPick from '../components/MapPick.vue';
import PushCard from '../components/PushCard.vue';
import SecurityCard from '../components/SecurityCard.vue';
import ThemeCard from '../components/ThemeCard.vue';
import TopBar from '../components/TopBar.vue';
import CloseDialog from '../dialogs/CloseDialog.vue';
import { getSub } from '../lib/device.ts';
import { api } from '../lib/api.ts';
import { CT } from '../lib/contacts.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
const session = useSession(), sync = useSync(), ui = useUi(), name = ref(session.me!.user.name), pw = reactive({ old: '', password: '' });
let seq = 0;
const row = (c = { type: 'phone', label: '', value: '' }) => ({ id: ++seq, ...c }), rows = ref(session.me!.contacts.length ? session.me!.contacts.map(row) : [row()]);
async function save() {
  await api('PUT', '/me', { name: name.value, contacts: rows.value.filter(c => c.value.trim()).map(c => ({ type: c.type, label: c.type === 'other' ? c.label : '', value: c.value })) });
  await session.load(); ui.toast(tr('已保存'));
}
async function changePw() { const s = await getSub().catch(() => null); await api('PUT', '/me/password', { ...pw, endpoint: s?.endpoint }); pw.old = pw.password = ''; ui.toast(tr('密码已更新，其他装置已登出')); }
// 还有没同步的改动时先问，登出会清掉这台装置里的资料
const logout = async () => { const n = sync.left.length; if (n) ui.confirm(tr('还有 {n} 笔没有同步', { n }), tr('现在登出的话，这些改动会不见。'), tr('登出'), session.logout); else await session.logout(); };
</script>

<template>
  <TopBar :title="tr('我的资料')" back="/" />
  <div class="stack lg">
    <AvatarCard />
    <ActForm class="card" :action="save" :submit="tr('保存')">
      <label class="f">{{ tr('名字') }}<input v-model="name" required maxlength="40" autocomplete="name"></label>
      <div><h2>{{ tr('联络方式') }}</h2><p class="small mute">{{ tr('跟你同团的人看得到，也能存进自己的通讯录。') }}</p></div>
      <div class="stack">
        <div v-for="c in rows" :key="c.id" class="row" style="gap:8px;align-items:flex-start">
          <div class="grow" style="display:grid;gap:8px;grid-template-columns:minmax(104px,2fr) 3fr">
            <select v-model="c.type" class="t" :aria-label="tr('类型')"><option v-for="([t], k) in CT" :key="k" :value="k">{{ tr(t) }}</option></select>
            <input v-model="c.value" class="v" maxlength="200" :aria-label="tr('号码、ID 或网址')" :placeholder="tr('号码、ID 或网址')">
            <input v-if="c.type === 'other'" v-model="c.label" class="l" maxlength="30" :aria-label="tr('名称')" :placeholder="tr('名称，例如 Zalo')">
          </div>
          <button type="button" class="icon" :aria-label="tr('移除')" @click="rows = rows.filter(x => x !== c)"><Icon n="x" /></button>
        </div>
      </div>
      <div><button type="button" class="btn sm" @click="rows.push(row())">{{ tr('加一个联络方式') }}</button></div>
    </ActForm>
    <RouterLink v-if="session.me!.user.admin" class="card row" to="/admin" style="text-decoration:none;color:inherit"><div class="grow"><h2>{{ tr('站长设定') }}</h2><p class="small mute">{{ tr('重设密码、对外联络方式、改动记录。') }}</p></div><Icon n="people" /></RouterLink>
    <LangCard /><ClockCard /><section class="card stack"><h2>{{ tr('地图') }}</h2><MapPick /></section><ThemeCard /><PushCard /><SecurityCard />
    <ActForm class="card" :action="changePw">
      <h2>{{ tr('修改密码') }}</h2>
      <label class="f">{{ tr('目前的密码') }}<input v-model="pw.old" name="old" type="password" required autocomplete="current-password"></label>
      <label class="f">{{ tr('新密码（至少 8 个字符）') }}<input v-model="pw.password" name="password" type="password" required minlength="8" autocomplete="new-password"></label>
      <div><button class="btn">{{ tr('更新密码') }}</button></div>
    </ActForm>
    <div class="row between"><span class="mute small">{{ tr('登录账号：{login}', { login: session.me!.user.login }) }}</span><Btn class="bad" :action="logout">{{ tr('登出') }}</Btn></div>
    <div class="row between endrow"><span class="mute small">{{ tr('不再使用同行账了？账号删除后不能恢复。') }}</span><button type="button" class="btn bad" @click="ui.open(CloseDialog)">{{ tr('删除账号') }}</button></div>
    <InfoLinks />
  </div>
</template>
