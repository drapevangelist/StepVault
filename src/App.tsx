import { useCallback, useEffect, useState } from 'react';
import type {
  Challenge,
  HealthConnectionStatus,
  Participant,
  PublicEnvironmentStatus,
  SorobanHealth,
  WalletUser,
} from './types';
import {
  fetchAccountBalance,
  fetchChallenges,
  fetchCurrentUser,
  fetchHealthStatus,
  fetchStatus,
  joinChallengePool,
  logoutSession,
} from './lib/api';
import { Sidebar, type NavRoute } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { WalletModal } from './components/WalletModal';
import { PoolCreatorModal } from './components/PoolCreatorModal';
import { DashboardView } from './components/DashboardView';
import { ChallengesView } from './components/ChallengesView';
import { ChallengeDetailView } from './components/ChallengeDetailView';
import { AdminConsoleView } from './components/AdminConsoleView';

export default function App() {
  const initialRoute: NavRoute =
    typeof window !== 'undefined' && window.location.pathname === '/admin'
      ? 'admin'
      : 'dashboard';

  const [activeRoute, setActiveRoute] = useState<NavRoute>(initialRoute);
  const [selectedChallengeId, setSelectedChallengeId] = useState<string>('');
  const [env, setEnv] = useState<PublicEnvironmentStatus | null>(null);
  const [soroban, setSoroban] = useState<SorobanHealth | null>(null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [user, setUser] = useState<WalletUser | null>(null);
  const [participations, setParticipations] = useState<Participant[]>([]);
  const [healthStatus, setHealthStatus] = useState<HealthConnectionStatus | null>(null);
  const [xlmBalance, setXlmBalance] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [poolCreatorOpen, setPoolCreatorOpen] = useState(false);

  const navigate = (route: NavRoute) => {
    setActiveRoute(route);
    if (typeof window !== 'undefined') {
      const targetPath = route === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  };

  const refreshAuthenticatedState = useCallback(async () => {
    try {
      const [me, health] = await Promise.all([fetchCurrentUser(), fetchHealthStatus()]);
      setUser(me.user);
      setParticipations(me.participations);
      setHealthStatus(health);
      const bal = await fetchAccountBalance(me.user.publicKey);
      setXlmBalance(bal.xlmBalance);
    } catch {
      setUser(null);
      setParticipations([]);
      setHealthStatus(null);
      setXlmBalance(null);
    }
  }, []);

  const refreshPublicAndAuth = useCallback(async () => {
    try {
      const [statusRes, chRes] = await Promise.all([fetchStatus(false), fetchChallenges()]);
      setEnv(statusRes.env);
      setSoroban(statusRes.soroban);
      setChallenges(chRes.challenges);
      setLoadError(null);
      await refreshAuthenticatedState();
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to reach StepVault backend.'
      );
    } finally {
      setLoading(false);
    }
  }, [refreshAuthenticatedState]);

  useEffect(() => {
    refreshPublicAndAuth();
  }, [refreshPublicAndAuth]);

  const handleAuthenticated = async (nextUser: WalletUser) => {
    setUser(nextUser);
    await refreshAuthenticatedState();
  };

  const handleLogout = async () => {
    await logoutSession().catch(() => undefined);
    setUser(null);
    setParticipations([]);
    setHealthStatus(null);
    setXlmBalance(null);
    if (activeRoute === 'admin') {
      navigate('dashboard');
    }
  };

  const handleJoinChallenge = async (challengeId: string) => {
    const res = await joinChallengePool(challengeId);
    setChallenges(res.challenges);
    setParticipations(res.participations);
  };

  const handleSelectChallenge = (challengeId: string) => {
    setSelectedChallengeId(challengeId);
    setActiveRoute('challenge-detail');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={navigate}
        user={user}
        networkName={env?.stellarNetwork || 'TESTNET'}
        onOpenWalletModal={() => setWalletModalOpen(true)}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeRoute={activeRoute}
          user={user}
          xlmBalance={xlmBalance}
          onOpenWalletModal={() => setWalletModalOpen(true)}
          onOpenPoolCreator={() => setPoolCreatorOpen(true)}
        />

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {loading ? (
            <div className="space-y-6">
              <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div className="bg-white border border-red-200 rounded-xl p-6 space-y-3">
              <p className="text-sm font-semibold text-red-800">Connection Error</p>
              <p className="text-xs text-red-700">{loadError}</p>
              <button
                type="button"
                onClick={refreshPublicAndAuth}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {activeRoute === 'dashboard' && (
                <DashboardView
                  user={user}
                  env={env}
                  soroban={soroban}
                  healthStatus={healthStatus}
                  challenges={challenges}
                  participations={participations}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                  onOpenPoolCreator={() => setPoolCreatorOpen(true)}
                  onSelectChallenge={handleSelectChallenge}
                  onViewAllChallenges={() => navigate('challenges')}
                  onRefreshAll={refreshPublicAndAuth}
                />
              )}

              {activeRoute === 'challenges' && (
                <ChallengesView
                  challenges={challenges}
                  participations={participations}
                  user={user}
                  onJoinChallenge={handleJoinChallenge}
                  onSelectChallenge={handleSelectChallenge}
                  onOpenPoolCreator={() => setPoolCreatorOpen(true)}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                />
              )}

              {activeRoute === 'challenge-detail' && selectedChallengeId && (
                <ChallengeDetailView
                  challengeId={selectedChallengeId}
                  user={user}
                  healthStatus={healthStatus}
                  participations={participations}
                  onBack={() => navigate('challenges')}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                  onRefreshAll={refreshPublicAndAuth}
                />
              )}

              {activeRoute === 'admin' && (
                <AdminConsoleView
                  user={user}
                  env={env}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                  onOpenPoolCreator={() => setPoolCreatorOpen(true)}
                  onRefreshAll={refreshPublicAndAuth}
                />
              )}
            </>
          )}
        </main>
      </div>

      <WalletModal
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        veilAppId={env?.veilAppId}
        currentUser={user}
      />

      <PoolCreatorModal
        isOpen={poolCreatorOpen}
        onClose={() => setPoolCreatorOpen(false)}
        onCreated={(res) => {
          setChallenges(res.challenges);
          setParticipations(res.participations);
          setSelectedChallengeId(res.challenge.id);
          setActiveRoute('challenge-detail');
        }}
      />
    </div>
  );
}
