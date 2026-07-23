// Force Node.js to resolve DNS queries using Google's public DNS (8.8.8.8)
// to prevent EAI_AGAIN host lookup failures on local internet providers.
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

// Using the pooler connection URL for Supabase PostgreSQL (IPv4 support)
const connectionString = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase_schema.sql'), 'utf8');
  
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log("Connecting to Supabase PostgreSQL database (direct non-pooling)...");
    await client.connect();
    console.log("Connected successfully!");

    console.log("Executing SQL migrations...");
    await client.query(sql);
    console.log("Database schema migrated successfully!");

  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    await client.end();
  }
}

main();
