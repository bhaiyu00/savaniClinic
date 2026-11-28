import { createServer } from 'node:http';
import dotenv from 'dotenv';
import next from 'next';
import { initSocketServer } from './src/server/realtime/socket';
import { initializeClinicStore } from './src/server/db/index';

dotenv.config();

async function startServer() {
  await initializeClinicStore();

  const dev = process.env.NODE_ENV !== 'production';
  const hostname = '0.0.0.0';
  const port = Number(process.env.PORT || 3000);
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();
  const handleUpgrade = app.getUpgradeHandler();

  const server = createServer((req, res) => {
    void handle(req, res);
  });
  server.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/socket.io')) return;
    void handleUpgrade(req, socket, head).catch((err) => {
      console.error('Next.js WebSocket upgrade failed:', err);
      socket.destroy();
    });
  });
  initSocketServer(server);

  server.listen({ port, host: '::', ipv6Only: false }, () => {
    console.log(`[Savani Clinic] Next.js server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Savani Clinic:', err);
  process.exit(1);
});
