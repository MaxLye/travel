import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { tr } from './i18n.ts';
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import { canPasskeyAt } from '../../shared/site.ts';
// Whether passkeys can be used; if not, noPasskey says why
export const canPasskey = canPasskeyAt(location) && window.isSecureContext && browserSupportsWebAuthn();
export const noPasskey = () => !canPasskeyAt(location) || !window.isSecureContext ? tr('Passkeys only work when this site is opened at a domain name over https.') : tr('This browser doesn’t support passkeys.');
async function ask<O, R>(fn: (o: { optionsJSON: O }) => Promise<R>, options: O): Promise<R> {
  try { return await fn({ optionsJSON: options }); } catch (x) {
    const e = x as Error & { code?: string }; if (e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || e.name === 'InvalidStateError') throw new Error(tr('This device already has a passkey.'));
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') throw new Error(tr('Cancelled, or it took too long.'));
    throw new Error(tr('This device can’t use passkeys.'));
  }
}
export const createKey = (options: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON> => ask(startRegistration, options);
export const useKey = (options: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON> => ask(startAuthentication, options);
export const deviceName = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? tr('Android phone') : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? tr('Windows PC') : tr('My device'); };
