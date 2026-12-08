import { app } from './app.js';
import { config } from './config.js';
import { closeDatabase, initializeDatabase } from './models/User.js';

await initializeDatabase();
const server = app.listen(config.port, () => {
  console.log(`Paper-trading demo API listening on port ${config.port}.`);
});

async function shutdown(signal) {
  console.log(`${signal} received; closing API.`);
  server.close(async (serverError) => {
    if (serverError) {
      console.error(serverError);
      process.exitCode = 1;
    }
    try {
      await closeDatabase();
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
