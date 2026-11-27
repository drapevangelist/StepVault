import crypto from 'crypto';
import { StrKey } from '@stellar/stellar-sdk';

export interface AppConfig {
  port: number;
  appUrl: string;
  adminWallets: string[];
  jwtSecret: string;
  tokenEncryptionKey: Buffer;
  stellarNetwork: string;
  stellarRpcUrl: string;
  stellarNetworkPassphrase: string;
  horizonUrl: string;
  stellarOracleSecretConfigured: boolean;
  sorobanContractId: string;
  sorobanContractValid: boolean;
  veilAppId: string;
  googleClientId: string;
  googleClientSecret: string;
  googleHealthConfigured: boolean;
  googleCallbackUrl: string;
}

const runtimeFallbackJwtSecret = crypto.randomBytes(32).toString('hex');
const runtimeFallbackEncryptionKey = crypto.randomBytes(32);

export function isValidStellarWalletAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);
}

function parseAdminWallets(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && isValidStellarWalletAddress(entry));
}

function deriveEncryptionKey(raw: string | undefined): Buffer {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return runtimeFallbackEncryptionKey;
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return crypto.createHash('sha256').update(trimmed, 'utf8').digest();
}

export function loadConfig(): AppConfig {
  const network = (process.env.STELLAR_NETWORK || 'TESTNET').trim().toUpperCase();
  const rpcUrl = (process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org').trim();
  const passphrase = (
    process.env.STELLAR_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015'
  ).trim();
  const horizonUrl =
    network === 'PUBLIC' || network === 'MAINNET'
      ? 'https://horizon.stellar.org'
      : 'https://horizon-testnet.stellar.org';

  const oracleSecret = (process.env.STELLAR_ORACLE_SECRET || '').trim();
  const oracleValid = oracleSecret.length > 0 && StrKey.isValidEd25519SecretSeed(oracleSecret);

  const contractId = (process.env.SOROBAN_CONTRACT_ID || '').trim();
  const contractValid = contractId.length > 0 && StrKey.isValidContract(contractId);

  const veilAppId = (process.env.VEIL_APP_ID || process.env.VITE_VEIL_APP_ID || '').trim();
  const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : '';
  const appUrl = (process.env.APP_URL || vercelUrl || 'http://localhost:3000')
    .trim()
    .replace(/\/+$/, '');

  return {
    port: Number(process.env.PORT) || 3000,
    appUrl,
    adminWallets: parseAdminWallets(process.env.ADMIN_WALLETS),
    jwtSecret: (process.env.JWT_SECRET || '').trim() || runtimeFallbackJwtSecret,
    tokenEncryptionKey: deriveEncryptionKey(process.env.TOKEN_ENCRYPTION_KEY),
    stellarNetwork: network,
    stellarRpcUrl: rpcUrl,
    stellarNetworkPassphrase: passphrase,
    horizonUrl,
    stellarOracleSecretConfigured: oracleValid,
    sorobanContractId: contractId,
    sorobanContractValid: contractValid,
    veilAppId,
    googleClientId,
    googleClientSecret,
    googleHealthConfigured: Boolean(googleClientId && googleClientSecret),
    googleCallbackUrl: `${appUrl}/api/health/google/callback`,
  };
}
