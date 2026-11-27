import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, RefreshCw, ShieldAlert } from 'lucide-react';
import type {
  Challenge,
  DailyStep,
  HealthConnectionStatus,
  LeaderboardEntry,
  Participant,
  WalletUser,
} from '../types';
import {
  claimChallengePayout,
  fetchChallengeDetail,
  fetchUserChallengeSteps,
  joinChallengePool,
  syncChallengeSteps,
} from '../lib/api';
import { formatSteps, formatTimeRemaining, formatUnixDate, formatUsdc } from '../lib/format';

interface ChallengeDetailViewProps {
  challengeId: string;
  user: WalletUser | null;
  healthStatus: HealthConnectionStatus | null;
  participations: Participant[];
  onBack: () => void;
  onOpenWalletModal: () => void;
  onRefreshAll: () => Promise<void>;
}

function getCountdownBadge(ch: Challenge): { label: string; colorClass: string } {
  if (ch.status === 'OPEN') {
    return {
      label: `Joining Open · Starts in ${formatTimeRemaining(ch.startTimestamp)}`,
      colorClass: 'text-sky-700',
    };
  }
  if (ch.status === 'ACTIVE') {
    const dayNum = Math.min(
      ch.durationDays,
      Math.max(1, Math.floor((Date.now() / 1000 - ch.startTimestamp) / 86400) + 1)
    );
    return {
      label: `Active (Day ${dayNum} of ${ch.durationDays})`,
      colorClass: 'text-emerald-700',
    };
  }
  if (ch.status === 'IN_REVIEW') {
    return {
      label: `1-Day Review Window (Payouts Unlock in ${formatTimeRemaining(ch.reviewEndTimestamp)})`,
      colorClass: 'text-amber-700',
    };
  }
  if (ch.status === 'SETTLED') {
    return {
      label: 'Settled & Claimable',
      colorClass: 'text-emerald-700',
    };
  }
  return { label: ch.status, colorClass: 'text-slate-600' };
}

export function ChallengeDetailView({
  challengeId,
  user,
  healthStatus,
  participations,
  onBack,
  onOpenWalletModal,
  onRefreshAll,
}: ChallengeDetailViewProps) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [dailySteps, setDailySteps] = useState<DailyStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const detail = await fetchChallengeDetail(challengeId);
      setChallenge(detail.challenge);
      setLeaderboard(detail.leaderboard);
      if (user) {
        const stepRes = await fetchUserChallengeSteps(challengeId);
        setDailySteps(stepRes.dailySteps);
      } else {
        setDailySteps([]);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load challenge details.');
    } finally {
      setLoading(false);
    }
  }, [challengeId, user]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const myParticipation = participations.find((p) => p.challengeId === challengeId);

  const handleJoin = async () => {
    if (!user) {
      onOpenWalletModal();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await joinChallengePool(challengeId);
      await Promise.all([loadDetail(), onRefreshAll()]);
      setNotice('Joined challenge pool.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (!user) {
      onOpenWalletModal();
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await syncChallengeSteps(challengeId);
      setDailySteps(res.dailySteps);
      await Promise.all([loadDetail(), onRefreshAll()]);
      setNotice(
        res.flaggedDays > 0
          ? `Synced ${res.syncedDays} day(s); ${res.flaggedDays} flagged day(s) queued for the 24h admin review.`
          : `Synced ${res.syncedDays} verified day(s) from Google Health.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Health sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await claimChallengePayout(challengeId);
      await Promise.all([loadDetail(), onRefreshAll()]);
      setNotice(`Claimed ${formatUsdc(res.participant.payoutUsdc)} payout.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim payout.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  if (!challenge) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <p className="text-sm font-medium text-slate-900">Challenge not found</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
        >
          Back to Pools
        </button>
      </div>
    );
  }

  const badge = getCountdownBadge(challenge);
  const canSync =
    Boolean(myParticipation) &&
    (challenge.status === 'ACTIVE' || challenge.status === 'IN_REVIEW') &&
    Boolean(healthStatus?.connected);

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Challenge Pools</span>
      </button>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <p className={`text-xs font-semibold ${badge.colorClass}`}>{badge.label}</p>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              {challenge.title}
            </h1>
            <p className="text-xs text-slate-500 font-mono">
              Starts {formatUnixDate(challenge.startTimestamp)} · Active ends{' '}
              {formatUnixDate(challenge.endTimestamp)} · Review closes{' '}
              {formatUnixDate(challenge.reviewEndTimestamp)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!myParticipation && challenge.status === 'OPEN' && (
              <button
                type="button"
                disabled={busy}
                onClick={handleJoin}
                className="px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                Join & Stake {formatUsdc(challenge.stakeAmountUsdc)}
              </button>
            )}

            {myParticipation && (challenge.status === 'ACTIVE' || challenge.status === 'IN_REVIEW') && (
              <button
                type="button"
                disabled={!canSync || busy}
                onClick={handleSyncNow}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>{busy ? 'Syncing...' : 'Sync Steps Now'}</span>
              </button>
            )}

            {myParticipation &&
              challenge.status === 'SETTLED' &&
              myParticipation.payoutUsdc > 0 &&
              !myParticipation.claimed && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClaim}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Claim {formatUsdc(myParticipation.payoutUsdc)}
                </button>
              )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-xs">
          <div>
            <p className="text-slate-500">Daily Step Target</p>
            <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {formatSteps(challenge.dailyStepTarget)} steps
            </p>
          </div>
          <div>
            <p className="text-slate-500">Duration</p>
            <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {challenge.durationDays} days
            </p>
          </div>
          <div>
            <p className="text-slate-500">Total Pool Staked</p>
            <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {formatUsdc(challenge.totalStakedUsdc)}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Participants</p>
            <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {challenge.participantCount}
            </p>
          </div>
        </div>

        {notice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Anonymized Leaderboard */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Anonymized Leaderboard
            </h2>
            <p className="text-xs text-slate-500">
              Verified day completions out of {challenge.durationDays} days.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Rank</th>
                  <th className="py-3 px-4">Participant</th>
                  <th className="py-3 px-4 text-right">Days Completed</th>
                  <th className="py-3 px-6 text-right">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {leaderboard.map((entry, idx) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 font-mono text-xs text-slate-500 tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-900">
                        {entry.displayName} {entry.isSelf ? '(You)' : ''}
                      </p>
                      <p className="text-xs font-mono text-slate-500">{entry.maskedWallet}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {entry.daysCompleted} / {entry.durationDays}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {challenge.status === 'SETTLED'
                        ? formatUsdc(entry.payoutUsdc)
                        : 'Locked in Review'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* User Daily Reconciled Steps */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Your Synced Daily Steps
            </h2>
            <p className="text-xs text-slate-500">
              Source: Google Health v4 dailyRollUp ({formatSteps(challenge.dailyStepTarget)} target)
            </p>
          </div>

          {!user ? (
            <div className="p-6 text-xs text-slate-500">
              Connect your Stellar wallet to inspect your daily synced steps.
            </div>
          ) : dailySteps.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No daily step records synced for this pool yet. Click &quot;Sync Steps Now&quot; once
              Google Health is connected.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {dailySteps.map((step) => (
                <div key={step.id} className="px-6 py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-mono text-xs font-medium text-slate-900">{step.dateStr}</p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums">
                      {formatSteps(step.steps)} steps
                    </p>
                  </div>
                  {step.verificationStatus === 'VERIFIED' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Verified</span>
                    </span>
                  ) : step.verificationStatus === 'FLAGGED' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Flagged</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Rejected</span>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
