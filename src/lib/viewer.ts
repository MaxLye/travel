// Large view. Thumbnails everywhere open the same dialog (PhotosDialog) through useViewer, so people can swipe to the next one without closing it
import { onBeforeUnmount, ref } from 'vue';
import PhotosDialog from '../dialogs/PhotosDialog.vue';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import { when } from './format.ts';
import { tr } from './i18n.ts';
import type { Photo } from '../../shared/types.ts';
import type { useVeil } from './veil.ts';
// One picture. name is the file name for downloads, without it there is no download (photos not sent yet, avatars); id is the chat message; remove says whether it can be removed and what the button says
export interface Shot { key: string; url: string; title: string; alt?: string; sub?: string; name?: string; id?: number; flagged?: boolean; w?: number | null; h?: number | null; remove?: { text: string; run: () => unknown } }
// More to load at an end: side says which one (-1 the start, 1 the end)
export interface More { side: -1 | 1; has: () => boolean; load: () => unknown }
export interface ViewerOptions { go?: (x: Shot) => unknown; more?: More; veil?: Pick<ReturnType<typeof useVeil>, 'veiled' | 'show'> }
// list is a function, so photos added or deleted while viewing are picked up. If the thumbnails go away (the expense was deleted, for example), the large view closes too
export function useViewer(list: () => Shot[], options: ViewerOptions = {}) {
  const ui = useUi(), here = ref(true); onBeforeUnmount(() => { here.value = false; });
  return (key: string) => ui.open(PhotosDialog, { list: () => here.value ? list() : [], start: key, ...options });
}
// A chat photo in the chat, the pins or the album
export const chatShot = (m: Pick<Photo, 'id' | 'sender_id' | 'sender_name' | 'at' | 'w' | 'h'> & { flagged?: boolean | number }): Shot & { name: string } => ({ key: 'm' + m.id, id: m.id, flagged: !!m.flagged, url: `/api/image/${m.id}`, w: m.w, h: m.h, title: tr('Photo from {name}', { name: useSession().nick(m.sender_id, m.sender_name) }), sub: when(m.at), name: `${tr('Photo')}-${m.id}` });
