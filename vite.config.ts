import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './', // relative paths, so the build works under any GitHub Pages sub-path
  server: { port: 3000 },
  test: { include: ['tests/**/*.test.ts'] },
});
