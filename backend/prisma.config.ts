import { defineConfig } from 'prisma/config';

// No datasource URL, on purpose. This schema describes only the few tables shared
// with Thali, so `prisma db push` / `migrate` would read every other Thali table as
// "removed" and try to drop it. Without a URL those commands cannot run.
// Notepad's own tables are created by `npm run db:migrate` (see migrations/).
export default defineConfig({ schema: 'prisma/schema.prisma' });
