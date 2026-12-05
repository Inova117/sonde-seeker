import type { Hono } from 'hono';
import type { AppDependencies } from '../server.js';
import { walletAddressSchema } from './validation.js';

export function registerWalletRoutes(app: Hono, deps: AppDependencies): void {
  app.get('/api/wallet/:address/mri', async (c) => {
    const addrParse = walletAddressSchema.safeParse(c.req.param('address'));
    if (!addrParse.success) {
      return c.json(
        { error: 'Invalid Solana wallet address', detail: addrParse.error.issues[0]?.message },
        400
      );
    }

    try {
      const report = await deps.walletMriService.analyzeWallet(addrParse.data);
      return c.json(report);
    } catch (err) {
      return c.json(
        {
          error: 'Failed to compute Wallet Portfolio MRI',
          detail: err instanceof Error ? err.message : 'Unknown error',
        },
        502
      );
    }
  });
}
