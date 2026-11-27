import { useEffect, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, Link2, RefreshCw, Unlink } from 'lucide-react';
import type { Challenge, HealthConnectionStatus, Participant, WalletUser } from '../types';
import {
  disconnectGoogleHealth,
  fetchGoogleConnectUrl,
  syncChallengeSteps,
} from '../lib/api';
import { formatRelativeTimestamp } from '../lib/format';

interface GoogleHealthCardProps {
  user: WalletUser | null;
  healthStatus: HealthConnectionStatus | null;
  challenges: Challenge[];
  participations: Participant[];
  onOpenWalletModal: () => void;
  onRefreshHealthAndData: () => Promise<void>;
}

export function GoogleHealthCard({
  user,
  healthStatus,
  challenges,
  participations,
  onOpenWalletModal,
  onRefreshHealthAndData,
}: GoogleHealthCardProps) {
  const joinedSyncableChallenges = challenges.filter(
    (ch) =>
      (ch.status === 'ACTIVE' || ch.status === 'IN_REVIEW') &&
      participations.some((p) => p.challengeId === ch.id)
  );

  const [selectedChallengeId, setSelectedChallengeId] = useState(
    joinedSyncableChallenges[0]?.id || ''
  );
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedChallengeId && joinedSyncableChallenges[0]) {
      setSelectedChallengeId(joinedSyncableChallenges[0].id);
    }
  }, [joinedSyncableChallenges, selectedChallengeId]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'GOOGLE_HEALTH_OAUTH_SUCCESS') {
        setConnecting(false);
        setError(null);
        setNotice('Google Health account linked successfully.');
        onRefreshHealthAndData();
      } else if (event.data?.type === 'GOOGLE_HEALTH_OAUTH_ERROR') {
        setConnecting(false);
        setNotice(null);
        setError(
          event.data.error ||
            'Unable to link Google Health. Verify your Google account is linked in the Google Health app.'
        );
        onRefreshHealthAndData();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onRefreshHealthAndData]);

  const handleConnect = async () => {
    if (!user) {
      onOpenWalletModal();
      return;
    }
    setError(null);
    setNotice(null);
    setConnecting(true);
    try {
      const { url } = await fetchGoogleConnectUrl();
      const popup = window.open(url, 'google_health_oauth', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setError('Popup blocked by browser. Allow popups for this site and click Connect again.');
      }
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Unable to start Google Health OAuth.');
    }
  };

  const handleSyncNow = async () => {
    if (!user) {
      onOpenWalletModal();
      return;
    }
    const targetId = selectedChallengeId || joinedSyncableChallenges[0]?.id;
    if (!targetId) {
      setError('Join an active or reviewing challenge before syncing steps.');
      return;
    }
    setError(null);
    setNotice(null);
    setSyncing(true);
    try {
      const res = await syncChallengeSteps(targetId);
      await onRefreshHealthAndData();
      setNotice(
        res.flaggedDays > 0
          ? `Synced ${res.syncedDays} day(s); ${res.flaggedDays} day(s) flagged for the 24h admin review.`
          : `Synced ${res.syncedDays} verified day(s) from Google Health.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Step sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setNotice(null);
    try {
      await disconnectGoogleHealth();
      await onRefreshHealthAndData();
      setNotice('Disconnected Google Health.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect.');
    }
  };

  const callbackUrl =
    healthStatus?.callbackUrl || `${window.location.origin}/api/health/google/callback`;

  const handleCopyCallback = async () => {
    await navigator.clipboard.writeText(callbackUrl);
    setCopiedCallback(true);
    setTimeout(() => setCopiedCallback(false), 1800);
  };

  const isLinked = Boolean(healthStatus?.connected && healthStatus?.healthAccountLinked);

  return (
    <section
      aria-labelledby="google-health-card-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="google-health-card-heading"
              className="font-display text-base font-semibold text-slate-900"
            >
              Google Health
            </h2>
            <p className="text-xs text-slate-500">
              Reconciled daily step rollups via Google Health v4 REST API
            </p>
          </div>

          {isLinked ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Linked</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{user ? 'Not Connected' : 'Wallet Required'}</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
          <div>
            <p className="text-slate-500">Link Status</p>
            <p className="font-medium text-slate-900 mt-0.5">
              {!user
                ? 'Sign in with Stellar first'
                : isLinked
                ? 'Active & Encrypted'
                : healthStatus?.connected && !healthStatus?.healthAccountLinked
                ? 'Google Account Not Linked'
                : 'Awaiting OAuth Consent'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Last Synced</p>
            <p className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
              {formatRelativeTimestamp(healthStatus?.lastSyncedAt || null)}
            </p>
          </div>
        </div>

        {isLinked && joinedSyncableChallenges.length > 0 && (
          <div className="space-y-1.5">
            <label htmlFor="health-card-challenge" className="block text-xs font-medium text-slate-700">
              Active Challenge to Sync
            </label>
            <select
              id="health-card-challenge"
              value={selectedChallengeId}
              onChange={(e) => setSelectedChallengeId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600"
            >
              {joinedSyncableChallenges.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.title} ({ch.status === 'IN_REVIEW' ? '1-Day Review' : 'Active'})
                </option>
              ))}
            </select>
          </div>
        )}

        {user && healthStatus && !healthStatus.googleConfigured && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2 text-xs text-amber-900">
            <p className="font-medium">
              Set <code className="font-mono">GOOGLE_CLIENT_ID</code> and{' '}
              <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in Secrets to enable live OAuth.
            </p>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-amber-200/70">
              <span className="font-mono truncate">{callbackUrl}</span>
              <button
                type="button"
                onClick={handleCopyCallback}
                className="inline-flex items-center gap-1 text-amber-900 hover:underline shrink-0"
              >
                {copiedCallback ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy URI</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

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
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
        {!isLinked ? (
          <button
            type="button"
            disabled={connecting}
            onClick={handleConnect}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{connecting ? 'Connecting...' : 'Connect'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleDisconnect}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Disconnect</span>
          </button>
        )}

        <button
          type="button"
          disabled={!user || !isLinked || syncing || joinedSyncableChallenges.length === 0}
          onClick={handleSyncNow}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
        </button>
      </div>
    </section>
  );
}
