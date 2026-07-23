/**
 * SwiftJS – KYC Default State Fix
 * Changes column defaults to 'rejected' (representing incomplete/unsubmitted),
 * updates database trigger, and corrects existing empty user accounts.
 */

const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { Client } = require('pg');

const DB_CONNECTION_STRING = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

const fixSQL = `
-- 1. Alter default column value in profiles table
ALTER TABLE public.profiles ALTER COLUMN kyc_status SET DEFAULT 'rejected';

-- 2. Update existing users who have not uploaded documents yet to 'rejected'
UPDATE public.profiles SET kyc_status = 'rejected' WHERE kyc_document_url IS NULL OR kyc_document_url = '';

-- 3. Redeploy trigger function handle_new_user to set kyc_status to 'rejected' on insert
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    ref_code VARCHAR(50);
    ref_by_id UUID;
    first_nm VARCHAR(100);
    last_nm VARCHAR(100);
    cntry VARCHAR(100);
    ph VARCHAR(50);
    ref_code_input VARCHAR(50);
BEGIN
    -- Extract metadata supplied during register signup (including social OAuth provider fallbacks)
    first_nm := COALESCE(new.raw_user_meta_data->>'firstName', new.raw_user_meta_data->>'given_name', 'User');
    last_nm  := COALESCE(new.raw_user_meta_data->>'lastName', new.raw_user_meta_data->>'family_name', 'Investor');
    cntry    := COALESCE(new.raw_user_meta_data->>'country', 'United Kingdom');
    ph       := COALESCE(new.raw_user_meta_data->>'phone', '');
    ref_code_input := new.raw_user_meta_data->>'referralCode';

    -- Generate a unique referral code
    ref_code := UPPER(SUBSTRING(first_nm, 1, 3)) || '-' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 4);

    -- Check if referrer exists
    IF ref_code_input IS NOT NULL AND ref_code_input <> '' THEN
        SELECT id INTO ref_by_id FROM public.profiles WHERE referral_code = UPPER(ref_code_input) LIMIT 1;
    END IF;

    -- Create profile row with 'rejected' default kyc status (meaning not submitted/incomplete)
    INSERT INTO public.profiles (id, first_name, last_name, email, phone, country, referral_code, referred_by, role, kyc_status)
    VALUES (new.id, first_nm, last_nm, new.email, ph, cntry, ref_code, ref_by_id, 'investor', 'rejected');

    -- Create empty wallet row
    INSERT INTO public.wallets (user_id, balance, total_deposited, total_withdrawn, total_profit, referral_earnings, pending_withdrawals)
    VALUES (new.id, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00);

    -- Create welcome notification
    INSERT INTO public.notifications (user_id, type, icon, title, body)
    VALUES (new.id, 'success', 'fa-gift', 'Welcome to SwiftJS! 🎉', 'Your account is live. Secure it by setting a Withdrawal PIN in Settings.');

    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
`;

async function applyPatch() {
  console.log("Connecting to Supabase database to patch KYC default state...");
  const client = new Client({
    connectionString: DB_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log("Connected successfully!");

    console.log("Setting kyc_status default to 'rejected' and updating trigger...");
    await client.query(fixSQL);
    console.log("====================================================");
    console.log("✅ KYC DEFAULT STATE PATCH APPLIED SUCCESSFULLY!");
    console.log("👉 profiles and handle_new_user trigger updated.");
    console.log("====================================================");
  } catch (err) {
    console.error("❌ Patch application failed:", err.message);
  } finally {
    await client.end();
  }
}

applyPatch();
