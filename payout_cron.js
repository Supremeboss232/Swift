/**
 * SwiftJS – Daily Payout Cron Engine
 * Runs at 00:00 UTC daily to distribute profits and handle mature plans.
 * Deploy this on Render, Heroku, or trigger it via a serverless cron job (e.g. Cron-Job.org).
 */

// Force Node.js to resolve DNS queries using Google's public DNS (8.8.8.8)
// to prevent EAI_AGAIN host lookup failures on local internet providers.
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { Pool } = require('pg');

const connectionString = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";
const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false }
});

async function runDailyPayout() {
  console.log(`[${new Date().toISOString()}] Starting daily payout cron job...`);
  
  const client = await pool.connect();
  
  try {
    // Start transaction block
    await client.query('BEGIN');

    // 1. Fetch all active investments
    const { rows: investments } = await client.query(
      `SELECT * FROM public.investments WHERE status = 'active'`
    );

    console.log(`Found ${investments.length} active investments to process.`);

    for (const inv of investments) {
      const now = new Date();
      const startDate = new Date(inv.start_date);
      const endDate = new Date(inv.end_date);
      
      // Calculate elapsed days since start or last sync
      const totalElapsedDays = Math.floor((now - startDate) / 86400000);
      const targetDays = inv.days;
      
      // Calculate daily profit increment
      const dailyIncrement = parseFloat(inv.daily_profit);
      
      // Check if plan has matured today
      const isMatured = now >= endDate;
      
      console.log(`Processing Investment ${inv.id} for User ${inv.user_id}:`);
      console.log(` - Daily increment: $${dailyIncrement.toFixed(2)}`);
      console.log(` - Plan matured: ${isMatured}`);

      // A. Credit daily profit increment to wallet and total earnings
      await client.query(
        `UPDATE public.wallets 
         SET balance = balance + $1, 
             total_profit = total_profit + $1 
         WHERE user_id = $2`,
        [dailyIncrement, inv.user_id]
      );

      // B. Log the profit transaction in ledger
      await client.query(
        `INSERT INTO public.transactions (user_id, type, description, amount, fee, net, status, date)
         VALUES ($1, 'profit', $2, $3, 0.00, $3, 'completed', NOW())`,
        [inv.user_id, `${inv.plan_name} Plan Daily Return`, dailyIncrement]
      );

      // C. Update investment record profit synced
      await client.query(
        `UPDATE public.investments 
         SET profit_synced = profit_synced + $1 
         WHERE id = $2`,
        [dailyIncrement, inv.id]
      );

      // D. Handle Plan Maturity
      if (isMatured) {
        console.log(` - Finalizing maturity for Investment ${inv.id}. Returning principal: $${inv.amount}`);
        
        // Return initial principal capital back to wallet balance
        await client.query(
          `UPDATE public.wallets 
           SET balance = balance + $1 
           WHERE user_id = $2`,
          [inv.amount, inv.user_id]
        );

        // Update investment status to completed
        await client.query(
          `UPDATE public.investments 
           SET status = 'completed' 
           WHERE id = $1`,
          [inv.id]
        );

        // Insert maturity notification
        await client.query(
          `INSERT INTO public.notifications (user_id, type, icon, title, body)
           VALUES ($1, 'success', 'fa-trophy', 'Investment Plan Matured! 🎉', $2)`,
          [inv.user_id, `Your ${inv.plan_name} plan has completed. Capital principal of $${parseFloat(inv.amount).toFixed(2)} returned.`]
        );

        // Log principal return in ledger
        await client.query(
          `INSERT INTO public.transactions (user_id, type, description, amount, fee, net, status, date)
           VALUES ($1, 'deposit', $2, $3, 0.00, $3, 'completed', NOW())`,
          [inv.user_id, `${inv.plan_name} Plan - Principal Returned`, inv.amount]
        );
      }
    }

    // Commit transaction
    await client.query('COMMIT');
    console.log("Daily payout cron job completed successfully!");

  } catch (err) {
    await client.query('ROLLBACK');
    console.error("Cron job transaction failed, rolled back changes:", err);
  } finally {
    client.release();
  }
}

// Execute job
runDailyPayout().then(() => pool.end());
