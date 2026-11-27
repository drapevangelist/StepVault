import { AppConfig } from './config.ts';
import { decryptSecret, encryptSecret } from './crypto.ts';
import type { ChallengeRecord, StepVaultStore } from './store.ts';

const GOOGLE_HEALTH_SCOPE = 'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly';
const GOOGLE_HEALTH_BASE = 'https://health.googleapis.com/v4';

export function buildGoogleHealthAuthUrl(config: AppConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleCallbackUrl,
    response_type: 'code',
    scope: GOOGLE_HEALTH_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export class AccountNotLinkedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountNotLinkedError';
  }
}

export async function handleGoogleHealthCallback(
  config: AppConfig,
  store: StepVaultStore,
  code: string,
  publicKey: string
): Promise<{ healthUserId: string }> {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: config.googleCallbackUrl,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google token exchange failed: ${errText}`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
  };

  if (!tokenData.access_token) {
    throw new Error('Google OAuth did not return an access token.');
  }

  const identityRes = await fetch(`${GOOGLE_HEALTH_BASE}/users/me/identity`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (identityRes.status === 400) {
    const errBody = await identityRes.text();
    if (errBody.includes('ACCOUNT_NOT_LINKED')) {
      store.updateUserHealthStatus(publicKey, {
        healthConnected: false,
        healthAccountLinked: false,
      });
      throw new AccountNotLinkedError(
        'Your Google account is not linked to Google Health yet. Open the Google Health app on your phone and link your account first.'
      );
    }
    throw new Error(`Google Health identity check failed: ${errBody}`);
  }

  if (!identityRes.ok) {
    const errBody = await identityRes.text();
    throw new Error(`Google Health identity check failed (${identityRes.status}): ${errBody}`);
  }

  const identity = (await identityRes.json()) as { userId?: string; id?: string };
  const healthUserId = identity.userId || identity.id || `gh-${publicKey.slice(0, 10)}`;

  if (tokenData.refresh_token) {
    const encrypted = encryptSecret(tokenData.refresh_token, config.tokenEncryptionKey);
    store.saveHealthToken({
      publicKey,
      encryptedRefreshToken: encrypted.encryptedRefreshToken,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      scope: tokenData.scope || GOOGLE_HEALTH_SCOPE,
      updatedAt: Date.now(),
    });
  }

  store.updateUserHealthStatus(publicKey, {
    healthConnected: true,
    healthAccountLinked: true,
    healthUserId,
  });

  return { healthUserId };
}

async function refreshGoogleAccessToken(
  config: AppConfig,
  encryptedRefreshToken: string,
  iv: string,
  authTag: string
): Promise<string> {
  const refreshToken = decryptSecret(
    encryptedRefreshToken,
    iv,
    authTag,
    config.tokenEncryptionKey
  );

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Unable to refresh Google Health access token: ${text}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Google OAuth refresh did not return an access token.');
  }
  return data.access_token;
}

function toCivilDate(tsSec: number): { year: number; month: number; day: number; iso: string } {
  const d = new Date(tsSec * 1000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, iso };
}

export async function syncUserStepsFromGoogleHealth(
  config: AppConfig,
  store: StepVaultStore,
  publicKey: string,
  challenge: ChallengeRecord
): Promise<{ syncedDays: number; flaggedDays: number }> {
  if (challenge.status !== 'ACTIVE' && challenge.status !== 'IN_REVIEW') {
    throw new Error(
      `Step sync is only permitted during ACTIVE or the 1-day IN_REVIEW window (current phase: ${challenge.status}).`
    );
  }

  const tokenRecord = store.getHealthToken(publicKey);
  if (!tokenRecord) {
    throw new Error('Google Health is not connected for this wallet.');
  }

  if (!config.googleHealthConfigured) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured.');
  }

  const accessToken = await refreshGoogleAccessToken(
    config,
    tokenRecord.encryptedRefreshToken,
    tokenRecord.iv,
    tokenRecord.authTag
  );

  const startDate = toCivilDate(challenge.startTimestamp);
  const endTs = Math.min(Math.floor(Date.now() / 1000), challenge.endTimestamp);
  const endDate = toCivilDate(Math.max(challenge.startTimestamp, endTs));

  const rollupRes = await fetch(
    `${GOOGLE_HEALTH_BASE}/users/me/dataTypes/steps/dataPoints:dailyRollUp`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: {
          start: { year: startDate.year, month: startDate.month, day: startDate.day },
          end: { year: endDate.year, month: endDate.month, day: endDate.day },
        },
      }),
    }
  );

  if (!rollupRes.ok) {
    const errText = await rollupRes.text();
    throw new Error(`Google Health dailyRollUp failed (${rollupRes.status}): ${errText}`);
  }

  const rollupJson = (await rollupRes.json()) as {
    rollupDataPoints?: Array<{
      date?: { year: number; month: number; day: number };
      steps?: { countSum?: number };
      countSum?: number;
    }>;
  };

  // Optional raw dataPoints inspection for suspicious manual entries or abnormal bursts
  const suspiciousDates = new Map<string, string>();
  try {
    const rawRes = await fetch(
      `${GOOGLE_HEALTH_BASE}/users/me/dataTypes/steps/dataPoints?pageSize=200`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (rawRes.ok) {
      const rawJson = (await rawRes.json()) as {
        dataPoints?: Array<{
          steps?: { count?: number; interval?: { startTime?: string } };
          dataOrigin?: { recordingMethod?: string };
        }>;
      };
      for (const pt of rawJson.dataPoints || []) {
        const count = Number(pt.steps?.count || 0);
        const startTime = pt.steps?.interval?.startTime;
        const dateStr = startTime ? startTime.slice(0, 10) : '';
        if (!dateStr) continue;
        if (pt.dataOrigin?.recordingMethod === 'MANUAL') {
          suspiciousDates.set(dateStr, 'Manual step entry detected in Google Health raw stream');
        } else if (count > 35000) {
          suspiciousDates.set(dateStr, `Abnormal single-burst step spike (${count.toLocaleString()} steps)`);
        }
      }
    }
  } catch {
    // Raw anomaly check is supplementary; dailyRollUp remains authoritative
  }

  let syncedDays = 0;
  let flaggedDays = 0;

  for (const item of rollupJson.rollupDataPoints || []) {
    if (!item.date) continue;
    const dateStr = `${item.date.year}-${String(item.date.month).padStart(2, '0')}-${String(
      item.date.day
    ).padStart(2, '0')}`;
    const steps = Math.round(Number(item.steps?.countSum ?? item.countSum ?? 0));
    const flagReason =
      suspiciousDates.get(dateStr) ||
      (steps > 35000 ? `Daily rollup exceeded 35,000 steps (${steps.toLocaleString()})` : null);

    store.upsertDailyStep({
      challengeId: challenge.id,
      publicKey,
      dateStr,
      steps,
      flagReason,
    });
    syncedDays += 1;
    if (flagReason) flaggedDays += 1;
  }

  store.updateUserHealthStatus(publicKey, { lastSyncedAt: Date.now() });
  return { syncedDays, flaggedDays };
}
