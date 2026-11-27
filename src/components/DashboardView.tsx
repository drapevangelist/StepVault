import { useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import type {
  Challenge,
  HealthConnectionStatus,
  Participant,
  PublicEnvironmentStatus,
  SorobanHealth,
  WalletUser,
} from '../types';
import { formatSteps, formatTimeRemaining, formatUsdc } from '../lib/format';
import { syncChallengeSteps } from '../lib/api';
import { GoogleHealthCard } from './GoogleHealthCard';

interface DashboardViewProps {
  user: WalletUser | null;
  env: PublicEnvironmentStatus | null;
  soroban: SorobanHealth | null;
  healthStatus: HealthConnectionStatus | null;
  challenges: Challenge[];
  participations: Participant[];
  onOpenWalletModal: () => void;
  onOpenPoolCreator: () => void;
  onSelectChallenge: (challengeId: string) => void;
  onViewAllChallenges: () => void;
  onRefreshAll: () => Promise<void>;
}

export function DashboardView({
  user,
  env,
  soroban,
  healthStatus,
  challenges,
  participations,
  onOpenWalletModal,
  onOpenPoolCreator,
  onSelectChallenge,
  onViewAllChallenges,
  onRefreshAll,
}: DashboardViewProps) {
  const [bannerFailed, setBannerFailed] = useState(false);
  const [syncingChallengeId, setSyncingChallengeId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const totalStaked = challenges.reduce((acc, ch) => acc + ch.totalStakedUsdc, 0);
  const activeCount = challenges.filter((ch) => ch.status === 'ACTIVE').length;
  const reviewCount = challenges.filter((ch) => ch.status === 'IN_REVIEW').length;
  const userCompletedDays = participations.reduce((acc, p) => acc + p.daysCompleted, 0);

  const mySyncablePools = challenges.filter(
    (ch) =>
      (ch.status === 'ACTIVE' || ch.status === 'IN_REVIEW') &&
      participations.some((p) => p.challengeId === ch.id)
  );

  const handleInlineSync = async (challengeId: string) => {
    setSyncNotice(null);
    setSyncError(null);
    setSyncingChallengeId(challengeId);
    try {
      const res = await syncChallengeSteps(challengeId);
      await onRefreshAll();
      setSyncNotice(`Synced ${res.syncedDays} day(s) for challenge.`);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sync steps.');
    } finally {
      setSyncingChallengeId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Hero + Google Health Connection Card */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-7 p-6 lg:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Stellar {env?.stellarNetwork || 'TESTNET'} · Veil Connect &amp; SEP-10 · 24h Review Window
              </p>
              <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight text-balance">
                Stake USDC on daily step habits backed by Google Health.
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Join 5 to 30-day step pools between 3,000 and 10,000 steps/day. Every completed
                challenge enters a mandatory 24-hour anti-cheat review window before payouts unlock.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={user ? onOpenPoolCreator : onOpenWalletModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>{user ? 'Create Pool' : 'Connect Stellar Wallet'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onViewAllChallenges}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                Browse Pools
              </button>
            </div>
          </div>

          <div className="md:col-span-5 relative min-h-48 md:min-h-full bg-slate-900">
            {!bannerFailed ? (
              <img
                src="/src/assets/images/challenge_track_banner_1795784421203.jpg"
                alt="Aerial view of athletic running track"
                referrerPolicy="no-referrer"
                onError={() => setBannerFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-slate-800" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent flex items-end p-5">
              <div className="text-white space-y-0.5">
                <p className="text-xs text-slate-300">Total Locked Across Pools</p>
                <p className="font-mono text-lg font-semibold tabular-nums">
                  {formatUsdc(totalStaked)}
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="xl:col-span-5 flex flex-col">
          <div className="flex-1 flex flex-col [&>section]:flex-1">
            <GoogleHealthCard
              user={user}
              healthStatus={healthStatus}
              challenges={challenges}
              participations={participations}
              onOpenWalletModal={onOpenWalletModal}
              onRefreshHealthAndData={onRefreshAll}
            />
          </div>
        </div>
      </div>

      {/* 4-Column Metric Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Active & Reviewing Pools</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {activeCount + reviewCount}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {activeCount} active · {reviewCount} in 24h review
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total Pool Liquidity</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatUsdc(totalStaked)}
          </p>
          <p className="text-xs text-slate-500">5% protocol fee on forfeited stakes</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Your Verified Step Days</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {user ? userCompletedDays : '—'}
          </p>
          <p className="text-xs text-slate-500">
            {user ? `${participations.length} joined pool(s)` : 'Connect wallet to track'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Soroban RPC Ledger</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {soroban?.latestLedger ? `#${soroban.latestLedger.toLocaleString()}` : 'Offline'}
          </p>
          <p className="text-xs text-slate-500">
            {soroban?.healthy ? `Healthy · Protocol v${soroban.protocolVersion ?? '—'}` : 'Reconnecting'}
          </p>
        </div>
      </section>

      {/* Active / Reviewing Challenges for Current User */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Your Active & Reviewing Challenges
            </h2>
            <p className="text-xs text-slate-500">
              Sync steps directly from Google Health during ACTIVE or 1-day IN_REVIEW windows.
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllChallenges}
            className="text-xs font-medium text-orange-600 hover:text-orange-700 whitespace-nowrap shrink-0"
          >
            All Pools
          </button>
        </div>

        {syncNotice && (
          <div className="mx-6 mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            {syncNotice}
          </div>
        )}
        {syncError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {syncError}
          </div>
        )}

        {!user ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">No wallet connected</p>
            <p className="text-xs text-slate-500">
              Sign in with your Stellar wallet to track joined pools and sync Google Health steps.
            </p>
            <button
              type="button"
              onClick={onOpenWalletModal}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
            >
              Connect Stellar Wallet
            </button>
          </div>
        ) : mySyncablePools.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              No active or reviewing challenges joined yet
            </p>
            <p className="text-xs text-slate-500">
              Join an open challenge pool or create a new 5–30 day step accountability pool.
            </p>
            <button
              type="button"
              onClick={onViewAllChallenges}
              className="px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
            >
              Explore Challenge Pools
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {mySyncablePools.map((ch) => {
              const part = participations.find((p) => p.challengeId === ch.id);
              const isSyncing = syncingChallengeId === ch.id;
              return (
                <div
                  key={ch.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onSelectChallenge(ch.id)}
                    className="text-left space-y-1 min-w-0"
                  >
                    <p className="text-sm font-semibold text-slate-900 hover:text-orange-600 transition-colors">
                      {ch.title}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatSteps(ch.dailyStepTarget)} steps/day · {part?.daysCompleted ?? 0}/
                      {ch.durationDays} days ·{' '}
                      {ch.status === 'IN_REVIEW'
                        ? `1-Day Review (Unlocks in ${formatTimeRemaining(ch.reviewEndTimestamp)})`
                        : `Active (${formatTimeRemaining(ch.endTimestamp)} left)`}
                    </p>
                  </button>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      disabled={!healthStatus?.connected || isSyncing}
                      onClick={() => handleInlineSync(ch.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                      <span>{isSyncing ? 'Syncing...' : 'Sync Steps Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectChallenge(ch.id)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
