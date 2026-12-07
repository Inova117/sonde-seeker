import { z } from 'zod';

export const SOLANA_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const mintSchema = z
  .string()
  .regex(SOLANA_ADDRESS_REGEX, 'Invalid Solana Base58 mint address');

export const walletAddressSchema = z
  .string()
  .regex(SOLANA_ADDRESS_REGEX, 'Invalid Solana Base58 wallet address');

export const roundTripQuerySchema = z.object({
  mint: mintSchema,
  sizeSol: z.coerce.number().min(0.01).max(500),
  slippageBps: z.coerce.number().int().min(10).max(5000).default(150),
});

export const swapPrepareSchema = z.object({
  userPublicKey: walletAddressSchema,
  outputMint: mintSchema,
  sizeSol: z.number().min(0.01).max(500),
  slippageBps: z.number().int().min(10).max(2500).default(150),
  quoteId: z.string().min(8).max(120).optional(),
  expectedRouteFingerprint: z.string().length(64).optional(),
});

export const guardrailEvaluateSchema = z.object({
  mint: mintSchema,
  tradeSizeSol: z.number().min(0.01).max(1000).default(1),
  policy: z
    .object({
      minSafetyScore: z.number().min(0).max(100).optional(),
      maxFrictionBps: z.number().int().min(10).max(10000).optional(),
      maxWashScore: z.number().min(0).max(100).optional(),
      blockToken2022PermanentDelegate: z.boolean().optional(),
      blockActiveMintAuthority: z.boolean().optional(),
      blockActiveFreezeAuthority: z.boolean().optional(),
    })
    .optional(),
});

export const watchlistUpsertSchema = z.object({
  mint: mintSchema,
  symbol: z.string().min(1).max(24),
  name: z.string().min(1).max(80),
  imageUrl: z.string().url().nullable().optional(),
  minSurvivalScore: z.number().min(0).max(100).optional(),
  maxRtLossPct: z.number().min(0.5).max(50).optional(),
  maxWashScore: z.number().min(10).max(100).optional(),
});
