import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createAttestationHash } from './stellar.ts';

export type ChallengeStatus = 'OPEN' | 'ACTIVE' | 'IN_REVIEW' | 'SETTLED' | 'CANCELLED';

export interface AuthChallengeRecord {
  id: string;
  publicKey: string;
  nonce: string;
  expiresAt: number;
  used: boolean;
}

export interface UserPrivateRecord {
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

export interface UserHealthTokenRecord {
  publicKey: string;
  encryptedRefreshToken: string;
  iv: string;
  authTag: string;
  scope: string;
  updatedAt: number;
}

export interface ChallengeRecord {
  id: string;
  title: string;
  createdBy: string;
  stakeAmountUsdc: number;
  durationDays: number; // strictly 5..30
  dailyStepTarget: number; // strictly 3000..10000
  startTimestamp: number; // unix seconds
  endTimestamp: number; // startTimestamp + durationDays * 86400
  reviewEndTimestamp: number; // endTimestamp + 86400 (1-day mandatory review window)
  status: ChallengeStatus;
  participantCount: number;
  totalStakedUsdc: number;
  attestationHash: string;
}

export interface ParticipantRecord {
  id: string;
  challengeId: string;
  publicKey: string;
  joinedAt: number;
  daysCompleted: number;
  payoutUsdc: number;
  claimed: boolean;
}

export interface DailyStepRecord {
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

export interface FraudFlagRecord {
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

export interface AdminAuditLogRecord {
  id: string;
  adminWallet: string;
  action: string;
  targetId: string;
  metadata: string;
  timestamp: number;
}

interface StoreState {
  auth_challenges: AuthChallengeRecord[];
  users_private: UserPrivateRecord[];
  user_health_tokens: UserHealthTokenRecord[];
  challenges: ChallengeRecord[];
  participants: ParticipantRecord[];
  daily_steps: DailyStepRecord[];
  fraud_flags: FraudFlagRecord[];
  admin_audit_logs: AdminAuditLogRecord[];
}

const DATA_DIR =
  process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? path.join(os.tmpdir(), 'stepvault-data')
    : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'stepvault-store.json');
const ONE_DAY_SEC = 86400;

function createInitialSeed(): StoreState {
  const nowSec = Math.floor(Date.now() / 1000);
  const walletA = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7';
  const walletB = 'GB7TAYRUZGE6TVT7NHP5SMIZRNQA6PLM423EYISAOAP3MKYIQMVYP2JO';
  const walletC = 'GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37';

  // 1. OPEN challenge (starts in 2 days)
  const openStart = nowSec + 2 * ONE_DAY_SEC;
  const openEnd = openStart + 14 * ONE_DAY_SEC;
  // 2. ACTIVE challenge (started 4 days ago, 10-day block)
  const activeStart = nowSec - 4 * ONE_DAY_SEC;
  const activeEnd = activeStart + 10 * ONE_DAY_SEC;
  // 3. IN_REVIEW challenge (ended 6 hours ago, 18h left in 24h mandatory review window)
  const reviewEndStart = nowSec - 7 * ONE_DAY_SEC - 6 * 3600;
  const reviewEnd = reviewEndStart + 7 * ONE_DAY_SEC;
  // 4. IN_REVIEW challenge ready to settle (ended 26 hours ago, review window elapsed!)
  const readyStart = nowSec - 5 * ONE_DAY_SEC - 26 * 3600;
  const readyEnd = readyStart + 5 * ONE_DAY_SEC;

  const challenges: ChallengeRecord[] = [
    {
      id: 'pool-active-8k',
      title: '10-Day Consistency Sprint — 8,000 Steps/Day',
      createdBy: walletA,
      stakeAmountUsdc: 50,
      durationDays: 10,
      dailyStepTarget: 8000,
      startTimestamp: activeStart,
      endTimestamp: activeEnd,
      reviewEndTimestamp: activeEnd + ONE_DAY_SEC,
      status: 'ACTIVE',
      participantCount: 3,
      totalStakedUsdc: 150,
      attestationHash: createAttestationHash({ id: 'pool-active-8k', target: 8000, days: 10 }),
    },
    {
      id: 'pool-open-10k',
      title: '14-Day Executive 10K Accountability Pool',
      createdBy: walletA,
      stakeAmountUsdc: 100,
      durationDays: 14,
      dailyStepTarget: 10000,
      startTimestamp: openStart,
      endTimestamp: openEnd,
      reviewEndTimestamp: openEnd + ONE_DAY_SEC,
      status: 'OPEN',
      participantCount: 2,
      totalStakedUsdc: 200,
      attestationHash: createAttestationHash({ id: 'pool-open-10k', target: 10000, days: 14 }),
    },
    {
      id: 'pool-review-7k',
      title: '7-Day Recovery Habit — 7,000 Steps/Day',
      createdBy: walletB,
      stakeAmountUsdc: 40,
      durationDays: 7,
      dailyStepTarget: 7000,
      startTimestamp: reviewEndStart,
      endTimestamp: reviewEnd,
      reviewEndTimestamp: reviewEnd + ONE_DAY_SEC,
      status: 'IN_REVIEW',
      participantCount: 3,
      totalStakedUsdc: 120,
      attestationHash: createAttestationHash({ id: 'pool-review-7k', target: 7000, days: 7 }),
    },
    {
      id: 'pool-ready-5k',
      title: '5-Day Morning Walk — 5,000 Steps/Day',
      createdBy: walletA,
      stakeAmountUsdc: 25,
      durationDays: 5,
      dailyStepTarget: 5000,
      startTimestamp: readyStart,
      endTimestamp: readyEnd,
      reviewEndTimestamp: readyEnd + ONE_DAY_SEC,
      status: 'IN_REVIEW',
      participantCount: 2,
      totalStakedUsdc: 50,
      attestationHash: createAttestationHash({ id: 'pool-ready-5k', target: 5000, days: 5 }),
    },
  ];

  const users_private: UserPrivateRecord[] = [
    {
      publicKey: walletA,
      nickname: 'Maya R.',
      privateEmail: 'maya.runner@example.com',
      healthConnected: true,
      healthAccountLinked: true,
      healthUserId: 'gh-maya-418',
      lastSyncedAt: nowSec * 1000 - 3600_000,
      riskScore: 4,
      createdAt: nowSec * 1000 - 15 * ONE_DAY_SEC * 1000,
    },
    {
      publicKey: walletB,
      nickname: 'Devon K.',
      privateEmail: 'devon.k@example.com',
      healthConnected: true,
      healthAccountLinked: true,
      healthUserId: 'gh-devon-209',
      lastSyncedAt: nowSec * 1000 - 7200_000,
      riskScore: 12,
      createdAt: nowSec * 1000 - 14 * ONE_DAY_SEC * 1000,
    },
    {
      publicKey: walletC,
      nickname: 'Jordan T.',
      privateEmail: 'jordan.t@example.com',
      healthConnected: true,
      healthAccountLinked: true,
      healthUserId: 'gh-jordan-911',
      lastSyncedAt: nowSec * 1000 - 5400_000,
      riskScore: 68,
      createdAt: nowSec * 1000 - 10 * ONE_DAY_SEC * 1000,
    },
  ];

  const participants: ParticipantRecord[] = [
    {
      id: 'part-a-active',
      challengeId: 'pool-active-8k',
      publicKey: walletA,
      joinedAt: activeStart - 3600,
      daysCompleted: 4,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-b-active',
      challengeId: 'pool-active-8k',
      publicKey: walletB,
      joinedAt: activeStart - 1800,
      daysCompleted: 3,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-c-active',
      challengeId: 'pool-active-8k',
      publicKey: walletC,
      joinedAt: activeStart - 900,
      daysCompleted: 2,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-a-open',
      challengeId: 'pool-open-10k',
      publicKey: walletA,
      joinedAt: nowSec - 7200,
      daysCompleted: 0,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-b-open',
      challengeId: 'pool-open-10k',
      publicKey: walletB,
      joinedAt: nowSec - 3600,
      daysCompleted: 0,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-a-rev',
      challengeId: 'pool-review-7k',
      publicKey: walletA,
      joinedAt: reviewEndStart - 3600,
      daysCompleted: 7,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-b-rev',
      challengeId: 'pool-review-7k',
      publicKey: walletB,
      joinedAt: reviewEndStart - 1800,
      daysCompleted: 7,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-c-rev',
      challengeId: 'pool-review-7k',
      publicKey: walletC,
      joinedAt: reviewEndStart - 900,
      daysCompleted: 5,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-a-ready',
      challengeId: 'pool-ready-5k',
      publicKey: walletA,
      joinedAt: readyStart - 3600,
      daysCompleted: 5,
      payoutUsdc: 0,
      claimed: false,
    },
    {
      id: 'part-b-ready',
      challengeId: 'pool-ready-5k',
      publicKey: walletB,
      joinedAt: readyStart - 1800,
      daysCompleted: 3,
      payoutUsdc: 0,
      claimed: false,
    },
  ];

  const todayDate = new Date().toISOString().slice(0, 10);
  const yesterdayDate = new Date(Date.now() - ONE_DAY_SEC * 1000).toISOString().slice(0, 10);

  const daily_steps: DailyStepRecord[] = [
    {
      id: 'step-1',
      challengeId: 'pool-review-7k',
      publicKey: walletC,
      dateStr: yesterdayDate,
      steps: 42150,
      source: 'GOOGLE_HEALTH_API',
      isFlagged: true,
      verificationStatus: 'FLAGGED',
      syncedAt: nowSec * 1000 - 3600_000,
    },
    {
      id: 'step-2',
      challengeId: 'pool-active-8k',
      publicKey: walletA,
      dateStr: todayDate,
      steps: 9420,
      source: 'GOOGLE_HEALTH_API',
      isFlagged: false,
      verificationStatus: 'VERIFIED',
      syncedAt: nowSec * 1000 - 1800_000,
    },
  ];

  const fraud_flags: FraudFlagRecord[] = [
    {
      id: 'flag-review-1',
      publicKey: walletC,
      challengeId: 'pool-review-7k',
      dateStr: yesterdayDate,
      steps: 42150,
      reason: 'Abnormal single-burst spike (42,150 steps) with manual data origin',
      status: 'PENDING',
      reviewedBy: null,
      reviewedAt: null,
    },
  ];

  const admin_audit_logs: AdminAuditLogRecord[] = [
    {
      id: 'audit-seed-1',
      adminWallet: walletA,
      action: 'CREATE_CHALLENGE',
      targetId: 'pool-active-8k',
      metadata: '10d · 8,000 steps/day · 50 USDC',
      timestamp: activeStart - 3600,
    },
  ];

  return {
    auth_challenges: [],
    users_private,
    user_health_tokens: [],
    challenges,
    participants,
    daily_steps,
    fraud_flags,
    admin_audit_logs,
  };
}

export class StepVaultStore {
  private state: StoreState;

  constructor() {
    this.state = this.load();
  }

  private load(): StoreState {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as StoreState;
        if (parsed && Array.isArray(parsed.challenges) && Array.isArray(parsed.participants)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to seed
    }
    const seed = createInitialSeed();
    this.persist(seed);
    return seed;
  }

  private persist(nextState: StoreState = this.state): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tempPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(nextState, null, 2), 'utf8');
      fs.renameSync(tempPath, STORE_PATH);
    } catch {
      // Keep memory state active
    }
  }

  // Automatic 4-Phase Challenge Lifecycle evaluation
  syncChallengePhases(): void {
    const nowSec = Math.floor(Date.now() / 1000);
    let mutated = false;
    for (const ch of this.state.challenges) {
      if (ch.status === 'SETTLED' || ch.status === 'CANCELLED') continue;
      if (nowSec < ch.startTimestamp) {
        if (ch.status !== 'OPEN') {
          ch.status = 'OPEN';
          mutated = true;
        }
      } else if (nowSec >= ch.startTimestamp && nowSec < ch.endTimestamp) {
        if (ch.status !== 'ACTIVE') {
          ch.status = 'ACTIVE';
          mutated = true;
        }
      } else if (nowSec >= ch.endTimestamp) {
        if (ch.status !== 'IN_REVIEW') {
          ch.status = 'IN_REVIEW';
          mutated = true;
        }
      }
    }
    if (mutated) {
      this.persist();
    }
  }

  // SEP-10 Auth Challenges
  createAuthChallenge(publicKey: string, customNonce?: string): AuthChallengeRecord {
    const now = Date.now();
    this.state.auth_challenges = this.state.auth_challenges.filter((c) => c.expiresAt > now);
    const nonce = customNonce || crypto.randomBytes(32).toString('hex');
    const record: AuthChallengeRecord = {
      id: `auth-${crypto.randomBytes(8).toString('hex')}`,
      publicKey,
      nonce,
      expiresAt: now + 5 * 60 * 1000,
      used: false,
    };
    this.state.auth_challenges.push(record);
    this.persist();
    return record;
  }

  consumeAuthChallenge(
    publicKey: string,
    nonce: string,
    verifyStatelessFallback?: (pk: string, n: string) => boolean
  ): AuthChallengeRecord | null {
    const now = Date.now();
    const existing = this.state.auth_challenges.find(
      (c) => c.publicKey === publicKey && c.nonce === nonce
    );
    if (existing) {
      if (existing.used || existing.expiresAt <= now) {
        return null;
      }
      existing.used = true;
      this.persist();
      return existing;
    }

    if (verifyStatelessFallback && verifyStatelessFallback(publicKey, nonce)) {
      const record: AuthChallengeRecord = {
        id: `auth-${crypto.randomBytes(8).toString('hex')}`,
        publicKey,
        nonce,
        expiresAt: now + 5 * 60 * 1000,
        used: true,
      };
      this.state.auth_challenges.push(record);
      this.persist();
      return record;
    }

    return null;
  }

  // Users Private
  ensureUser(publicKey: string): UserPrivateRecord {
    let user = this.state.users_private.find((u) => u.publicKey === publicKey);
    if (!user) {
      user = {
        publicKey,
        nickname: publicKey.startsWith('C')
          ? `Veil ${publicKey.slice(1, 5)}`
          : `Runner ${publicKey.slice(1, 5)}`,
        privateEmail: null,
        healthConnected: false,
        healthAccountLinked: false,
        healthUserId: null,
        lastSyncedAt: null,
        riskScore: 0,
        createdAt: Date.now(),
      };
      this.state.users_private.push(user);
      this.persist();
    }
    return user;
  }

  getUser(publicKey: string): UserPrivateRecord | undefined {
    return this.state.users_private.find((u) => u.publicKey === publicKey);
  }

  getAllPrivateUsers(): UserPrivateRecord[] {
    return this.state.users_private;
  }

  updateUserHealthStatus(
    publicKey: string,
    patch: Partial<
      Pick<
        UserPrivateRecord,
        'healthConnected' | 'healthAccountLinked' | 'healthUserId' | 'lastSyncedAt' | 'nickname'
      >
    >
  ): UserPrivateRecord {
    const user = this.ensureUser(publicKey);
    Object.assign(user, patch);
    this.persist();
    return user;
  }

  // Health Tokens (Server-only encrypted)
  saveHealthToken(record: UserHealthTokenRecord): void {
    const idx = this.state.user_health_tokens.findIndex((t) => t.publicKey === record.publicKey);
    if (idx >= 0) {
      this.state.user_health_tokens[idx] = record;
    } else {
      this.state.user_health_tokens.push(record);
    }
    this.persist();
  }

  getHealthToken(publicKey: string): UserHealthTokenRecord | undefined {
    return this.state.user_health_tokens.find((t) => t.publicKey === publicKey);
  }

  removeHealthConnection(publicKey: string): void {
    this.state.user_health_tokens = this.state.user_health_tokens.filter(
      (t) => t.publicKey !== publicKey
    );
    const user = this.ensureUser(publicKey);
    user.healthConnected = false;
    user.healthAccountLinked = false;
    user.healthUserId = null;
    this.persist();
  }

  // Challenges
  getChallenges(): ChallengeRecord[] {
    this.syncChallengePhases();
    return this.state.challenges;
  }

  getChallengeById(id: string): ChallengeRecord | undefined {
    this.syncChallengePhases();
    return this.state.challenges.find((c) => c.id === id);
  }

  createChallenge(input: {
    title: string;
    createdBy: string;
    stakeAmountUsdc: number;
    durationDays: number;
    dailyStepTarget: number;
    startMode: 'immediate' | 'scheduled_tomorrow';
  }): ChallengeRecord {
    const nowSec = Math.floor(Date.now() / 1000);
    const startTimestamp =
      input.startMode === 'immediate' ? nowSec : nowSec + ONE_DAY_SEC;
    const endTimestamp = startTimestamp + input.durationDays * ONE_DAY_SEC;
    const reviewEndTimestamp = endTimestamp + ONE_DAY_SEC;
    const id = `pool-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;

    const challenge: ChallengeRecord = {
      id,
      title: input.title,
      createdBy: input.createdBy,
      stakeAmountUsdc: input.stakeAmountUsdc,
      durationDays: input.durationDays,
      dailyStepTarget: input.dailyStepTarget,
      startTimestamp,
      endTimestamp,
      reviewEndTimestamp,
      status: input.startMode === 'immediate' ? 'ACTIVE' : 'OPEN',
      participantCount: 1,
      totalStakedUsdc: input.stakeAmountUsdc,
      attestationHash: createAttestationHash({
        id,
        title: input.title,
        dailyStepTarget: input.dailyStepTarget,
        durationDays: input.durationDays,
        startTimestamp,
      }),
    };

    this.state.challenges.unshift(challenge);
    this.state.participants.push({
      id: `part-${Date.now().toString(36)}`,
      challengeId: id,
      publicKey: input.createdBy,
      joinedAt: nowSec,
      daysCompleted: 0,
      payoutUsdc: 0,
      claimed: false,
    });
    this.persist();
    return challenge;
  }

  joinChallenge(challengeId: string, publicKey: string): ParticipantRecord {
    this.syncChallengePhases();
    const challenge = this.getChallengeById(challengeId);
    if (!challenge) {
      throw new Error('Challenge not found.');
    }
    if (challenge.status !== 'OPEN') {
      throw new Error(`Joining is only open during the OPEN phase (current: ${challenge.status}).`);
    }

    const existing = this.state.participants.find(
      (p) => p.challengeId === challengeId && p.publicKey === publicKey
    );
    if (existing) return existing;

    this.ensureUser(publicKey);
    const participant: ParticipantRecord = {
      id: `part-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      challengeId,
      publicKey,
      joinedAt: Math.floor(Date.now() / 1000),
      daysCompleted: 0,
      payoutUsdc: 0,
      claimed: false,
    };
    this.state.participants.push(participant);
    challenge.participantCount += 1;
    challenge.totalStakedUsdc = Number(
      (challenge.totalStakedUsdc + challenge.stakeAmountUsdc).toFixed(2)
    );
    this.persist();
    return participant;
  }

  getParticipantsForChallenge(challengeId: string): ParticipantRecord[] {
    return this.state.participants.filter((p) => p.challengeId === challengeId);
  }

  getParticipantsForWallet(publicKey: string): ParticipantRecord[] {
    return this.state.participants.filter((p) => p.publicKey === publicKey);
  }

  getDailyStepsForUser(challengeId: string, publicKey: string): DailyStepRecord[] {
    return this.state.daily_steps
      .filter((s) => s.challengeId === challengeId && s.publicKey === publicKey)
      .sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  }

  upsertDailyStep(input: {
    challengeId: string;
    publicKey: string;
    dateStr: string;
    steps: number;
    flagReason: string | null;
  }): DailyStepRecord {
    const challenge = this.getChallengeById(input.challengeId);
    if (!challenge) {
      throw new Error('Challenge not found.');
    }
    const existing = this.state.daily_steps.find(
      (s) =>
        s.challengeId === input.challengeId &&
        s.publicKey === input.publicKey &&
        s.dateStr === input.dateStr
    );

    const status = input.flagReason ? 'FLAGGED' : 'VERIFIED';
    const now = Date.now();

    let saved: DailyStepRecord;
    if (existing) {
      existing.steps = input.steps;
      existing.isFlagged = Boolean(input.flagReason);
      if (existing.verificationStatus !== 'REJECTED') {
        existing.verificationStatus = status;
      }
      existing.syncedAt = now;
      saved = existing;
    } else {
      saved = {
        id: `step-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
        challengeId: input.challengeId,
        publicKey: input.publicKey,
        dateStr: input.dateStr,
        steps: input.steps,
        source: 'GOOGLE_HEALTH_API',
        isFlagged: Boolean(input.flagReason),
        verificationStatus: status,
        syncedAt: now,
      };
      this.state.daily_steps.push(saved);
    }

    if (input.flagReason) {
      const hasFlag = this.state.fraud_flags.some(
        (f) =>
          f.challengeId === input.challengeId &&
          f.publicKey === input.publicKey &&
          f.dateStr === input.dateStr
      );
      if (!hasFlag) {
        this.state.fraud_flags.unshift({
          id: `flag-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          publicKey: input.publicKey,
          challengeId: input.challengeId,
          dateStr: input.dateStr,
          steps: input.steps,
          reason: input.flagReason,
          status: 'PENDING',
          reviewedBy: null,
          reviewedAt: null,
        });
        const user = this.ensureUser(input.publicKey);
        user.riskScore = Math.min(100, user.riskScore + 25);
      }
    }

    this.recalculateDaysCompleted(input.challengeId, input.publicKey);
    this.persist();
    return saved;
  }

  recalculateDaysCompleted(challengeId: string, publicKey: string): void {
    const challenge = this.state.challenges.find((c) => c.id === challengeId);
    const participant = this.state.participants.find(
      (p) => p.challengeId === challengeId && p.publicKey === publicKey
    );
    if (!challenge || !participant) return;

    const verifiedCount = this.state.daily_steps.filter(
      (s) =>
        s.challengeId === challengeId &&
        s.publicKey === publicKey &&
        s.verificationStatus === 'VERIFIED' &&
        s.steps >= challenge.dailyStepTarget
    ).length;

    participant.daysCompleted = Math.min(challenge.durationDays, verifiedCount);
  }

  getFraudFlags(): FraudFlagRecord[] {
    return this.state.fraud_flags;
  }

  reviewFraudFlag(
    flagId: string,
    decision: 'APPROVED' | 'REJECTED',
    adminWallet: string
  ): FraudFlagRecord {
    const flag = this.state.fraud_flags.find((f) => f.id === flagId);
    if (!flag) {
      throw new Error('Fraud flag not found.');
    }
    flag.status = decision;
    flag.reviewedBy = adminWallet;
    flag.reviewedAt = Date.now();

    const step = this.state.daily_steps.find(
      (s) =>
        s.challengeId === flag.challengeId &&
        s.publicKey === flag.publicKey &&
        s.dateStr === flag.dateStr
    );
    if (step) {
      step.verificationStatus = decision === 'APPROVED' ? 'VERIFIED' : 'REJECTED';
      step.isFlagged = decision !== 'APPROVED';
    }

    this.recalculateDaysCompleted(flag.challengeId, flag.publicKey);
    this.addAuditLog(
      adminWallet,
      decision === 'APPROVED' ? 'APPROVE_FLAGGED_STEPS' : 'DISQUALIFY_FLAGGED_STEPS',
      flagId,
      `${flag.challengeId} · ${flag.dateStr} · ${flag.steps} steps`
    );
    this.persist();
    return flag;
  }

  settleChallenge(challengeId: string, adminWallet: string): ChallengeRecord {
    this.syncChallengePhases();
    const challenge = this.getChallengeById(challengeId);
    if (!challenge) {
      throw new Error('Challenge not found.');
    }
    if (challenge.status === 'SETTLED') {
      throw new Error('Challenge is already settled.');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec < challenge.reviewEndTimestamp) {
      const remainingHrs = Math.ceil((challenge.reviewEndTimestamp - nowSec) / 3600);
      throw new Error(
        `Mandatory 1-day review window is still active (${remainingHrs}h remaining before payout release).`
      );
    }

    const pendingFlags = this.state.fraud_flags.filter(
      (f) => f.challengeId === challengeId && f.status === 'PENDING'
    );
    if (pendingFlags.length > 0) {
      throw new Error(
        `Resolve ${pendingFlags.length} pending anti-cheat flag(s) before finalizing settlement.`
      );
    }

    const parts = this.getParticipantsForChallenge(challengeId);
    const finishers = parts.filter((p) => p.daysCompleted >= challenge.durationDays);
    const nonFinishers = parts.filter((p) => p.daysCompleted < challenge.durationDays);
    const forfeitedPot = nonFinishers.length * challenge.stakeAmountUsdc;
    const protocolFee = forfeitedPot * 0.05;
    const distributableBonus = Math.max(0, forfeitedPot - protocolFee);

    if (finishers.length > 0) {
      const bonusPerFinisher = distributableBonus / finishers.length;
      for (const p of finishers) {
        p.payoutUsdc = Number((challenge.stakeAmountUsdc + bonusPerFinisher).toFixed(2));
      }
      for (const p of nonFinishers) {
        p.payoutUsdc = 0;
      }
    } else {
      // No finishers: refund principal minus 5% protocol fee
      for (const p of parts) {
        p.payoutUsdc = Number((challenge.stakeAmountUsdc * 0.95).toFixed(2));
      }
    }

    challenge.status = 'SETTLED';
    this.addAuditLog(
      adminWallet,
      'SETTLE_CHALLENGE',
      challengeId,
      `Finishers: ${finishers.length}/${parts.length} · Pool: ${challenge.totalStakedUsdc} USDC`
    );
    this.persist();
    return challenge;
  }

  claimPayout(challengeId: string, publicKey: string): ParticipantRecord {
    const challenge = this.getChallengeById(challengeId);
    if (!challenge || challenge.status !== 'SETTLED') {
      throw new Error('Payouts are locked until the challenge is settled.');
    }
    const participant = this.state.participants.find(
      (p) => p.challengeId === challengeId && p.publicKey === publicKey
    );
    if (!participant) {
      throw new Error('You are not a participant in this challenge.');
    }
    if (participant.payoutUsdc <= 0) {
      throw new Error('No claimable payout for this wallet.');
    }
    if (participant.claimed) {
      throw new Error('Payout has already been claimed.');
    }
    participant.claimed = true;
    this.persist();
    return participant;
  }

  addAuditLog(
    adminWallet: string,
    action: string,
    targetId: string,
    metadata: string
  ): void {
    this.state.admin_audit_logs.unshift({
      id: `audit-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      adminWallet,
      action,
      targetId,
      metadata,
      timestamp: Math.floor(Date.now() / 1000),
    });
    if (this.state.admin_audit_logs.length > 200) {
      this.state.admin_audit_logs = this.state.admin_audit_logs.slice(0, 200);
    }
    this.persist();
  }

  getAuditLogs(): AdminAuditLogRecord[] {
    return this.state.admin_audit_logs;
  }
}

let singletonStore: StepVaultStore | null = null;

export function getStore(): StepVaultStore {
  if (!singletonStore) {
    singletonStore = new StepVaultStore();
  }
  return singletonStore;
}
