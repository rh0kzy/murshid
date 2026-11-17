import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  // Seed command for `prisma db seed` / `prisma migrate reset`.
  migrations: {
    seed: 'ts-node prisma/seed.ts',
  },
});
