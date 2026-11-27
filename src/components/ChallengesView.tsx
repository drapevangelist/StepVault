import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { Challenge, ChallengeStatus, Participant, WalletUser } from '../types';
import { formatSteps, formatTimeRemaining, formatUsdc } from '../lib/format';

interface ChallengesViewProps {
  challenges: Challenge[];
  participations: Participant[];
  user: WalletUser | null;
  onJoinChallenge: (challengeId: string) => Promise<void>;
  onSelectChallenge: (challengeId: string) => void;
  onOpenPoolCreator: () => void;
  onOpenWalletModal: () => void;
}

const PHASE_FILTERS: Array<{ id: 'ALL' | ChallengeStatus; label: string }> = [
  { id: 'ALL', label: 'All Pools' },
  { id: 'OPEN', label: 'Joining Open' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'IN_REVIEW', label: 'In Review' },
  { id: 'SETTLED', label: 'Settled' },
];

function getPhaseLabel(ch: Challenge): { text: string; tone: string } {
  switch (ch.status) {
    case 'OPEN':
      return { text: `Joining Open · Starts in ${formatTimeRemaining(ch.startTimestamp)}`, tone: 'text-sky-700' };
    case 'ACTIVE': {
      const elapsedDays = Math.min(
        ch.durationDays,
        Math.max(1, Math.floor((Date.now() / 1000 - ch.startTimestamp) / 86400) + 1)
      );
      return { text: `Active (Day ${elapsedDays} of ${ch.durationDays})`, tone: 'text-emerald-700' };
    }
    case 'IN_REVIEW':
      return {
        text: `1-Day Review (Unlocks in ${formatTimeRemaining(ch.reviewEndTimestamp)})`,
        tone: 'text-amber-700',
      };
    case 'SETTLED':
      return { text: 'Settled & Claimable', tone: 'text-slate-700' };
    default:
      return { text: ch.status, tone: 'text-slate-500' };
  }
}

export function ChallengesView({
  challenges,
  participations,
  user,
  onJoinChallenge,
  onSelectChallenge,
  onOpenPoolCreator,
  onOpenWalletModal,
}: ChallengesViewProps) {
  const [phaseFilter, setPhaseFilter] = useState<'ALL' | ChallengeStatus>('ALL');
  const [query, setQuery] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return challenges.filter((ch) => {
      if (phaseFilter !== 'ALL' && ch.status !== phaseFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return ch.title.toLowerCase().includes(q);
      }
      return true;
    });
  }, [challenges, phaseFilter, query]);

  const handleJoin = async (challengeId: string) => {
    if (!user) {
      onOpenWalletModal();
      return;
    }
    setError(null);
    setJoiningId(challengeId);
    try {
      await onJoinChallenge(challengeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join pool.');
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Accountability Pools
          </h1>
          <p className="text-sm text-slate-600">
            Every pool enforces 3,000–10,000 daily steps, 5–30 day duration, and a 24-hour review
            window.
          </p>
        </div>

        <button
          type="button"
          onClick={user ? onOpenPoolCreator : onOpenWalletModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Create Pool</span>
        </button>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {PHASE_FILTERS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPhaseFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                phaseFilter === tab.id
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pool name..."
            className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600"
          />
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No pools match this filter</p>
          <p className="text-xs text-slate-500">
            Adjust your filter or launch a new accountability pool.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((ch) => {
            const part = participations.find((p) => p.challengeId === ch.id);
            const phase = getPhaseLabel(ch);
            return (
              <article
                key={ch.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className={`font-medium ${phase.tone}`}>{phase.text}</span>
                    <span className="text-slate-500 tabular-nums">
                      {ch.participantCount} participants
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectChallenge(ch.id)}
                    className="text-left block"
                  >
                    <h2 className="font-display text-lg font-semibold text-slate-900 hover:text-orange-600 transition-colors">
                      {ch.title}
                    </h2>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-100 text-xs">
                  <div>
                    <p className="text-slate-500">Daily Target</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatSteps(ch.dailyStepTarget)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Duration</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {ch.durationDays} days
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Entry / Pool</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatUsdc(ch.stakeAmountUsdc)} · {formatUsdc(ch.totalStakedUsdc)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectChallenge(ch.id)}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    View Leaderboard & Timeline
                  </button>

                  {part ? (
                    <button
                      type="button"
                      onClick={() => onSelectChallenge(ch.id)}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Joined ({part.daysCompleted}/{ch.durationDays}d)
                    </button>
                  ) : ch.status === 'OPEN' ? (
                    <button
                      type="button"
                      disabled={joiningId === ch.id}
                      onClick={() => handleJoin(ch.id)}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {joiningId === ch.id ? 'Joining...' : `Stake ${formatUsdc(ch.stakeAmountUsdc)}`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectChallenge(ch.id)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Inspect Pool
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
