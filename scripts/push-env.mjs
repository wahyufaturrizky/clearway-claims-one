// Sends the hosted demo settings from .env to Vercel. Prints names only, never values.
// Usage: node scripts/push-env.mjs [--check]
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2')]),
);

// Neon's connection string holds the user and password, but the Java driver wants them separately.
// Any prefix is accepted, including one pasted in twice.
const url = new URL(`postgresql://${env.DATABASE_URL.split('://').pop()}`);
const user = url.username ? decodeURIComponent(url.username) : env.DATABASE_USER;
const password = url.password ? decodeURIComponent(url.password) : env.DATABASE_PASSWORD;
// Database migrations need a session-level lock, which Neon's connection pooler does not support.
const host = url.hostname.replace('-pooler.', '.');

const settings = {
  SPRING_PROFILES_ACTIVE: 'prod',
  MESSAGING_MODE: 'direct',
  DATABASE_URL: `jdbc:postgresql://${host}${url.port ? `:${url.port}` : ''}${url.pathname}?sslmode=require`,
  DATABASE_USER: user,
  DATABASE_PASSWORD: password,
  // A new secret each time. Anyone signed in has to sign in again.
  JWT_SECRET: randomBytes(48).toString('base64url'),
};
// Optional: a hosted model for the assistant.
for (const name of ['ASSISTANT_URL', 'ASSISTANT_API_KEY', 'ASSISTANT_MODEL']) if (env[name]) settings[name] = env[name];

const missing = Object.entries(settings).filter(([, value]) => !value || value.startsWith('your-')).map(([name]) => name);
if (missing.length || host.startsWith('your-host')) {
  console.error(`Missing in .env: ${missing.join(', ') || 'DATABASE_URL'}`);
  process.exit(1);
}

for (const [name, value] of Object.entries(settings)) {
  if (process.argv.includes('--check')) {
    console.log(`${name}: ready`);
    continue;
  }
  const result = spawnSync('npx', ['-y', 'vercel@69.2.0', 'env', 'add', name, '--environment', 'production', '--force', '--sensitive', '--yes'], {
    input: value, encoding: 'utf8',
  });
  if (result.status !== 0) {
    console.error(`${name}: failed. Check that you are signed in with: npx vercel login`);
    console.error(result.stderr?.replaceAll(value, '[hidden]'));
    process.exit(1);
  }
  console.log(`${name}: saved`);
}
if (!process.argv.includes('--check')) console.log('All settings are on Vercel. They apply from the next deployment.');
