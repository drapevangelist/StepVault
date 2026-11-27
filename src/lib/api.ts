import type {
  AccountBalance,
  AdminAuditLog,
  Challenge,
  DailyStep,
  FraudFlag,
  HealthConnectionStatus,
  LeaderboardEntry,
  Participant,
  PrivateUserAdminView,
  PublicEnvironmentStatus,
  SorobanHealth,
  WalletUser,
} from '../types';

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'StepVault');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string'
        ? payload.error
        : `Request failed (${response.status}) for ${url}`
    );
  }
  return payload as T;
}

export async function fetchStatus(refresh = false): Promise<{
  env: PublicEnvironmentStatus;
  soroban: SorobanHealth;
}> {
  return apiRequest(`/api/status${refresh ? '?refresh=1' : ''}`);
}

export async function fetchAccountBalance(publicKey: string): Promise<AccountBalance> {
  return apiRequest(`/api/stellar/account/${encodeURIComponent(publicKey)}`);
}

export async function verifyVeilConnectSession(
  address: string,
  network: string
): Promise<{ user: WalletUser }> {
  return apiRequest('/api/auth/veil', {
    method: 'POST',
    body: JSON.stringify({ address, network }),
  });
}

export async function requestSep10Challenge(publicKey: string): Promise<{
  nonce: string;
  challengeXdr: string;
  expiresAt: number;
  networkPassphrase: string;
}> {
  return apiRequest('/api/auth/challenge', {
    method: 'POST',
    body: JSON.stringify({ publicKey }),
  });
}

export async function verifySep10Signature(signedXdr: string): Promise<{ user: WalletUser }> {
  return apiRequest('/api/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ signedXdr }),
  });
}

export async function logoutSession(): Promise<void> {
  await apiRequest('/api/auth/logout', { method: 'POST' });
}

export async function fetchCurrentUser(): Promise<{
  user: WalletUser;
  participations: Participant[];
}> {
  return apiRequest('/api/auth/me');
}

export async function claimPreviewAdmin(): Promise<{ role: 'ADMIN' }> {
  return apiRequest('/api/auth/claim-preview-admin', { method: 'POST' });
}

export async function fetchHealthStatus(): Promise<HealthConnectionStatus> {
  return apiRequest('/api/user/health/status');
}

export async function fetchGoogleConnectUrl(): Promise<{ url: string; callbackUrl: string }> {
  return apiRequest('/api/health/google/connect');
}

export async function disconnectGoogleHealth(): Promise<void> {
  await apiRequest('/api/user/health/disconnect', { method: 'DELETE' });
}

export async function syncChallengeSteps(challengeId: string): Promise<{
  syncedDays: number;
  flaggedDays: number;
  dailySteps: DailyStep[];
  participations: Participant[];
}> {
  return apiRequest(`/api/user/challenges/${encodeURIComponent(challengeId)}/sync`, {
    method: 'POST',
  });
}

export async function fetchChallenges(): Promise<{ challenges: Challenge[] }> {
  return apiRequest('/api/challenges');
}

export async function fetchChallengeDetail(challengeId: string): Promise<{
  challenge: Challenge;
  leaderboard: LeaderboardEntry[];
}> {
  return apiRequest(`/api/challenges/${encodeURIComponent(challengeId)}`);
}

export async function fetchUserChallengeSteps(
  challengeId: string
): Promise<{ dailySteps: DailyStep[] }> {
  return apiRequest(`/api/user/challenges/${encodeURIComponent(challengeId)}/steps`);
}

export async function createChallengePool(payload: {
  title: string;
  dailyStepTarget: number;
  durationDays: number;
  stakeAmountUsdc: number;
  startMode: 'immediate' | 'scheduled_tomorrow';
}): Promise<{
  challenge: Challenge;
  challenges: Challenge[];
  participations: Participant[];
}> {
  return apiRequest('/api/challenges', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function joinChallengePool(challengeId: string): Promise<{
  participant: Participant;
  challenges: Challenge[];
  participations: Participant[];
}> {
  return apiRequest(`/api/challenges/${encodeURIComponent(challengeId)}/join`, {
    method: 'POST',
  });
}

export async function claimChallengePayout(challengeId: string): Promise<{
  participant: Participant;
  participations: Participant[];
}> {
  return apiRequest(`/api/challenges/${encodeURIComponent(challengeId)}/claim`, {
    method: 'POST',
  });
}

export async function fetchAdminOverview(): Promise<{
  challenges: Challenge[];
  fraudFlags: FraudFlag[];
  users: PrivateUserAdminView[];
  auditLogs: AdminAuditLog[];
}> {
  return apiRequest('/api/admin/overview');
}

export async function reviewFraudFlagApi(
  flagId: string,
  decision: 'APPROVED' | 'REJECTED'
): Promise<{
  flag: FraudFlag;
  fraudFlags: FraudFlag[];
  auditLogs: AdminAuditLog[];
}> {
  return apiRequest(`/api/admin/fraud-flags/${encodeURIComponent(flagId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ decision }),
  });
}

export async function settleChallengeApi(challengeId: string): Promise<{
  challenge: Challenge;
  challenges: Challenge[];
  auditLogs: AdminAuditLog[];
}> {
  return apiRequest(`/api/admin/challenges/${encodeURIComponent(challengeId)}/settle`, {
    method: 'POST',
  });
}
