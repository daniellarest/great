import 'dotenv/config';

const jwtSecret = process.env.JWT_SECRET;
if (
  !jwtSecret ||
  Buffer.byteLength(jwtSecret) < 32 ||
  jwtSecret.startsWith('replace-with-')
) {
  throw new Error(
    'JWT_SECRET must be a non-placeholder secret of at least 32 characters.',
  );
}

const databaseUrl =
  process.env.TURSO_DATABASE_URL ??
  (process.env.NODE_ENV === 'production' ? undefined : 'file:./local.db');
if (!databaseUrl) {
  throw new Error('TURSO_DATABASE_URL must be set in production.');
}
const databaseAuthToken = process.env.TURSO_AUTH_TOKEN;
if (process.env.NODE_ENV === 'production' && !databaseAuthToken) {
  throw new Error('TURSO_AUTH_TOKEN must be set in production.');
}

export const config = {
  port: Number.parseInt(process.env.PORT ?? '4000', 10),
  databaseUrl,
  databaseAuthToken,
  jwtSecret,
  clientOrigins: (process.env.CLIENT_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  nodeEnv: process.env.NODE_ENV ?? 'development',
};
