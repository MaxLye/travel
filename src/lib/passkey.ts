import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { tr } from './i18n.ts';
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import { canPasskeyAt } from '../../shared/site.ts';
// 能不能用 passkey；不能的话 noPasskey 说明原因
export const canPasskey = canPasskeyAt(location) && window.isSecureContext && browserSupportsWebAuthn();
export const noPasskey = () => !canPasskeyAt(location) || !window.isSecureContext ? tr('要用网域和 https 打开这个网站，才能用 passkey。') : tr('这个浏览器不支援 passkey。');
async function ask<O, R>(fn: (o: { optionsJSON: O }) => Promise<R>, options: O): Promise<R> {
  try { return await fn({ optionsJSON: options }); } catch (x) {
    const e = x as Error & { code?: string }; if (e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || e.name === 'InvalidStateError') throw new Error(tr('这台装置已经登记过 passkey'));
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') throw new Error(tr('已取消，或等太久没有完成验证'));
    throw new Error(tr('这台装置无法使用 passkey'));
  }
}
export const createKey = (options: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON> => ask(startRegistration, options);
export const useKey = (options: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON> => ask(startAuthentication, options);
export const deviceName = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? tr('Android 手机') : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? tr('Windows 电脑') : tr('我的装置'); };
