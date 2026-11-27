import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type {
  AdminAuditLog,
  Challenge,
  FraudFlag,
  PrivateUserAdminView,
  PublicEnvironmentStatus,
  WalletUser,
} from '../types';
import {
  claimPreviewAdmin,
  fetchAdminOverview,
  reviewFraudFlagApi,
  settleChallengeApi,
} from '../lib/api';
import { formatSteps, formatTimeRemaining, formatUsdc, shortenAddress } from '../lib/format';

interface AdminConsoleViewProps {
  user: WalletUser | null;
  env: PublicEnvironmentStatus | null;
  onOpenWalletModal: () => void;
  onOpenPoolCreator: () => void;
  onRefreshAll: () => Promise<void>;
}

export function AdminConsoleView({
  user,
  env,
  onOpenWalletModal,
  onOpenPoolCreator,
  onRefreshAll,
}: AdminConsoleViewProps) {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [fraudFlags, setFraudFlags] = useState<FraudFlag[]>([]);
  const [privateUsers, setPrivateUsers] = useState<PrivateUserAdminView[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    if (!user || user.role !== 'ADMIN') return;
    setLoading(true);
    try {
      const data = await fetchAdminOverview();
      setChallenges(data.challenges);
      setFraudFlags(data.fraudFlags);
      setPrivateUsers(data.users);
      setAuditLogs(data.auditLogs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleClaimPreviewAdmin = async () => {
    setBusy(true);
    setError(null);
    try {
      await claimPreviewAdmin();
      await onRefreshAll();
      setNotice('Preview Admin role authorized for your wallet.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim preview admin.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewFlag = async (flagId: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await reviewFraudFlagApi(flagId, decision);
      setFraudFlags(res.fraudFlags);
      setAuditLogs(res.auditLogs);
      setNotice(`Anomaly flag ${decision.toLowerCase()}.`);
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review flag.');
    } finally {
      setBusy(false);
    }
  };

  const handleSettleChallenge = async (challengeId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await settleChallengeApi(challengeId);
      setChallenges(res.challenges);
      setAuditLogs(res.auditLogs);
      setNotice('Challenge finalized and user payouts released.');
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to settle challenge.');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto" />
        <h1 className="font-display text-lg font-semibold text-slate-900">
          401 · Admin Authentication Required
        </h1>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          This route is strictly restricted to wallets listed in{' '}
          <code className="font-mono">ADMIN_WALLETS</code>.
        </p>
        <button
          type="button"
          onClick={onOpenWalletModal}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
        >
          Connect Stellar Wallet
        </button>
      </div>
    );
  }

  if (user.role !== 'ADMIN') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl space-y-4">
        <div className="flex items-center gap-2 text-red-700">
          <ShieldAlert className="w-5 h-5" />
          <h1 className="font-display text-lg font-bold">403 · Admin Wallet Required</h1>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Wallet <span className="font-mono text-slate-900">{user.publicKey}</span> does not have
          ADMIN role in <code className="font-mono">ADMIN_WALLETS</code>.
        </p>
        {env?.canClaimPreviewAdmin && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <p className="text-xs text-slate-600">
              <code className="font-mono">ADMIN_WALLETS</code> is not configured yet. You can claim
              a one-time Preview Admin session for this wallet to test the 1-Day Review &
              Anti-Cheat Queue.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleClaimPreviewAdmin}
              className="px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
            >
              Claim Preview Admin
            </button>
          </div>
        )}
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}
      </div>
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const reviewPools = challenges.filter((c) => c.status === 'IN_REVIEW');
  const pendingFlags = fraudFlags.filter((f) => f.status === 'PENDING');
  const totalLiquidity = challenges.reduce((sum, c) => sum + c.totalStakedUsdc, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Admin Console
          </h1>
          <p className="text-xs text-slate-500 font-mono">
            Authorized ADMIN · {shortenAddress(user.publicKey, 6, 5)}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenPoolCreator}
          className="px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Create New Pool
        </button>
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

      {/* Overview KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Pools in 1-Day Review</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {reviewPools.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Pending Anti-Cheat Flags</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {pendingFlags.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total Locked USDC</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatUsdc(totalLiquidity)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Registered Wallets</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {privateUsers.length}
          </p>
        </div>
      </section>

      {/* 1-Day Review & Anti-Cheat Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              1-Day Review & Anti-Cheat Queue
            </h2>
            <p className="text-xs text-slate-500">
              Settlement stays locked until the 24-hour review window closes and all flagged days
              are resolved.
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-slate-400" />
        </div>

        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading review queue...</div>
        ) : reviewPools.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No pools currently in IN_REVIEW.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {reviewPools.map((pool) => {
              const poolFlags = fraudFlags.filter((f) => f.challengeId === pool.id);
              const unresolvedCount = poolFlags.filter((f) => f.status === 'PENDING').length;
              const windowElapsed = nowSec >= pool.reviewEndTimestamp;
              const canFinalize = windowElapsed && unresolvedCount === 0;

              return (
                <div key={pool.id} className="p-6 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900">{pool.title}</h3>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {formatUsdc(pool.totalStakedUsdc)} · {pool.participantCount} participants ·{' '}
                        {windowElapsed
                          ? '24h Review Window Complete'
                          : `Review closes in ${formatTimeRemaining(pool.reviewEndTimestamp)}`}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!canFinalize || busy}
                      onClick={() => handleSettleChallenge(pool.id)}
                      className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Finalize Settlement & Release Payments
                    </button>
                  </div>

                  {poolFlags.length > 0 && (
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 bg-slate-50">
                      {poolFlags.map((flag) => (
                        <div
                          key={flag.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="font-medium text-slate-900">
                              {shortenAddress(flag.publicKey, 6, 4)} · {flag.dateStr} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatSteps(flag.steps)} steps
                              </span>
                            </p>
                            <p className="text-slate-600">{flag.reason}</p>
                          </div>

                          {flag.status === 'PENDING' ? (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleReviewFlag(flag.id, 'APPROVED')}
                                className="px-3 py-1.5 font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleReviewFlag(flag.id, 'REJECTED')}
                                className="px-3 py-1.5 font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
                              >
                                Disqualify Day
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono font-medium text-slate-700">
                              {flag.status}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Private User Directory */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Private User Directory
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-6">User / Wallet</th>
                  <th className="py-2.5 px-4">Google Health</th>
                  <th className="py-2.5 px-6 text-right">Risk Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {privateUsers.map((u) => (
                  <tr key={u.publicKey}>
                    <td className="py-3 px-6">
                      <p className="font-medium text-slate-900">{u.nickname}</p>
                      <p className="font-mono text-slate-500">
                        {shortenAddress(u.publicKey, 6, 4)}
                        {u.privateEmail ? ` · ${u.privateEmail}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      {u.healthConnected ? 'Linked' : 'Disconnected'}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-900">
                      {u.riskScore}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Admin Audit Logs */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Admin Audit Logs
            </h2>
          </div>
          <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
            {auditLogs.map((log) => (
              <div key={log.id} className="px-6 py-3 text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                  <span className="font-mono text-slate-500">
                    {shortenAddress(log.adminWallet, 4, 4)}
                  </span>
                </div>
                <p className="text-slate-600">{log.metadata}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
