import app from './app';
import { env } from './config/env';
import { prisma } from './db/client';
import { startJobs } from './notify/jobs';

async function start() {
  try {
    await prisma.$connect();
    const port = Number(env.PORT);
    app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
    startJobs();
  } catch (err) {
    console.error('Failed to start:', err);
    process.exit(1);
  }
}

start();
