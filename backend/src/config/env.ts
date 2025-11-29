import dotenv from 'dotenv';
import { z } from 'zod';
import { StringValue } from 'ms';

dotenv.config();

const expiresInSchema = z.union([
  z.coerce.number().int().positive(),
  z.string().regex(/^\d+(ms|s|m|h|d|w|y)$/i, 'Invalid JWT_EXPIRES_IN format'),
]);

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  JWT_SECRET: z.string().min(1, 'JWT_SECRET is required'),
  JWT_EXPIRES_IN: expiresInSchema.default('1h'),
  DATABASE_PATH: z.string().default('data/app.db'),
  AUTH_USERS: z.string().optional(),
  PUBMED_API_KEY: z.string().optional(),
  PUBMED_TIMEOUT_MS: z.coerce.number().int().positive().default(4000),
  PUBMED_MAX_RETRIES: z.coerce.number().int().nonnegative().default(2),
  INVENTORY_CSV_PATH: z.string().default('../dados_produtos.csv'),
  PERPLEXITY_API_KEY: z.string().optional(),
  PERPLEXITY_MODEL: z.string().default('sonar'),
  PERPLEXITY_MAX_TOKENS: z.coerce.number().int().positive().default(2000),
  PERPLEXITY_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.7),
});

export interface EnvConfig {
  nodeEnv: string;
  port: number;
  jwtSecret: string;
  jwtExpiresIn: StringValue | number;
  databasePath: string;
  authUsersRaw?: string;
  pubmedApiKey?: string;
  pubmedTimeoutMs: number;
  pubmedMaxRetries: number;
  inventoryCsvPath: string;
  perplexityApiKey?: string;
  perplexityModel: string;
  perplexityMaxTokens: number;
  perplexityTemperature: number;
}

export const loadEnv = (): EnvConfig => {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid environment variables', {
      issues: parsed.error.flatten().fieldErrors,
    });
    throw new Error('Invalid environment variables');
  }
  const env = parsed.data;
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN as StringValue | number,
    databasePath: env.DATABASE_PATH,
    authUsersRaw: env.AUTH_USERS,
    pubmedApiKey: env.PUBMED_API_KEY,
    pubmedTimeoutMs: env.PUBMED_TIMEOUT_MS,
    pubmedMaxRetries: env.PUBMED_MAX_RETRIES,
    inventoryCsvPath: env.INVENTORY_CSV_PATH,
    perplexityApiKey: env.PERPLEXITY_API_KEY,
    perplexityModel: env.PERPLEXITY_MODEL,
    perplexityMaxTokens: env.PERPLEXITY_MAX_TOKENS,
    perplexityTemperature: env.PERPLEXITY_TEMPERATURE,
  };
};
