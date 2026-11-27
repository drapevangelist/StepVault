import { useState } from 'react';
import { X } from 'lucide-react';
import { createChallengePool } from '../lib/api';
import { formatSteps, formatUsdc } from '../lib/format';
import type { Challenge, Participant } from '../types';

interface PoolCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (res: {
    challenge: Challenge;
    challenges: Challenge[];
    participations: Participant[];
  }) => void;
}

const STEP_PRESETS = [3000, 5000, 7500, 10000] as const;
const DURATION_PRESETS = [5, 7, 14, 30] as const;

export function PoolCreatorModal({ isOpen, onClose, onCreated }: PoolCreatorModalProps) {
  const [title, setTitle] = useState('');
  const [dailyStepTarget, setDailyStepTarget] = useState(7500);
  const [durationDays, setDurationDays] = useState(14);
  const [stakeAmountUsdc, setStakeAmountUsdc] = useState('50');
  const [startMode, setStartMode] = useState<'immediate' | 'scheduled_tomorrow'>('scheduled_tomorrow');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const clampedSteps = Math.min(10000, Math.max(3000, Math.round(dailyStepTarget)));
  const clampedDays = Math.min(30, Math.max(5, Math.round(durationDays)));
  const stake = Number(stakeAmountUsdc);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 4) {
      setError('Pool title must be at least 4 characters.');
      return;
    }
    if (!Number.isInteger(dailyStepTarget) || dailyStepTarget < 3000 || dailyStepTarget > 10000) {
      setError('Daily step target must be strictly between 3,000 and 10,000 steps.');
      return;
    }
    if (!Number.isInteger(durationDays) || durationDays < 5 || durationDays > 30) {
      setError('Challenge duration must be strictly between 5 and 30 days.');
      return;
    }
    if (!Number.isFinite(stake) || stake < 5 || stake > 10000) {
      setError('Stake must be between 5 and 10,000 USDC.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createChallengePool({
        title: title.trim(),
        dailyStepTarget,
        durationDays,
        stakeAmountUsdc: stake,
        startMode,
      });
      setTitle('');
      onCreated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create pool.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pool-creator-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="pool-creator-title" className="font-display text-base font-semibold text-slate-900">
            Create StepVault Accountability Pool
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="pool-title" className="block text-xs font-medium text-slate-700">
              Pool Name
            </label>
            <input
              id="pool-title"
              type="text"
              required
              minLength={4}
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="14-Day 7.5K Daily Step Pact"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600"
            />
          </div>

          {/* Daily Step Target (3,000 - 10,000) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label htmlFor="pool-steps-num" className="text-xs font-medium text-slate-700">
                Daily Step Target (3,000 – 10,000)
              </label>
              <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {formatSteps(clampedSteps)} steps/day
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={3000}
                max={10000}
                step={250}
                value={clampedSteps}
                onChange={(e) => setDailyStepTarget(Number(e.target.value))}
                aria-label="Daily step target slider"
                className="flex-1 accent-orange-600"
              />
              <input
                id="pool-steps-num"
                type="number"
                min={3000}
                max={10000}
                step={100}
                value={dailyStepTarget}
                onChange={(e) => setDailyStepTarget(Number(e.target.value))}
                className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div className="flex items-center gap-2">
              {STEP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDailyStepTarget(preset)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors whitespace-nowrap ${
                    dailyStepTarget === preset
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {preset === 7500 ? '7.5k' : `${preset / 1000}k`}
                </button>
              ))}
            </div>
          </div>

          {/* Duration Days (5 - 30) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label htmlFor="pool-days-num" className="text-xs font-medium text-slate-700">
                Challenge Duration (5 – 30 days)
              </label>
              <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {clampedDays} days
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={5}
                max={30}
                step={1}
                value={clampedDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                aria-label="Challenge duration slider"
                className="flex-1 accent-orange-600"
              />
              <input
                id="pool-days-num"
                type="number"
                min={5}
                max={30}
                step={1}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div className="flex items-center gap-2">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDurationDays(preset)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors whitespace-nowrap ${
                    durationDays === preset
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {preset}d
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="pool-stake" className="block text-xs font-medium text-slate-700">
                Entry Stake (USDC)
              </label>
              <input
                id="pool-stake"
                type="number"
                min={5}
                max={10000}
                step="1"
                value={stakeAmountUsdc}
                onChange={(e) => setStakeAmountUsdc(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pool-start" className="block text-xs font-medium text-slate-700">
                Start Schedule
              </label>
              <select
                id="pool-start"
                value={startMode}
                onChange={(e) =>
                  setStartMode(
                    e.target.value === 'immediate' ? 'immediate' : 'scheduled_tomorrow'
                  )
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                <option value="scheduled_tomorrow">Open Joining (Starts in 24h)</option>
                <option value="immediate">Start Active Now</option>
              </select>
            </div>
          </div>

          {/* Live 4-Phase Timeline Preview */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
            <p className="text-xs font-medium text-slate-700">Live Lifecycle Timeline Preview</p>
            <div className="flex items-center gap-1.5 text-xs">
              <div
                className="h-2.5 bg-orange-600 rounded-l"
                style={{ width: `${Math.round((clampedDays / (clampedDays + 2)) * 100)}%` }}
              />
              <div className="h-2.5 bg-amber-500 w-10 shrink-0" />
              <div className="h-2.5 bg-emerald-600 w-10 rounded-r shrink-0" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 font-mono">
              <span>Active ({clampedDays} days)</span>
              <span>→</span>
              <span>Review Period (1 day / 24h)</span>
              <span>→</span>
              <span>Payout Released ({formatUsdc(Number.isFinite(stake) ? stake : 0)})</span>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting ? 'Publishing Pool...' : 'Publish Accountability Pool'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
