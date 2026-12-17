import { startServer } from '../server/index.mjs';
import { createServer } from 'vite';
const backend = await startServer({ host: '127.0.0.1', port: 0 });
const target = 'http://127.0.0.1:' + backend.port;
let vite;
try {
  vite = await createServer({ server: { proxy: { '/api': target, '/socket.io': { target, ws: true } } } });
  await vite.listen();
  vite.printUrls();
} catch (error) {
  await backend.close();
  throw error;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  await vite.close();
  await backend.close();
  process.exit(0);
});
