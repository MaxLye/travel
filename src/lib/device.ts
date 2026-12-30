import { ref } from 'vue';
import { tr } from './i18n.ts';
// When the browser offers to install the app, keep the offer until the user asks for it
interface InstallEvent extends Event { prompt(): Promise<unknown>; userChoice: Promise<unknown> }
export const installEv = ref<InstallEvent | null>(null);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv.value = e as InstallEvent; });
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const getSub = async () => 'serviceWorker' in navigator && 'PushManager' in window ? (await navigator.serviceWorker.ready).pushManager.getSubscription() : null;
export async function subscribe(vapid: string) {
  const key = Uint8Array.from(atob(vapid.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0));
  try { return await Promise.race([(await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), new Promise<never>((_, no) => setTimeout(no, 20000))]); }
  catch { throw new Error(tr('This device can’t reach the notification service.')); }
}
