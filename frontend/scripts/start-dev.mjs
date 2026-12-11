/* global console */
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});

await server.listen();
console.log('Vite server running at:');
server.printUrls();
