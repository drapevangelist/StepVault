import { useState } from 'react';
import { LayoutDashboard, LogOut, ShieldCheck, Trophy } from 'lucide-react';
import type { WalletUser } from '../types';
import { shortenAddress } from '../lib/format';

export type NavRoute = 'dashboard' | 'challenges' | 'challenge-detail' | 'admin';

interface SidebarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  user: WalletUser | null;
  networkName: string;
  onOpenWalletModal: () => void;
  onLogout: () => void;
}

export function Sidebar({
  activeRoute,
  onNavigate,
  user,
  networkName,
  onOpenWalletModal,
  onLogout,
}: SidebarProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  const navItems: Array<{ id: NavRoute; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'User Dashboard', icon: LayoutDashboard },
    { id: 'challenges', label: 'Challenge Pools', icon: Trophy },
  ];

  // Admin Console link is strictly hidden for non-admin wallets
  if (user?.role === 'ADMIN') {
    navItems.push({ id: 'admin', label: 'Admin Console', icon: ShieldCheck });
  }

  return (
    <aside className="w-full lg:w-64 lg:shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between">
      <div>
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded"
          >
            StepVault
          </button>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
            {networkName}
          </span>
        </div>

        <nav
          aria-label="Primary workspace navigation"
          className="px-3 py-3 lg:py-4 flex lg:flex-col gap-1 overflow-x-auto"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              activeRoute === item.id ||
              (item.id === 'challenges' && activeRoute === 'challenge-detail');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="hidden lg:block p-4 border-t border-slate-200">
        {user ? (
          <div className="flex items-center gap-3">
            {!avatarFailed ? (
              <img
                src="/src/assets/images/athlete_profile_avatar_1795784420549.jpg"
                alt="Authenticated athlete avatar"
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-mono font-semibold text-slate-700 shrink-0">
                {user.publicKey.slice(0, 2)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-mono font-medium text-slate-900 truncate">
                {shortenAddress(user.publicKey, 4, 4)}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {user.role === 'ADMIN' ? 'Admin Wallet' : user.nickname}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-slate-500 leading-relaxed">
              Connect with Veil passkey wallet or sign in with a Stellar Testnet keypair.
            </p>
            <button
              type="button"
              onClick={onOpenWalletModal}
              className="w-full py-2 px-3 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Connect Stellar Wallet
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
