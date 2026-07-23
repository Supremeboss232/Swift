/**
 * SwiftJS – Database Trigger Social Auth Fallbacks Patch
 * Updates the handle_new_user trigger function to parse Google name metadata.
 */

const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { Client } = require('pg');

const DB_CONNECTION_STRING = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

const triggerAlterSQL = `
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

    -- Create profile row
    INSERT INTO public.profiles (id, first_name, last_name, email, phone, country, referral_code, referred_by, role, kyc_status)
    VALUES (new.id, first_nm, last_nm, new.email, ph, cntry, ref_code, ref_by_id, 'investor', 'pending');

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
  console.log("Connecting to Supabase database to update registration trigger...");
  const client = new Client({
    connectionString: DB_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log("Connected successfully!");

    console.log("Updating handle_new_user function...");
    await client.query(triggerAlterSQL);
    console.log("====================================================");
    console.log("✅ TRIGGER UPDATE PATCH APPLIED SUCCESSFULLY!");
    console.log("👉 handle_new_user database function updated.");
    console.log("====================================================");
  } catch (err) {
    console.error("❌ Patch application failed:", err.message);
  } finally {
    await client.end();
  }
}

applyPatch();
