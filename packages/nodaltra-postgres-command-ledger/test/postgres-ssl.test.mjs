import { X509Certificate } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresPool } from '../src/postgres-runtime.mjs';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SUPABASE_CA_PATH = path.join(PACKAGE_ROOT, 'prod-ca-2021.crt');
const CONNECTION_STRING = 'postgresql://postgres.project:ci-password@aws-0-ca-central-1.pooler.supabase.com:5432/postgres?sslmode=require&application_name=nodaltra-ssl-test&options=-c%20statement_timeout%3D5000';

test('PostgreSQL pool trusts the pinned Supabase CA and keeps TLS certificate verification enabled', async () => {
  const pool = await createPostgresPool({
    connectionString: CONNECTION_STRING,
    sslRootCertPath: SUPABASE_CA_PATH,
    max: 1
  });

  try {
    const parsedConnection = new URL(pool.options.connectionString);
    const certificate = new X509Certificate(pool.options.ssl.ca);

    assert.equal(pool.options.ssl.rejectUnauthorized, true);
    assert.equal(certificate.ca, true);
    assert.match(certificate.subject, /CN=Supabase Root 2021 CA/);
    assert.equal(parsedConnection.searchParams.has('sslmode'), false);
    assert.equal(parsedConnection.searchParams.has('sslrootcert'), false);
    assert.equal(parsedConnection.searchParams.has('sslcert'), false);
    assert.equal(parsedConnection.searchParams.has('sslkey'), false);
    assert.equal(parsedConnection.searchParams.get('application_name'), 'nodaltra-ssl-test');
    assert.equal(parsedConnection.searchParams.get('options'), '-c statement_timeout=5000');
    assert.equal(parsedConnection.hostname, 'aws-0-ca-central-1.pooler.supabase.com');
  } finally {
    await pool.end();
  }
});

test('PostgreSQL pool fails closed when an explicitly configured Supabase CA file is missing', async () => {
  await assert.rejects(
    createPostgresPool({
      connectionString: CONNECTION_STRING,
      sslRootCertPath: path.join(PACKAGE_ROOT, 'missing-supabase-root-ca.crt')
    }),
    error => error?.code === 'ENOENT'
  );
});
