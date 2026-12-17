import { APP_VERSION } from '@/lib/version';

export const dynamic = 'force-static';
export const GET = () => Response.json({ build: process.env.BUILD_ID, version: APP_VERSION });
