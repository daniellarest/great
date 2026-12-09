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

export const config = {
  port: Number.parseInt(process.env.PORT ?? '4000', 10),
  jwtSecret,
  clientOrigins: (process.env.CLIENT_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  nodeEnv: process.env.NODE_ENV ?? 'development',
};
