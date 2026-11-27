import { Plus, Wallet } from 'lucide-react';
import type { NavRoute } from './Sidebar';
import type { WalletUser } from '../types';
import { shortenAddress } from '../lib/format';

interface TopBarProps {
  activeRoute: NavRoute;
  user: WalletUser | null;
  xlmBalance: string | null;
  onOpenWalletModal: () => void;
  onOpenPoolCreator: () => void;
}

const ROUTE_BREADCRUMBS: Record<NavRoute, string> = {
  dashboard: 'StepVault / User Dashboard',
  challenges: 'StepVault / Challenge Pools',
  'challenge-detail': 'StepVault / Challenge Pools / Pool Details',
  admin: 'StepVault / Admin Console',
};

export function TopBar({
  activeRoute,
  user,
  xlmBalance,
  onOpenWalletModal,
  onOpenPoolCreator,
}: TopBarProps) {
  return (
    <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
      <div className="min-w-0 flex items-center gap-3">
        <span className="text-sm font-medium text-slate-600 truncate">
          {ROUTE_BREADCRUMBS[activeRoute]}
        </span>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        {user ? (
          <>
            <button
              type="button"
              onClick={onOpenWalletModal}
              className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 px-2 py-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600"
            >
              <span>{shortenAddress(user.publicKey, 4, 4)}</span>
              {xlmBalance !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{Number(xlmBalance).toFixed(1)} XLM</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenPoolCreator}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 focus-visible:ring-offset-2"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Pool</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onOpenWalletModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
          >
            <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Connect Stellar Wallet</span>
          </button>
        )}
      </div>
    </header>
  );
}
