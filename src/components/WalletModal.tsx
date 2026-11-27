import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Shield,
  X,
} from 'lucide-react';
import {
  connectWithTestnetKeypair,
  connectWithVeil,
  formatVeilError,
  fundWithFriendbot,
  generateTestnetKeypair,
  openVeilAddMoney,
  openVeilCashOut,
} from '../lib/wallet';
import type { WalletUser } from '../types';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: WalletUser) => Promise<void>;
  veilAppId?: string | null;
  currentUser?: WalletUser | null;
}

export function WalletModal({
  isOpen,
  onClose,
  onAuthenticated,
  veilAppId,
  currentUser,
}: WalletModalProps) {
  const [mode, setMode] = useState<'veil' | 'testnet_key'>('veil');
  const [appIdInput, setAppIdInput] = useState(veilAppId || '');
  const [secretInput, setSecretInput] = useState('');
  const [generatedPair, setGeneratedPair] = useState<{
    publicKey: string;
    secretKey: string;
  } | null>(null);
  const [fundingState, setFundingState] = useState<'idle' | 'funding' | 'funded'>('idle');
  const [loading, setLoading] = useState(false);
  const [veilActionBusy, setVeilActionBusy] = useState<'fund' | 'cashout' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (veilAppId && !appIdInput) {
      setAppIdInput(veilAppId);
    }
  }, [veilAppId, appIdInput]);

  if (!isOpen) return null;

  const effectiveVeilAppId = (veilAppId || appIdInput).trim();
  const browserOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const handleVeilConnect = async () => {
    setError(null);
    setLoading(true);
    try {
      const user = await connectWithVeil(effectiveVeilAppId);
      await onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(formatVeilError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVeilUtility = async (action: 'fund' | 'cashout') => {
    if (!effectiveVeilAppId) {
      setError('Enter your registered Veil Connect App ID first.');
      return;
    }
    setError(null);
    setVeilActionBusy(action);
    try {
      if (action === 'fund') {
        await openVeilAddMoney(effectiveVeilAppId);
      } else {
        await openVeilCashOut(effectiveVeilAppId);
      }
    } catch (err) {
      setError(formatVeilError(err));
    } finally {
      setVeilActionBusy(null);
    }
  };

  const handleGenerateKeypair = () => {
    const pair = generateTestnetKeypair();
    setGeneratedPair(pair);
    setSecretInput(pair.secretKey);
    setFundingState('idle');
    setError(null);
  };

  const handleFundFriendbot = async () => {
    if (!generatedPair) return;
    setFundingState('funding');
    setError(null);
    try {
      await fundWithFriendbot(generatedPair.publicKey);
      setFundingState('funded');
    } catch (err) {
      setFundingState('idle');
      setError(err instanceof Error ? err.message : 'Friendbot funding failed.');
    }
  };

  const handleTestnetKeypairAuth = async () => {
    setError(null);
    setLoading(true);
    try {
      const user = await connectWithTestnetKeypair(secretInput);
      await onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SEP-10 keypair verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPublic = async () => {
    if (!generatedPair) return;
    await navigator.clipboard.writeText(generatedPair.publicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="wallet-modal-title" className="font-display text-base font-semibold text-slate-900">
            Connect Stellar Wallet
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

        <div className="p-6 space-y-5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('veil');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'veil'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Veil Connect (Passkey)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('testnet_key');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'testnet_key'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Testnet Keypair Signer
            </button>
          </div>

          {mode === 'veil' ? (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                  <Fingerprint className="w-4 h-4 text-orange-600 shrink-0" aria-hidden="true" />
                  <span>Veil Passkey Smart Wallet</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Opens Veil Connect without any browser extension. Create or unlock your Stellar{' '}
                  <code className="font-mono">C...</code> smart wallet with fingerprint, face, or
                  device screen lock.
                </p>
              </div>

              {!veilAppId && (
                <div className="space-y-1.5">
                  <label htmlFor="veil-app-id" className="block text-xs font-medium text-slate-700">
                    Registered Veil App ID
                  </label>
                  <input
                    id="veil-app-id"
                    type="text"
                    value={appIdInput}
                    onChange={(e) => setAppIdInput(e.target.value)}
                    placeholder="e.g. stepvault-test"
                    autoComplete="off"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600 focus:border-transparent"
                  />
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Set <code className="font-mono">VEIL_APP_ID</code> in server environment for{' '}
                    <code className="font-mono break-all">{browserOrigin}</code> (pilot registration
                    at{' '}
                    <a
                      href="https://docs.useveilapp.xyz/veil-connect#getting-your-app-registered"
                      target="_blank"
                      rel="noreferrer"
                      className="text-orange-600 hover:text-orange-700 underline underline-offset-2"
                    >
                      docs.useveilapp.xyz/veil-connect
                    </a>
                    ).
                  </p>
                </div>
              )}

              {currentUser?.authMethod === 'VEIL_CONNECT' && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">Connected Veil Wallet</span>
                    <span className="text-xs font-mono text-slate-500 uppercase">
                      {currentUser.walletNetwork || 'testnet'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-900 break-all">
                    {currentUser.publicKey}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={veilActionBusy !== null}
                      onClick={() => handleVeilUtility('fund')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>{veilActionBusy === 'fund' ? 'Opening...' : 'Add Money'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={veilActionBusy !== null}
                      onClick={() => handleVeilUtility('cashout')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-orange-600" aria-hidden="true" />
                      <span>{veilActionBusy === 'cashout' ? 'Opening...' : 'Cash Out'}</span>
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={loading || !effectiveVeilAppId}
                onClick={handleVeilConnect}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {loading
                  ? 'Awaiting Veil Passkey...'
                  : currentUser?.authMethod === 'VEIL_CONNECT'
                  ? 'Switch Veil Wallet'
                  : 'Connect with Veil'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-slate-600">
                  Generate or paste a Stellar Testnet secret key to sign the SEP-10 sequence-0 XDR
                  locally in browser memory.
                </p>
                <button
                  type="button"
                  onClick={handleGenerateKeypair}
                  className="px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Generate Testnet Key
                </button>
              </div>

              {generatedPair && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">Public Address (G...)</span>
                    <button
                      type="button"
                      onClick={handleCopyPublic}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs font-mono text-slate-900 break-all">
                    {generatedPair.publicKey}
                  </p>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                    <span className="text-xs text-slate-500">
                      {fundingState === 'funded'
                        ? 'Funded with 10,000 Testnet XLM'
                        : 'Optional Testnet funding'}
                    </span>
                    <button
                      type="button"
                      disabled={fundingState === 'funding' || fundingState === 'funded'}
                      onClick={handleFundFriendbot}
                      className="px-2.5 py-1 text-xs font-medium text-orange-700 bg-orange-50 hover:bg-orange-100 disabled:opacity-60 rounded transition-colors whitespace-nowrap"
                    >
                      {fundingState === 'funding'
                        ? 'Funding...'
                        : fundingState === 'funded'
                        ? 'Funded'
                        : 'Fund via Friendbot'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="sep10-secret" className="block text-xs font-medium text-slate-700">
                  Testnet Secret Key (kept strictly in browser memory)
                </label>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="sep10-secret"
                    type="password"
                    value={secretInput}
                    onChange={(e) => setSecretInput(e.target.value)}
                    placeholder="S..."
                    autoComplete="off"
                    className="w-full pl-9 pr-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600 focus:border-transparent"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={loading || !secretInput.trim()}
                onClick={handleTestnetKeypairAuth}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {loading ? 'Verifying SEP-10 XDR...' : 'Sign SEP-10 Challenge & Login'}
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
            <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Sessions are stored in an HttpOnly JWT cookie for Veil Connect smart wallets and
              SEP-10 Testnet keys.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
