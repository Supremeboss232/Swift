/**
 * SwiftJS – Supabase Diagnostics & Admin Seeder
 * Connects via Service Role Key to diagnose profiles, wallets, and triggers.
 * Bypasses local network issues and verifies/seeds your account.
 */

// Force Node.js to resolve DNS queries using Google's public DNS
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = "https://pgvijjpqbpekdwdwhymn.supabase.co";
// Service Role Key bypasses all RLS policies and triggers admin functions
const SUPABASE_SERVICE_ROLE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBndmlqanBxYnBla2R3ZHdoeW1uIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4Mjk5MDk3NiwiZXhwIjoyMDk4NTY2OTc2fQ.WhTCYYnrJwbtL9uPRh90V3up6aGaXkeZ0afDGNkZB3w";

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

const TARGET_EMAIL = "supremercyworld@gmail.com";
const TARGET_PASSWORD = "Password1234!"; // We will ensure this password is set

async function debugAndSeed() {
  console.log("====================================================");
  console.log("🔍 Running SwiftJS Supabase Diagnostics...");
  console.log("====================================================\n");

  try {
    // 1. Fetch all Auth users
    console.log("1. Checking registered users in Supabase Auth...");
    const { data: { users }, error: listError } = await supabase.auth.admin.listUsers();
    
    if (listError) {
      throw new Error(`Failed to list auth users: ${listError.message}`);
    }

    const targetUser = users.find(u => u.email === TARGET_EMAIL);

    let userId;

    if (targetUser) {
      userId = targetUser.id;
      console.log(`✅ Found Auth User: ${TARGET_EMAIL} (UID: ${userId})`);
      
      // Update password to ensure it matches
      console.log("Updating password to default: Password1234!");
      await supabase.auth.admin.updateUserById(userId, { password: TARGET_PASSWORD });
    } else {
      console.log(`❌ Auth User ${TARGET_EMAIL} not found. Creating user account...`);
      const { data: { user }, error: createError } = await supabase.auth.admin.createUser({
        email: TARGET_EMAIL,
        password: TARGET_PASSWORD,
        email_confirm: true,
        user_metadata: {
          firstName: "Supreme",
          lastName: "User",
          country: "United Kingdom",
          phone: "+447700900077"
        }
      });

      if (createError) {
        throw new Error(`Failed to create auth user: ${createError.message}`);
      }

      userId = user.id;
      console.log(`✅ Created Auth User (UID: ${userId})`);
    }

    // 2. Check Profiles Table
    console.log("\n2. Checking Profiles table in PostgreSQL...");
    const { data: profile, error: profError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (profError) {
      console.log(`❌ Profiles check error: ${profError.message}`);
      console.log("Creating profiles row manually...");
    }

    if (!profile) {
      console.log(`❌ No Profile row found for UID ${userId}. Inserting profile...`);
      const { error: insError } = await supabase
        .from('profiles')
        .insert({
          id: userId,
          first_name: "Supreme",
          last_name: "User",
          email: TARGET_EMAIL,
          phone: "+447700900077",
          country: "United Kingdom",
          referral_code: "SUP-SEED",
          role: "admin", // Mark as admin so you get the full Admin Portal access!
          kyc_status: "verified"
        });

      if (insError) {
        throw new Error(`Failed to insert profile row: ${insError.message}`);
      }
      console.log("✅ Created Profile row (Marked as Admin & KYC Verified!)");
    } else {
      console.log("✅ Profile row exists.");
      // Ensure role is admin
      if (profile.role !== 'admin') {
        console.log("Elevating user role to 'admin'...");
        await supabase.from('profiles').update({ role: 'admin', kyc_status: 'verified' }).eq('id', userId);
        console.log("✅ Role elevated successfully.");
      }
    }

    // 3. Check Wallets Table
    console.log("\n3. Checking Wallets table...");
    const { data: wallet, error: walError } = await supabase
      .from('wallets')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (!wallet) {
      console.log(`❌ No Wallet row found for UID ${userId}. Inserting wallet...`);
      const { error: insWalError } = await supabase
        .from('wallets')
        .insert({
          user_id: userId,
          balance: 50000.00, // Seed with $50k test balance!
          total_deposited: 50000.00,
          total_withdrawn: 0.00,
          total_profit: 0.00,
          referral_earnings: 0.00,
          pending_withdrawals: 0.00
        });

      if (insWalError) {
        throw new Error(`Failed to insert wallet row: ${insWalError.message}`);
      }
      console.log("✅ Created Wallet row (Seeded with $50,000.00 test balance!)");
    } else {
      console.log("✅ Wallet row exists.");
      // Add balance if empty for test preview
      if (parseFloat(wallet.balance) < 100) {
        console.log("Seeding balance to $50,000.00...");
        await supabase.from('wallets').update({ balance: 50000.00, total_deposited: 50000.00 }).eq('user_id', userId);
        console.log("✅ Seeded wallet balance.");
      }
    }

    console.log("\n====================================================");
    console.log("🎉 DIAGNOSTICS & SEEDING COMPLETED SUCCESSFULLY!");
    console.log(`👉 Email: ${TARGET_EMAIL}`);
    console.log(`👉 Password: ${TARGET_PASSWORD}`);
    console.log("👉 Account level: Super Admin (Elevated)");
    console.log("👉 Wallet balance: $50,000.00 (Seeded)");
    console.log("====================================================");

  } catch (err) {
    console.error("\n❌ Diagnostics failed:", err.message);
  }
}

debugAndSeed();
