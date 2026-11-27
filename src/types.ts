export type ChallengeStatus = 'OPEN' | 'ACTIVE' | 'IN_REVIEW' | 'SETTLED' | 'CANCELLED';

export interface PublicEnvironmentStatus {
  stellarNetwork: string;
  stellarRpcUrl: string;
  stellarNetworkPassphrase: string;
  horizonUrl: string;
  oraclePublicKey: string;
  oracleMode: 'configured' | 'preview';
  sorobanContractId: string | null;
  veilAppId: string | null;
  adminWalletsCount: number;
  canClaimPreviewAdmin: boolean;
  googleHealthConfigured: boolean;
  googleCallbackUrl: string;
}

export interface SorobanHealth {
  healthy: boolean;
  network: string;
  rpcUrl: string;
  latestLedger: number | null;
  protocolVersion: number | null;
  checkedAtIso: string;
  error?: string;
}

export interface AccountBalance {
  publicKey: string;
  funded: boolean;
  xlmBalance: string;
  sequence: string | null;
}

export interface WalletUser {
  publicKey: string;
  role: 'ADMIN' | 'USER';
  nickname: string;
  authMethod?: 'VEIL_CONNECT' | 'SEP10';
  walletNetwork?: string;
}

export interface HealthConnectionStatus {
  connected: boolean;
  healthAccountLinked: boolean;
  lastSyncedAt: number | null;
  googleConfigured: boolean;
  callbackUrl: string;
}

export interface Challenge {
  id: string;
  title: string;
  createdBy: string;
  stakeAmountUsdc: number;
  durationDays: number;
  dailyStepTarget: number;
  startTimestamp: number;
  endTimestamp: number;
  reviewEndTimestamp: number;
  status: ChallengeStatus;
  participantCount: number;
  totalStakedUsdc: number;
  attestationHash: string;
}

export interface Participant {
  id: string;
  challengeId: string;
  publicKey: string;
  joinedAt: number;
  daysCompleted: number;
  payoutUsdc: number;
  claimed: boolean;
}

export interface LeaderboardEntry {
  id: string;
  displayName: string;
  maskedWallet: string;
  isSelf: boolean;
  daysCompleted: number;
  durationDays: number;
  payoutUsdc: number;
  claimed: boolean;
}

export interface DailyStep {
  id: string;
  challengeId: string;
  publicKey: string;
  dateStr: string;
  steps: number;
  source: 'GOOGLE_HEALTH_API';
  isFlagged: boolean;
  verificationStatus: 'VERIFIED' | 'FLAGGED' | 'REJECTED';
  syncedAt: number;
}

export interface FraudFlag {
  id: string;
  publicKey: string;
  challengeId: string;
  dateStr: string;
  steps: number;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy: string | null;
  reviewedAt: number | null;
}

export interface PrivateUserAdminView {
  publicKey: string;
  nickname: string;
  privateEmail: string | null;
  healthConnected: boolean;
  healthAccountLinked: boolean;
  healthUserId: string | null;
  lastSyncedAt: number | null;
  riskScore: number;
  createdAt: number;
}

export interface AdminAuditLog {
  id: string;
  adminWallet: string;
  action: string;
  targetId: string;
  metadata: string;
  timestamp: number;
}
