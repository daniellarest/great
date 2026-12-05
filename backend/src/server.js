import mongoose from 'mongoose';
import { app } from './app.js';
import { config } from './config.js';
import { User } from './models/User.js';

await mongoose.connect(config.mongoUri);
await User.init();
const server = app.listen(config.port, () => {
  console.log(`Paper-trading demo API listening on port ${config.port}.`);
});

async function shutdown(signal) {
  console.log(`${signal} received; closing API and MongoDB connection.`);
  server.close(async (serverError) => {
    if (serverError) {
      console.error(serverError);
      process.exitCode = 1;
    }
    try {
      await mongoose.disconnect();
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
