import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env';
import { prisma } from '../db/client';
import { TOKEN_AUDIENCE } from '../middleware/auth';

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
}

export class AuthError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);

// `tv` binds the token to the user's current tokenVersion: bumping that column
// revokes every issued token, in Thali and here.
export function signToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ sub: userId, tv: tokenVersion }, env.JWT_SECRET, {
    audience: TOKEN_AUDIENCE,
    expiresIn: env.JWT_EXPIRES_IN,
  } as jwt.SignOptions);
}

/** Verify a Google ID token, then find or create the (shared) Thali user. */
export async function googleLogin(credential: string): Promise<{ token: string; user: AuthUser }> {
  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch (err) {
    console.warn('[auth] Google token rejected:', (err as Error).message);
    throw new AuthError(401, 'Google sign-in could not be verified. Please try again.');
  }
  // The email links to an existing account, so it must be one Google has verified.
  if (!payload?.sub || !payload.email || !payload.email_verified) {
    throw new AuthError(401, 'This Google account has no verified email address');
  }

  const googleSub = payload.sub;
  const email = payload.email.toLowerCase();

  let user = await prisma.user.findUnique({ where: { googleSub } });
  if (!user) user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({ data: { email, googleSub, name: payload.name ?? null } });
  } else if (!user.googleSub) {
    user = await prisma.user.update({ where: { id: user.id }, data: { googleSub } });
  }

  // Whatever was logged in Thali since the history was copied. Signing in still works
  // without it, and the next sign-in tries again.
  try {
    await prisma.$executeRaw`SELECT notepad.catch_up_from_thali(${user.id}::uuid)`;
  } catch (err) {
    console.error('[auth] Could not catch up from Thali:', (err as Error).message);
  }

  return {
    token: signToken(user.id, user.tokenVersion),
    user: { id: user.id, email: user.email, name: user.name },
  };
}

export async function getMe(userId: string): Promise<AuthUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true },
  });
  if (!user) throw new AuthError(404, 'User not found');
  return user;
}
