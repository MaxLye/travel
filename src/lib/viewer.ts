// 看大图。每个地方的小图都用 useViewer 打开同一个画面（PhotosDialog），才能直接左右滑到下一张，不用关掉再点
import { onBeforeUnmount, ref } from 'vue';
import PhotosDialog from '../dialogs/PhotosDialog.vue';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import { when } from './format.ts';
import { tr } from './i18n.ts';
import type { Photo } from '../../shared/types.ts';
import type { useVeil } from './veil.ts';
// 一张图。name 是下载的档名，没有就不给下载（还没送出的照片、头像）；id 是聊天讯息的编号；remove 是能不能移除、按钮写什么
export interface Shot { key: string; url: string; title: string; alt?: string; sub?: string; name?: string; id?: number; flagged?: boolean; w?: number | null; h?: number | null; remove?: { text: string; run: () => unknown } }
// 滑到底还有没载入的：side 是哪一头（-1 前面、1 后面）
export interface More { side: -1 | 1; has: () => boolean; load: () => unknown }
export interface ViewerOptions { go?: (x: Shot) => unknown; more?: More; veil?: Pick<ReturnType<typeof useVeil>, 'veiled' | 'show'> }
// list 是函式，看的时候有人加照片或删照片都会跟着变。小图那边收掉了（例如账目被删除），看图画面也一起关
export function useViewer(list: () => Shot[], options: ViewerOptions = {}) {
  const ui = useUi(), here = ref(true); onBeforeUnmount(() => { here.value = false; });
  return (key: string) => ui.open(PhotosDialog, { list: () => here.value ? list() : [], start: key, ...options });
}
// 聊天室、钉选、相簿里的一张聊天图片
export const chatShot = (m: Pick<Photo, 'id' | 'sender_id' | 'sender_name' | 'at' | 'w' | 'h'> & { flagged?: boolean | number }): Shot & { name: string } => ({ key: 'm' + m.id, id: m.id, flagged: !!m.flagged, url: `/api/image/${m.id}`, w: m.w, h: m.h, title: tr('{name} 传的图片', { name: useSession().nick(m.sender_id, m.sender_name) }), sub: when(m.at), name: `${tr('图片')}-${m.id}` });
