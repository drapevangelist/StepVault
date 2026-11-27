import { Keypair, StrKey, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  requestSep10Challenge,
  verifySep10Signature,
  verifyVeilConnectSession,
} from './api';
import type { WalletUser } from '../types';

export const VEIL_CONNECT_SCRIPT_URL = 'https://app.useveilapp.xyz/connect.js';

export interface VeilConnectError extends Error {
  code?: 'blocked' | 'cancelled' | 'refused' | 'config' | string;
}

export interface VeilInvokeArg {
  type:
    | 'address'
    | 'bool'
    | 'u32'
    | 'i32'
    | 'u64'
    | 'i64'
    | 'u128'
    | 'i128'
    | 'string'
    | 'symbol'
    | 'bytes';
  value: string | number | boolean;
}

export interface VeilClient {
  connect: () => Promise<{ ok?: boolean; address: string; network: string }>;
  pay: (payment: {
    to: string;
    amount: string;
    asset?: 'USDC' | 'XLM';
    reference: string;
  }) => Promise<{
    hash: string;
    reference: string;
    network: string;
    from: string;
    memo: string | null;
  }>;
  invoke: (call: {
    contract: string;
    method: string;
    args?: VeilInvokeArg[];
  }) => Promise<{
    hash: string;
    network: string;
    contract: string;
    method: string;
    signer: string;
    from: string;
    result: string | null;
  }>;
  addMoney: () => Promise<{ type: string }>;
  cashOut: () => Promise<{ type: string }>;
}

interface VeilConnectGlobal {
  init: (options: { app: string }) => VeilClient;
  origin?: string;
}

declare global {
  interface Window {
    VeilConnect?: VeilConnectGlobal;
  }
}

let scriptLoadPromise: Promise<VeilConnectGlobal> | null = null;

export function getVeilConnectSync(): VeilConnectGlobal | null {
  if (typeof window !== 'undefined' && window.VeilConnect) {
    return window.VeilConnect;
  }
  return null;
}

export async function ensureVeilConnectLoaded(): Promise<VeilConnectGlobal> {
  const existing = getVeilConnectSync();
  if (existing) return existing;

  if (typeof document === 'undefined') {
    throw new Error('Veil Connect is only available in a browser environment.');
  }

  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise<VeilConnectGlobal>((resolve, reject) => {
      const prior = document.querySelector<HTMLScriptElement>(
        `script[src="${VEIL_CONNECT_SCRIPT_URL}"]`
      );
      if (prior && window.VeilConnect) {
        resolve(window.VeilConnect);
        return;
      }

      const script = prior || document.createElement('script');
      if (!prior) {
        script.src = VEIL_CONNECT_SCRIPT_URL;
        script.async = true;
      }

      const handleLoad = () => {
        if (window.VeilConnect) {
          resolve(window.VeilConnect);
        } else {
          scriptLoadPromise = null;
          reject(new Error('Veil Connect script loaded without initializing VeilConnect.'));
        }
      };

      const handleError = () => {
        scriptLoadPromise = null;
        reject(new Error('Unable to load Veil Connect SDK from app.useveilapp.xyz.'));
      };

      script.addEventListener('load', handleLoad, { once: true });
      script.addEventListener('error', handleError, { once: true });

      if (!prior) {
        document.head.appendChild(script);
      }
    });
  }

  return scriptLoadPromise;
}

export function formatVeilError(err: unknown): string {
  const veilErr = err as VeilConnectError | undefined;
  if (veilErr?.code === 'blocked') {
    return 'Browser blocked the Veil popup window. Allow popups for this site and click Connect again.';
  }
  if (veilErr?.code === 'cancelled') {
    return 'Veil Connect window was closed before completing passkey sign-in.';
  }
  if (veilErr?.code === 'refused') {
    return veilErr.message || 'Veil refused the request for this app ID or browser origin.';
  }
  if (veilErr?.code === 'config') {
    return veilErr.message || 'Enter a valid registered Veil App ID.';
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Unable to connect with Veil Connect.';
}

export async function connectWithVeil(appId: string): Promise<WalletUser> {
  const trimmedAppId = appId.trim();
  if (!trimmedAppId) {
    throw new Error('Provide your Veil Connect App ID (set VEIL_APP_ID or enter it below).');
  }

  // Prefer already-loaded script synchronously to preserve click gesture for window.open
  const veilSdk = getVeilConnectSync() ?? (await ensureVeilConnectLoaded());
  const veil = veilSdk.init({ app: trimmedAppId });

  const { address, network } = await veil.connect();
  if (!address || !StrKey.isValidContract(address)) {
    throw new Error('Veil Connect did not return a valid Stellar C... smart wallet address.');
  }

  const verified = await verifyVeilConnectSession(address, network || 'testnet');
  return verified.user;
}

export async function openVeilAddMoney(appId: string): Promise<void> {
  const veilSdk = getVeilConnectSync() ?? (await ensureVeilConnectLoaded());
  const veil = veilSdk.init({ app: appId.trim() });
  await veil.addMoney();
}

export async function openVeilCashOut(appId: string): Promise<void> {
  const veilSdk = getVeilConnectSync() ?? (await ensureVeilConnectLoaded());
  const veil = veilSdk.init({ app: appId.trim() });
  await veil.cashOut();
}

export function generateTestnetKeypair(): { publicKey: string; secretKey: string } {
  const kp = Keypair.random();
  return {
    publicKey: kp.publicKey(),
    secretKey: kp.secret(),
  };
}

export async function fundWithFriendbot(publicKey: string): Promise<void> {
  if (!StrKey.isValidEd25519PublicKey(publicKey)) {
    throw new Error('Invalid Stellar G... public key.');
  }
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(body || `Friendbot returned HTTP ${res.status}`);
  }
}

export async function connectWithTestnetKeypair(secretKeyInput: string): Promise<WalletUser> {
  const trimmed = secretKeyInput.trim();
  if (!StrKey.isValidEd25519SecretSeed(trimmed)) {
    throw new Error('Enter a valid Stellar Testnet S... secret key.');
  }
  const keypair = Keypair.fromSecret(trimmed);
  const publicKey = keypair.publicKey();
  const challenge = await requestSep10Challenge(publicKey);

  const tx = TransactionBuilder.fromXDR(
    challenge.challengeXdr,
    challenge.networkPassphrase
  ) as Transaction;
  tx.sign(keypair);

  const result = await verifySep10Signature(tx.toXDR());
  return result.user;
}
