/**
 * SwiftJS – KYC Database Columns Patch
 * Adds kyc_document_url and kyc_selfie_url to public.profiles table.
 */

const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { Client } = require('pg');

const DB_CONNECTION_STRING = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

const kycAlterSQL = `
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_document_url TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_selfie_url TEXT;
`;

async function applyPatch() {
  console.log("Connecting to Supabase database to add KYC document columns...");
  const client = new Client({
    connectionString: DB_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log("Connected successfully!");

    console.log("Adding kyc_document_url and kyc_selfie_url columns to profiles table...");
    await client.query(kycAlterSQL);
    console.log("====================================================");
    console.log("✅ KYC DATABASE PATCH APPLIED SUCCESSFULLY!");
    console.log("👉 profiles table updated.");
    console.log("====================================================");
  } catch (err) {
    console.error("❌ Patch application failed:", err.message);
  } finally {
    await client.end();
  }
}

applyPatch();
