import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppConfig, isValidStellarWalletAddress } from './config.ts';

export type UserRole = 'ADMIN' | 'USER';
export type WalletAuthMethod = 'VEIL_CONNECT' | 'SEP10';

export interface AuthSession {
  publicKey: string;
  role: UserRole;
  authMethod?: WalletAuthMethod;
  walletNetwork?: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthSession;
}

export const SESSION_COOKIE_NAME = 'sv_session';

let previewClaimedAdminWallet: string | null = null;

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

export function isWalletAdmin(config: AppConfig, publicKey: string): boolean {
  if (config.adminWallets.length > 0) {
    return config.adminWallets.includes(publicKey);
  }
  return previewClaimedAdminWallet === publicKey;
}

export function canClaimPreviewAdmin(config: AppConfig): boolean {
  return config.adminWallets.length === 0 && previewClaimedAdminWallet === null;
}

export function claimPreviewAdmin(config: AppConfig, publicKey: string): boolean {
  if (config.adminWallets.length > 0) return false;
  if (previewClaimedAdminWallet !== null) return previewClaimedAdminWallet === publicKey;
  if (!isValidStellarWalletAddress(publicKey)) return false;
  previewClaimedAdminWallet = publicKey;
  return true;
}

export function signSessionToken(
  config: AppConfig,
  payload: Omit<AuthSession, 'iat' | 'exp'>
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: AuthSession = {
    ...payload,
    iat: nowSec,
    exp: nowSec + 12 * 60 * 60,
  };
  const headerSegment = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadSegment = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(signingInput)
    .digest();
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function verifySessionToken(config: AppConfig, token: string): AuthSession | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;
  const signingInput = `${headerSeg}.${payloadSeg}`;

  const expectedSig = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(signingInput)
    .digest();
  const providedSig = base64UrlDecode(sigSeg);

  if (expectedSig.length !== providedSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadSeg).toString('utf8')) as AuthSession;
    if (!parsed.publicKey || !isValidStellarWalletAddress(parsed.publicKey)) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      ...parsed,
      role: isWalletAdmin(config, parsed.publicKey) ? 'ADMIN' : 'USER',
    };
  } catch {
    return null;
  }
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https' || req.protocol === 'https';
  const maxAge = 12 * 60 * 60;
  const attributes = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    attributes.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attributes.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https' || req.protocol === 'https';
  const attributes = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    attributes.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attributes.join('; '));
}

export function isSafeCookieMutation(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'StepVault') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function createAuthMiddleware(config: AppConfig) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const cookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : '';
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    const token = cookieToken || bearerToken;
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Connect your Stellar wallet.' });
      return;
    }

    if (cookieToken && !bearerToken && !isSafeCookieMutation(req)) {
      res.status(403).json({ error: 'Cross-site request verification failed.' });
      return;
    }

    const session = verifySessionToken(config, token);
    if (!session) {
      res.status(401).json({ error: 'Session expired or invalid. Sign in again.' });
      return;
    }

    req.auth = session;
    next();
  };
}

export function createAdminMiddleware(
  onUnauthorizedAudit?: (wallet: string, path: string) => void
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.auth.role !== 'ADMIN') {
      if (onUnauthorizedAudit) {
        onUnauthorizedAudit(req.auth.publicKey, req.originalUrl);
      }
      res.status(403).json({
        error: 'Forbidden. Admin wallet authorization is required.',
      });
      return;
    }
    next();
  };
}

export function createSignedOAuthState(config: AppConfig, publicKey: string): string {
  const payload = JSON.stringify({
    pk: publicKey,
    n: crypto.randomBytes(8).toString('hex'),
    exp: Date.now() + 10 * 60 * 1000,
  });
  const encoded = base64UrlEncode(payload);
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', config.jwtSecret).update(encoded).digest()
  );
  return `${encoded}.${sig}`;
}

export function verifySignedOAuthState(config: AppConfig, state: string): string | null {
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', config.jwtSecret).update(encoded).digest();
  const provided = base64UrlDecode(sig);
  if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(encoded).toString('utf8')) as {
      pk: string;
      exp: number;
    };
    if (!parsed.pk || parsed.exp < Date.now() || !isValidStellarWalletAddress(parsed.pk)) {
      return null;
    }
    return parsed.pk;
  } catch {
    return null;
  }
}

export function createSignedChallengeNonce(config: AppConfig, publicKey: string): string {
  const randHex = crypto.randomBytes(12).toString('hex'); // 24 hex chars
  const expHex = Math.floor(Date.now() / 1000 + 300)
    .toString(16)
    .padStart(8, '0'); // 8 hex chars
  const macHex = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`sep10:${publicKey}:${randHex}:${expHex}`)
    .digest('hex')
    .slice(0, 32); // 32 hex chars
  return `${randHex}${expHex}${macHex}`; // 64 hex chars (<= 64-byte Stellar manageData limit)
}

export function verifySignedChallengeNonce(
  config: AppConfig,
  publicKey: string,
  nonceHex: string
): boolean {
  if (!/^[0-9a-f]{64}$/i.test(nonceHex)) return false;
  const randHex = nonceHex.slice(0, 24).toLowerCase();
  const expHex = nonceHex.slice(24, 32).toLowerCase();
  const providedMac = nonceHex.slice(32, 64).toLowerCase();
  const expSec = Number.parseInt(expHex, 16);
  if (!Number.isFinite(expSec) || expSec < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expectedMac = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`sep10:${publicKey}:${randHex}:${expHex}`)
    .digest('hex')
    .slice(0, 32);
  const a = Buffer.from(expectedMac, 'utf8');
  const b = Buffer.from(providedMac, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

