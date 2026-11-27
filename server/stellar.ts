import crypto from 'crypto';
import {
  Account,
  Address,
  Asset,
  Keypair,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  rpc as sorobanRpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { AppConfig, isValidStellarWalletAddress } from './config.ts';

let ephemeralOracleKeypair: Keypair | null = null;

function getOracleSigner(): {
  keypair: Keypair;
  mode: 'configured' | 'preview';
} {
  const secret = (process.env.STELLAR_ORACLE_SECRET || '').trim();
  if (secret && StrKey.isValidEd25519SecretSeed(secret)) {
    return {
      keypair: Keypair.fromSecret(secret),
      mode: 'configured',
    };
  }
  if (!ephemeralOracleKeypair) {
    ephemeralOracleKeypair = Keypair.random();
  }
  return {
    keypair: ephemeralOracleKeypair,
    mode: 'preview',
  };
}

export function getOraclePublicInfo(): {
  oraclePublicKey: string;
  mode: 'configured' | 'preview';
} {
  const signer = getOracleSigner();
  return {
    oraclePublicKey: signer.keypair.publicKey(),
    mode: signer.mode,
  };
}

export function buildSep10ChallengeXdr(
  config: AppConfig,
  publicKey: string,
  nonceHex: string
): string {
  if (!StrKey.isValidEd25519PublicKey(publicKey)) {
    throw new Error('Invalid Stellar public key.');
  }
  const account = new Account(publicKey, '-1');
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: config.stellarNetworkPassphrase,
  })
    .addOperation(
      Operation.manageData({
        name: 'StepVault_Login',
        value: nonceHex,
        source: publicKey,
      })
    )
    .setTimeout(300)
    .build();

  return tx.toXDR();
}

export function extractAndVerifySep10Xdr(
  config: AppConfig,
  signedXdr: string
): { valid: boolean; publicKey: string; nonceHex: string; error?: string } {
  try {
    const parsed = TransactionBuilder.fromXDR(signedXdr, config.stellarNetworkPassphrase);
    if (!(parsed instanceof Transaction)) {
      return { valid: false, publicKey: '', nonceHex: '', error: 'Expected standard transaction XDR.' };
    }

    if (parsed.sequence !== '0') {
      return { valid: false, publicKey: '', nonceHex: '', error: 'SEP-10 challenge sequence must be 0.' };
    }

    const publicKey = parsed.source;
    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      return { valid: false, publicKey: '', nonceHex: '', error: 'Invalid source Stellar public key.' };
    }

    const manageOp = parsed.operations.find((op) => op.type === 'manageData' && op.name === 'StepVault_Login');
    if (!manageOp || manageOp.type !== 'manageData' || !manageOp.value) {
      return {
        valid: false,
        publicKey,
        nonceHex: '',
        error: 'Missing StepVault_Login manageData operation.',
      };
    }

    const nonceHex =
      typeof manageOp.value === 'string'
        ? manageOp.value
        : Buffer.from(manageOp.value as Uint8Array).toString('utf8');

    const txHash = parsed.hash();
    const keypair = Keypair.fromPublicKey(publicKey);
    const hasValidSignature = parsed.signatures.some((decoratedSig) => {
      try {
        return keypair.verify(txHash, Buffer.from(decoratedSig.signature.toXdrObject()));
      } catch {
        return false;
      }
    });

    if (!hasValidSignature) {
      return {
        valid: false,
        publicKey,
        nonceHex,
        error: 'Ed25519 signature verification failed for transaction hash.',
      };
    }

    return { valid: true, publicKey, nonceHex };
  } catch (err) {
    return {
      valid: false,
      publicKey: '',
      nonceHex: '',
      error: err instanceof Error ? err.message : 'Invalid signed XDR.',
    };
  }
}

export function createAttestationHash(payload: Record<string, unknown>): string {
  const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return digest;
}

export interface SorobanHealthStatus {
  healthy: boolean;
  network: string;
  rpcUrl: string;
  latestLedger: number | null;
  protocolVersion: number | null;
  checkedAtIso: string;
  error?: string;
}

let cachedHealth: { data: SorobanHealthStatus; expiresAt: number } | null = null;

export async function getSorobanHealth(config: AppConfig, forceRefresh = false): Promise<SorobanHealthStatus> {
  if (!forceRefresh && cachedHealth && Date.now() < cachedHealth.expiresAt) {
    return cachedHealth.data;
  }

  try {
    const server = new sorobanRpc.Server(config.stellarRpcUrl);
    const [health, ledger] = await Promise.all([server.getHealth(), server.getLatestLedger()]);
    const status: SorobanHealthStatus = {
      healthy: health.status === 'healthy',
      network: config.stellarNetwork,
      rpcUrl: config.stellarRpcUrl,
      latestLedger: ledger.sequence,
      protocolVersion: Number(ledger.protocolVersion) || null,
      checkedAtIso: new Date().toISOString(),
    };
    cachedHealth = { data: status, expiresAt: Date.now() + 15_000 };
    return status;
  } catch (err) {
    return {
      healthy: false,
      network: config.stellarNetwork,
      rpcUrl: config.stellarRpcUrl,
      latestLedger: null,
      protocolVersion: null,
      checkedAtIso: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Unable to reach Soroban RPC',
    };
  }
}

export interface AccountBalanceInfo {
  publicKey: string;
  funded: boolean;
  xlmBalance: string;
  sequence: string | null;
}

export async function getAccountBalance(
  config: AppConfig,
  publicKey: string
): Promise<AccountBalanceInfo> {
  if (!isValidStellarWalletAddress(publicKey)) {
    throw new Error('Invalid Stellar wallet address');
  }

  if (StrKey.isValidContract(publicKey)) {
    try {
      const server = new sorobanRpc.Server(config.stellarRpcUrl);
      let deployed = false;
      try {
        await server.getContractData(
          publicKey,
          xdr.ScVal.scvLedgerKeyContractInstance(),
          sorobanRpc.Durability.Persistent
        );
        deployed = true;
      } catch {
        deployed = false;
      }

      let xlmBalance = '0.0000000';
      try {
        const nativeSacId = Asset.native().contractId(config.stellarNetworkPassphrase);
        const balanceKey = xdr.ScVal.scvVec([
          xdr.ScVal.scvSymbol('Balance'),
          Address.fromString(publicKey).toScVal(),
        ]);
        const entry = await server.getContractData(
          nativeSacId,
          balanceKey,
          sorobanRpc.Durability.Persistent
        );
        if (entry.val instanceof xdr.LedgerEntryDataContractData) {
          const decoded = scValToNative(entry.val.contractData.val) as {
            amount?: bigint | number | string;
          };
          const rawAmount = BigInt(decoded?.amount ?? 0);
          xlmBalance = (Number(rawAmount) / 1e7).toFixed(7);
        }
      } catch {
        // Smart wallet may have 0 XLM SAC balance or reside on Mainnet
      }

      return {
        publicKey,
        funded: deployed || Number(xlmBalance) > 0,
        xlmBalance,
        sequence: null,
      };
    } catch {
      return { publicKey, funded: false, xlmBalance: '0.0000000', sequence: null };
    }
  }

  try {
    const response = await fetch(`${config.horizonUrl}/accounts/${encodeURIComponent(publicKey)}`);
    if (response.status === 404) {
      return { publicKey, funded: false, xlmBalance: '0.0000000', sequence: null };
    }
    if (!response.ok) {
      throw new Error(`Horizon HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      sequence?: string;
      balances?: Array<{ asset_type: string; balance: string }>;
    };
    const native = data.balances?.find((b) => b.asset_type === 'native')?.balance || '0.0000000';
    return {
      publicKey,
      funded: true,
      xlmBalance: native,
      sequence: data.sequence || null,
    };
  } catch {
    return { publicKey, funded: false, xlmBalance: '0.0000000', sequence: null };
  }
}
