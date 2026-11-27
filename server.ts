import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { StrKey } from '@stellar/stellar-sdk';
import { createServer as createViteServer } from 'vite';
import { isValidStellarWalletAddress, loadConfig } from './server/config.ts';
import {
  AuthenticatedRequest,
  canClaimPreviewAdmin,
  claimPreviewAdmin,
  clearSessionCookie,
  createAdminMiddleware,
  createAuthMiddleware,
  createSignedOAuthState,
  isSafeCookieMutation,
  isWalletAdmin,
  setSessionCookie,
  signSessionToken,
  verifySignedOAuthState,
} from './server/auth.ts';
import {
  AccountNotLinkedError,
  buildGoogleHealthAuthUrl,
  handleGoogleHealthCallback,
  syncUserStepsFromGoogleHealth,
} from './server/googleHealth.ts';
import {
  buildSep10ChallengeXdr,
  extractAndVerifySep10Xdr,
  getAccountBalance,
  getOraclePublicInfo,
  getSorobanHealth,
} from './server/stellar.ts';
import { getStore } from './server/store.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortenPublicKey(pk: string): string {
  if (pk.length <= 10) return pk;
  return `${pk.slice(0, 4)}...${pk.slice(-4)}`;
}

async function startServer() {
  const config = loadConfig();
  const store = getStore();
  const app = express();

  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.use(express.json({ limit: '256kb' }));

  const requireAuth = createAuthMiddleware(config);
  const requireAdmin = createAdminMiddleware((wallet, routePath) => {
    store.addAuditLog(wallet, 'UNAUTHORIZED_ADMIN_ATTEMPT', routePath, '403 Forbidden');
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, network: config.stellarNetwork });
  });

  app.get('/api/status', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    const [soroban, oracle] = await Promise.all([
      getSorobanHealth(config, forceRefresh),
      Promise.resolve(getOraclePublicInfo()),
    ]);

    res.json({
      env: {
        stellarNetwork: config.stellarNetwork,
        stellarRpcUrl: config.stellarRpcUrl,
        stellarNetworkPassphrase: config.stellarNetworkPassphrase,
        horizonUrl: config.horizonUrl,
        oraclePublicKey: oracle.oraclePublicKey,
        oracleMode: oracle.mode,
        sorobanContractId: config.sorobanContractValid ? config.sorobanContractId : null,
        veilAppId: config.veilAppId || null,
        adminWalletsCount: config.adminWallets.length,
        canClaimPreviewAdmin: canClaimPreviewAdmin(config),
        googleHealthConfigured: config.googleHealthConfigured,
        googleCallbackUrl: config.googleCallbackUrl,
      },
      soroban,
    });
  });

  app.get('/api/stellar/account/:publicKey', async (req, res) => {
    const publicKey = String(req.params.publicKey || '').trim();
    if (!isValidStellarWalletAddress(publicKey)) {
      res.status(400).json({ error: 'Invalid Stellar wallet address.' });
      return;
    }
    try {
      const balance = await getAccountBalance(config, publicKey);
      res.json(balance);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to query Stellar network.',
      });
    }
  });

  // Veil Connect Passkey Smart Wallet Auth (C... Soroban wallet contract)
  app.post('/api/auth/veil', (req, res) => {
    if (!isSafeCookieMutation(req)) {
      res.status(403).json({ error: 'Cross-site request verification failed.' });
      return;
    }

    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const rawNetwork = typeof req.body?.network === 'string' ? req.body.network.trim().toLowerCase() : '';
    const walletNetwork = rawNetwork === 'mainnet' || rawNetwork === 'testnet' ? rawNetwork : 'testnet';

    if (!StrKey.isValidContract(address)) {
      res.status(400).json({
        error: 'Veil Connect must return a valid Stellar C... smart wallet contract address.',
      });
      return;
    }

    const userRecord = store.ensureUser(address);
    const isAdmin = isWalletAdmin(config, address);
    const role = isAdmin ? 'ADMIN' : 'USER';

    const token = signSessionToken(config, {
      publicKey: address,
      role,
      authMethod: 'VEIL_CONNECT',
      walletNetwork,
    });

    setSessionCookie(req, res, token);

    res.json({
      user: {
        publicKey: address,
        role,
        nickname: userRecord.nickname,
        authMethod: 'VEIL_CONNECT',
        walletNetwork,
      },
    });
  });

  // SEP-10 Sequence "0" Challenge Auth
  app.post('/api/auth/challenge', (req, res) => {
    const publicKey = typeof req.body?.publicKey === 'string' ? req.body.publicKey.trim() : '';
    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      res.status(400).json({ error: 'Provide a valid Stellar G... public key.' });
      return;
    }

    const challenge = store.createAuthChallenge(publicKey);
    const challengeXdr = buildSep10ChallengeXdr(config, publicKey, challenge.nonce);

    res.json({
      nonce: challenge.nonce,
      challengeXdr,
      expiresAt: challenge.expiresAt,
      networkPassphrase: config.stellarNetworkPassphrase,
    });
  });

  app.post('/api/auth/verify', (req, res) => {
    const signedXdr = typeof req.body?.signedXdr === 'string' ? req.body.signedXdr.trim() : '';
    if (!signedXdr) {
      res.status(400).json({ error: 'Missing signed SEP-10 transaction XDR.' });
      return;
    }

    const verified = extractAndVerifySep10Xdr(config, signedXdr);
    if (!verified.valid) {
      res.status(401).json({ error: verified.error || 'SEP-10 verification failed.' });
      return;
    }

    const consumed = store.consumeAuthChallenge(verified.publicKey, verified.nonceHex);
    if (!consumed) {
      res.status(401).json({ error: 'SEP-10 challenge expired, used, or invalid.' });
      return;
    }

    const userRecord = store.ensureUser(verified.publicKey);
    const isAdmin = isWalletAdmin(config, verified.publicKey);
    const role = isAdmin ? 'ADMIN' : 'USER';

    const token = signSessionToken(config, {
      publicKey: verified.publicKey,
      role,
      authMethod: 'SEP10',
      walletNetwork: config.stellarNetwork.toLowerCase(),
    });

    setSessionCookie(req, res, token);

    res.json({
      user: {
        publicKey: verified.publicKey,
        role,
        nickname: userRecord.nickname,
        authMethod: 'SEP10',
        walletNetwork: config.stellarNetwork.toLowerCase(),
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ loggedOut: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    const userRecord = store.ensureUser(auth.publicKey);
    const participations = store.getParticipantsForWallet(auth.publicKey);
    res.json({
      user: {
        publicKey: auth.publicKey,
        role: auth.role,
        nickname: userRecord.nickname,
        authMethod: auth.authMethod,
        walletNetwork: auth.walletNetwork,
      },
      participations,
    });
  });

  app.post('/api/auth/claim-preview-admin', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    if (config.adminWallets.length > 0) {
      res.status(403).json({
        error: 'ADMIN_WALLETS is configured; preview claim is disabled.',
      });
      return;
    }
    const claimed = claimPreviewAdmin(config, auth.publicKey);
    if (!claimed) {
      res.status(409).json({
        error: 'Preview admin role has already been claimed by another wallet.',
      });
      return;
    }

    const token = signSessionToken(config, {
      publicKey: auth.publicKey,
      role: 'ADMIN',
    });
    setSessionCookie(req, res, token);
    store.addAuditLog(auth.publicKey, 'CLAIM_PREVIEW_ADMIN', auth.publicKey, 'Preview session');
    res.json({ role: 'ADMIN' });
  });

  // Google Health API v4 OAuth & Sync
  app.get('/api/health/google/connect', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!config.googleHealthConfigured) {
      res.status(400).json({
        error: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured in server secrets.',
      });
      return;
    }
    const state = createSignedOAuthState(config, req.auth!.publicKey);
    const url = buildGoogleHealthAuthUrl(config, state);
    res.json({ url, callbackUrl: config.googleCallbackUrl });
  });

  app.get(
    ['/api/health/google/callback', '/api/health/google/callback/'],
    async (req, res) => {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

      if (oauthError) {
        res.status(400).send(`
          <!doctype html>
          <html><body style="font-family:sans-serif;padding:24px;color:#0f172a;">
            <h3>Google Health Connection Cancelled</h3>
            <p>${escapeHtml(oauthError)}</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'GOOGLE_HEALTH_OAUTH_ERROR', error: ${JSON.stringify(oauthError)} }, '*');
                window.close();
              }
            </script>
          </body></html>
        `);
        return;
      }

      const publicKey = verifySignedOAuthState(config, state);
      if (!publicKey || !code || !config.googleHealthConfigured) {
        res.status(400).send('Invalid Google Health OAuth state or authorization code.');
        return;
      }

      try {
        await handleGoogleHealthCallback(config, store, code, publicKey);
        res.send(`
          <!doctype html>
          <html><body style="font-family:sans-serif;padding:24px;color:#0f172a;">
            <p>Google Health connected successfully. Returning to StepVault...</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'GOOGLE_HEALTH_OAUTH_SUCCESS' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
          </body></html>
        `);
      } catch (err) {
        const isNotLinked = err instanceof AccountNotLinkedError;
        const message =
          err instanceof Error ? err.message : 'Unable to link Google Health account.';
        res.status(isNotLinked ? 400 : 502).send(`
          <!doctype html>
          <html><body style="font-family:sans-serif;padding:24px;color:#0f172a;">
            <h3>${isNotLinked ? 'Google Health Account Not Linked' : 'Google Health Connection Error'}</h3>
            <p>${escapeHtml(message)}</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({
                  type: 'GOOGLE_HEALTH_OAUTH_ERROR',
                  code: ${JSON.stringify(isNotLinked ? 'ACCOUNT_NOT_LINKED' : 'OAUTH_ERROR')},
                  error: ${JSON.stringify(message)}
                }, '*');
              }
            </script>
          </body></html>
        `);
      }
    }
  );

  app.get('/api/user/health/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = store.ensureUser(req.auth!.publicKey);
    res.json({
      connected: user.healthConnected,
      healthAccountLinked: user.healthAccountLinked,
      lastSyncedAt: user.lastSyncedAt,
      googleConfigured: config.googleHealthConfigured,
      callbackUrl: config.googleCallbackUrl,
    });
  });

  app.delete('/api/user/health/disconnect', requireAuth, (req: AuthenticatedRequest, res) => {
    store.removeHealthConnection(req.auth!.publicKey);
    res.json({ disconnected: true });
  });

  app.post(
    '/api/user/challenges/:id/sync',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const challengeId = String(req.params.id || '').trim();
      const challenge = store.getChallengeById(challengeId);
      if (!challenge) {
        res.status(404).json({ error: 'Challenge not found.' });
        return;
      }

      const participant = store
        .getParticipantsForChallenge(challengeId)
        .find((p) => p.publicKey === req.auth!.publicKey);
      if (!participant) {
        res.status(403).json({ error: 'Join this challenge before syncing steps.' });
        return;
      }

      try {
        const result = await syncUserStepsFromGoogleHealth(
          config,
          store,
          req.auth!.publicKey,
          challenge
        );
        const dailySteps = store.getDailyStepsForUser(challengeId, req.auth!.publicKey);
        const updatedParticipants = store.getParticipantsForWallet(req.auth!.publicKey);
        res.json({
          syncedDays: result.syncedDays,
          flaggedDays: result.flaggedDays,
          dailySteps,
          participations: updatedParticipants,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to sync steps from Google Health.',
        });
      }
    }
  );

  // Challenges Public & Participant Routes (Sanitized — never exposes PII, tokens, or fraud_flags)
  app.get('/api/challenges', (_req, res) => {
    res.json({ challenges: store.getChallenges() });
  });

  app.get('/api/challenges/:id', (req: AuthenticatedRequest, res) => {
    const challengeId = String(req.params.id || '').trim();
    const challenge = store.getChallengeById(challengeId);
    if (!challenge) {
      res.status(404).json({ error: 'Challenge not found.' });
      return;
    }

    const participants = store.getParticipantsForChallenge(challengeId);
    const leaderboard = participants
      .map((p) => {
        const user = store.getUser(p.publicKey);
        return {
          id: p.id,
          displayName: user?.nickname || shortenPublicKey(p.publicKey),
          maskedWallet: shortenPublicKey(p.publicKey),
          isSelf: req.auth?.publicKey === p.publicKey,
          daysCompleted: p.daysCompleted,
          durationDays: challenge.durationDays,
          payoutUsdc: p.payoutUsdc,
          claimed: p.claimed,
        };
      })
      .sort((a, b) => b.daysCompleted - a.daysCompleted);

    res.json({ challenge, leaderboard });
  });

  app.get(
    '/api/user/challenges/:id/steps',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const challengeId = String(req.params.id || '').trim();
      const steps = store.getDailyStepsForUser(challengeId, req.auth!.publicKey);
      res.json({ dailySteps: steps });
    }
  );

  app.post('/api/challenges', requireAuth, (req: AuthenticatedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const dailyStepTarget = Number(req.body?.dailyStepTarget);
    const durationDays = Number(req.body?.durationDays);
    const stakeAmountUsdc = Number(req.body?.stakeAmountUsdc);
    const startMode =
      req.body?.startMode === 'scheduled_tomorrow' ? 'scheduled_tomorrow' : 'immediate';

    if (!title || title.length < 4) {
      res.status(400).json({ error: 'Pool title must be at least 4 characters.' });
      return;
    }
    if (
      !Number.isInteger(dailyStepTarget) ||
      dailyStepTarget < 3000 ||
      dailyStepTarget > 10000
    ) {
      res.status(400).json({
        error: 'dailyStepTarget must be an integer between 3,000 and 10,000 steps.',
      });
      return;
    }
    if (!Number.isInteger(durationDays) || durationDays < 5 || durationDays > 30) {
      res.status(400).json({
        error: 'durationDays must be an integer between 5 and 30 days.',
      });
      return;
    }
    if (!Number.isFinite(stakeAmountUsdc) || stakeAmountUsdc < 5 || stakeAmountUsdc > 10000) {
      res.status(400).json({
        error: 'stakeAmountUsdc must be between 5 and 10,000 USDC.',
      });
      return;
    }

    const challenge = store.createChallenge({
      title,
      createdBy: req.auth!.publicKey,
      stakeAmountUsdc: Number(stakeAmountUsdc.toFixed(2)),
      durationDays,
      dailyStepTarget,
      startMode,
    });

    if (req.auth!.role === 'ADMIN') {
      store.addAuditLog(
        req.auth!.publicKey,
        'CREATE_CHALLENGE',
        challenge.id,
        `${durationDays}d · ${dailyStepTarget} steps/day · ${stakeAmountUsdc} USDC`
      );
    }

    res.status(201).json({
      challenge,
      challenges: store.getChallenges(),
      participations: store.getParticipantsForWallet(req.auth!.publicKey),
    });
  });

  app.post('/api/challenges/:id/join', requireAuth, (req: AuthenticatedRequest, res) => {
    const challengeId = String(req.params.id || '').trim();
    try {
      const participant = store.joinChallenge(challengeId, req.auth!.publicKey);
      res.json({
        participant,
        challenges: store.getChallenges(),
        participations: store.getParticipantsForWallet(req.auth!.publicKey),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to join challenge.',
      });
    }
  });

  app.post('/api/challenges/:id/claim', requireAuth, (req: AuthenticatedRequest, res) => {
    const challengeId = String(req.params.id || '').trim();
    try {
      const participant = store.claimPayout(challengeId, req.auth!.publicKey);
      res.json({
        participant,
        participations: store.getParticipantsForWallet(req.auth!.publicKey),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to claim payout.',
      });
    }
  });

  // Strict Admin-Only Endpoints
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    const challenges = store.getChallenges();
    const fraudFlags = store.getFraudFlags();
    const users = store.getAllPrivateUsers();
    const auditLogs = store.getAuditLogs();

    res.json({
      challenges,
      fraudFlags,
      users,
      auditLogs,
    });
  });

  app.patch(
    '/api/admin/fraud-flags/:id',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res) => {
      const flagId = String(req.params.id || '').trim();
      const decision = req.body?.decision;
      if (decision !== 'APPROVED' && decision !== 'REJECTED') {
        res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
        return;
      }
      try {
        const flag = store.reviewFraudFlag(flagId, decision, req.auth!.publicKey);
        res.json({
          flag,
          fraudFlags: store.getFraudFlags(),
          auditLogs: store.getAuditLogs(),
        });
      } catch (err) {
        res.status(404).json({
          error: err instanceof Error ? err.message : 'Flag not found.',
        });
      }
    }
  );

  app.post(
    '/api/admin/challenges/:id/settle',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res) => {
      const challengeId = String(req.params.id || '').trim();
      try {
        const challenge = store.settleChallenge(challengeId, req.auth!.publicKey);
        res.json({
          challenge,
          challenges: store.getChallenges(),
          auditLogs: store.getAuditLogs(),
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to settle challenge.',
        });
      }
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`StepVault server listening on http://0.0.0.0:${config.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start StepVault server:', err);
  process.exit(1);
});
