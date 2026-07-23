/**
 * SwiftJS – KYC Enum Default State Patch
 * Inserts 'unsubmitted' to the kyc_status enum, sets it as the default for new users,
 * and fixes existing user profiles.
 */

const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { Client } = require('pg');

const DB_CONNECTION_STRING = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

const enumFixSQL = `
-- 1. Add 'unsubmitted' value to kyc_status enum (if not exists)
-- In PG, ALTER TYPE ADD VALUE cannot run inside a transaction block, so we run it directly or check.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'unsubmitted' AND enumtypid = 'kyc_status'::regtype) THEN
        ALTER TYPE kyc_status ADD VALUE 'unsubmitted' BEFORE 'pending';
    END IF;
END$$;

-- 2. Alter profiles table default value
ALTER TABLE public.profiles ALTER COLUMN kyc_status SET DEFAULT 'unsubmitted';

-- 3. Update existing users who have NOT uploaded documents yet to 'unsubmitted'
UPDATE public.profiles SET kyc_status = 'unsubmitted' WHERE kyc_document_url IS NULL OR kyc_document_url = '';
`;

async function applyPatch() {
  console.log("Connecting to Supabase database to patch KYC enum default value...");
  const client = new Client({
    connectionString: DB_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log("Connected successfully!");

    console.log("Adding 'unsubmitted' to kyc_status and updating column defaults...");
    await client.query(enumFixSQL);
    console.log("====================================================");
    console.log("✅ KYC DEFAULT ENUM PATCH APPLIED SUCCESSFULLY!");
    console.log("👉 kyc_status defaults updated.");
    console.log("====================================================");
  } catch (err) {
    console.error("❌ Patch application failed:", err.message);
  } finally {
    await client.end();
  }
}

applyPatch();
