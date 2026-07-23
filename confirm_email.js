/**
 * SwiftJS – Email Confirmation Bypass
 * Programmatically confirms your email address in Supabase Auth using the admin API.
 */

const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = "https://pgvijjpqbpekdwdwhymn.supabase.co";
const SUPABASE_SERVICE_ROLE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBndmlqanBxYnBla2R3ZHdoeW1uIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4Mjk5MDk3NiwiZXhwIjoyMDk4NTY2OTc2fQ.WhTCYYnrJwbtL9uPRh90V3up6aGaXkeZ0afDGNkZB3w";

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE);

async function confirmEmail() {
  try {
    const { data: { users }, error: listError } = await supabase.auth.admin.listUsers();
    if (listError) throw listError;

    const user = users.find(u => u.email === "supremercyworld@gmail.com");
    if (!user) {
      console.log("❌ User supremercyworld@gmail.com not found in Auth directory.");
      return;
    }

    // Set email as confirmed programmatically
    const { error: confirmError } = await supabase.auth.admin.updateUserById(user.id, {
      email_confirm: true
    });

    if (confirmError) throw confirmError;

    console.log("====================================================");
    console.log("✅ EMAIL ADDRESS CONFIRMED SUCCESSFULLY!");
    console.log("👉 Email: supremercyworld@gmail.com");
    console.log("👉 Status: Confirmed (Active)");
    console.log("====================================================");

  } catch (err) {
    console.error("❌ Failed to confirm email:", err.message);
  }
}

confirmEmail();
