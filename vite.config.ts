import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// One page, served from the root of play.conversationjs.dev (GitHub Pages, custom domain).
export default defineConfig({
    plugins: [react()],
    server: { host: '127.0.0.1', port: 5181 },
    test: {
        environment: 'jsdom',
        include: ['test/**/*.test.ts?(x)'],
        setupFiles: ['test/setup.ts'],
    },
});
