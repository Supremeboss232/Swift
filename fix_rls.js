/**
 * SwiftJS – PostgreSQL RLS Recursion Patch
 * Deploys the is_admin security definer function and updates RLS policies to prevent infinite loops.
 */

const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { Client } = require('pg');

const DB_CONNECTION_STRING = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

const rlsFixSQL = `
-- 1. Create the Security Definer function to query roles safely
CREATE OR REPLACE FUNCTION public.is_admin(user_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE id = user_id AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Drop existing recursive policies
DROP POLICY IF EXISTS "Admins can view all profiles." ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all wallets." ON public.wallets;
DROP POLICY IF EXISTS "Admins can view and update all investments." ON public.investments;
DROP POLICY IF EXISTS "Admins can view and manage all transactions." ON public.transactions;
DROP POLICY IF EXISTS "Only admins can modify configurations." ON public.plan_configs;

-- 3. Re-create RLS policies using the security definer function
CREATE POLICY "Admins can view all profiles." ON public.profiles FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Admins can view all wallets." ON public.wallets FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Admins can view and update all investments." ON public.investments FOR ALL USING (public.is_admin(auth.uid()));
CREATE POLICY "Admins can view and manage all transactions." ON public.transactions FOR ALL USING (public.is_admin(auth.uid()));
CREATE POLICY "Only admins can modify configurations." ON public.plan_configs FOR ALL USING (public.is_admin(auth.uid()));

-- Double check standard user RLS policies on tables
DROP POLICY IF EXISTS "Users can read own profile." ON public.profiles;
CREATE POLICY "Users can read own profile." ON public.profiles FOR SELECT USING (auth.uid() = id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can update own details." ON public.profiles;
CREATE POLICY "Users can update own details." ON public.profiles FOR UPDATE USING (auth.uid() = id OR public.is_admin(auth.uid()));
`;

async function applyPatch() {
  console.log("Connecting to Supabase database to apply RLS recursion patch...");
  const client = new Client({
    connectionString: DB_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log("Connected successfully!");

    console.log("Deploying is_admin function and updating RLS policies...");
    await client.query(rlsFixSQL);
    console.log("====================================================");
    console.log("✅ RLS RECURSION PATCH APPLIED SUCCESSFULLY!");
    console.log("👉 Infinite SELECT loops resolved.");
    console.log("====================================================");
  } catch (err) {
    console.error("❌ Patch application failed:", err.message);
  } finally {
    await client.end();
  }
}

applyPatch();
