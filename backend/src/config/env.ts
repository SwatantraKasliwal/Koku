import './loadEnv';
import { z } from 'zod';

// Same variable names as Thali's backend/.env, so its values can be copied over.
const schema = z
  .object({
    PORT:             z.string().default('5050'),
    NODE_ENV:         z.enum(['development', 'production', 'test']).default('development'),
    DATABASE_URL:     z.string().min(1),
    JWT_SECRET:       z.string().min(1),
    JWT_EXPIRES_IN:   z.string().default('30d'),
    // Comma-separated browser origins allowed by CORS.
    CLIENT_URL:       z.string().default('http://localhost:3000'),
    GOOGLE_CLIENT_ID: z.string().min(1),
    // USDA FoodData Central key. Falls back to the heavily limited DEMO_KEY.
    FDC_API_KEY:      z.string().optional(),
    // Shared rate-limit store, needed only with more than one instance.
    REDIS_URL:        z.string().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV !== 'production') return;
    if (val.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 32 characters in production',
      });
    }
    if (!/sslmode=require|ssl=true|sslmode=verify/i.test(val.DATABASE_URL)) {
      console.warn('DATABASE_URL has no sslmode=require: database traffic may be unencrypted.');
    }
  });

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:\n', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export const allowedOrigins = env.CLIENT_URL.split(',').map(o => o.trim()).filter(Boolean);
