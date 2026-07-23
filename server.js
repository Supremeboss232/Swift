/**
 * SwiftJS – Local Development Server with Public DNS Resolution
 * Runs a static file server on http://localhost:3000 and automatically
 * deploys database tables to Supabase, bypassing local DNS issues by using Google DNS.
 */

// Force Node.js to resolve DNS queries using Google's public DNS (8.8.8.8)
// to prevent EAI_AGAIN host lookup failures on local internet providers.
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const http = require('http');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const PORT = process.env.PORT || 3000;
const DB_CONNECTION_STRING = "postgres://postgres.pgvijjpqbpekdwdwhymn:K7Pf7Jl0LUqTcXu7@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// ===== DATABASE AUTO-MIGRATIONS =====
async function runMigrations() {
  const sqlFile = path.join(__dirname, 'supabase_schema.sql');
  if (!fs.existsSync(sqlFile)) {
    console.log("⚠️ supabase_schema.sql not found. Skipping auto-migration.");
    return;
  }

  const sql = fs.readFileSync(sqlFile, 'utf8');
  const client = new Client({
    connectionString: DB_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log("\n====================================================");
    console.log("⚙️  Checking database connection & deploying schema...");
    
    // Resolve DNS lookup first to log progress
    await new Promise((resolve, reject) => {
      dns.resolve4('aws-0-us-east-1.pooler.supabase.com', (err, addresses) => {
        if (err) {
          reject(err);
        } else {
          console.log(`📡 Database hostname resolved to: ${addresses[0]}`);
          resolve(addresses);
        }
      });
    });

    await client.connect();
    console.log("✅ Connected successfully to Supabase PostgreSQL!");

    console.log("🚀 Executing database migrations (Tables, Triggers, RLS)...");
    await client.query(sql);
    console.log("🎉 Database schema deployed/verified successfully!");
    console.log("====================================================\n");
  } catch (err) {
    console.error("❌ Migration failed on startup:", err.message);
    console.log("⚠️  Continuing server startup despite migration fail...\n");
  } finally {
    await client.end();
  }
}

// ===== HTTP STATIC FILE SERVER =====
const server = http.createServer((req, res) => {
  // --- SMTP SERVER PASSWORD RESET API ---
  if (req.method === 'POST' && req.url.startsWith('/api/forgot-password')) {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      try {
        const payload = JSON.parse(body);
        const email = payload.email ? payload.email.trim() : '';

        if (!email) {
          return res.end(JSON.stringify({ ok: false, error: 'Email address is required.' }));
        }

        // Initialize Supabase admin inside endpoint to generate links
        const { createClient } = require('@supabase/supabase-js');
        const SUPABASE_URL = "https://pgvijjpqbpekdwdwhymn.supabase.co";
        const SUPABASE_SERVICE_ROLE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBndmlqanBxYnBla2R3ZHdoeW1uIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4Mjk5MDk3NiwiZXhwIjoyMDk4NTY2OTc2fQ.WhTCYYnrJwbtL9uPRh90V3up6aGaXkeZ0afDGNkZB3w";
        const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE);

        // 1. Verify user exists in Supabase Auth registry first
        const { data: { users }, error: listError } = await supabaseAdmin.auth.admin.listUsers();
        if (listError) {
          return res.end(JSON.stringify({ ok: false, error: 'Auth lookup failed: ' + listError.message }));
        }

        const authUser = users.find(u => u.email.toLowerCase() === email.toLowerCase());
        if (!authUser) {
          return res.end(JSON.stringify({ ok: false, error: 'No account found with this email address.' }));
        }

        // 2. Check if a profile row exists in PostgreSQL profiles table
        const { data: profile, error: dbError } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('id', authUser.id)
          .maybeSingle();

        if (dbError) {
          return res.end(JSON.stringify({ ok: false, error: 'Database check failed: ' + dbError.message }));
        }

        // Self-heal: If user exists in Auth but has no profiles/wallets rows, insert them immediately
        if (!profile) {
          console.log(`🔧 Self-healing: Creating missing profile and wallet for ${email} (${authUser.id})`);
          
          const first_nm = authUser.user_metadata?.firstName || 'User';
          const last_nm  = authUser.user_metadata?.lastName || 'Investor';
          const ph       = authUser.user_metadata?.phone || '';
          const cntry    = authUser.user_metadata?.country || 'United Kingdom';
          const ref_code = 'REC-' + Math.random().toString(36).substring(2, 7).toUpperCase();

          const { error: profInsError } = await supabaseAdmin.from('profiles').insert({
            id: authUser.id,
            first_name: first_nm,
            last_name: last_nm,
            email: email,
            phone: ph,
            country: cntry,
            referral_code: ref_code,
            role: 'investor',
            kyc_status: 'pending'
          });

          if (profInsError) {
            return res.end(JSON.stringify({ ok: false, error: 'Self-healing profile creation failed: ' + profInsError.message }));
          }

          const { error: walInsError } = await supabaseAdmin.from('wallets').insert({
            user_id: authUser.id,
            balance: 0.00,
            total_deposited: 0.00,
            total_withdrawn: 0.00,
            total_profit: 0.00,
            referral_earnings: 0.00,
            pending_withdrawals: 0.00
          });

          if (walInsError) {
            return res.end(JSON.stringify({ ok: false, error: 'Self-healing wallet creation failed: ' + walInsError.message }));
          }
          console.log(`✅ Self-healing completed for ${email}`);
        }

        // 2. Generate the recovery link
        const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
          type: 'recovery',
          email: email,
          options: { redirectTo: 'http://localhost:3000/auth.html#reset-password' }
        });

        if (linkError || !linkData || !linkData.properties) {
          return res.end(JSON.stringify({ ok: false, error: linkError ? linkError.message : 'Failed to generate link.' }));
        }

        const recoveryLink = linkData.properties.action_link;

        // 3. Send email via SMTP (Nodemailer using user Gmail credentials)
        const nodemailer = require('nodemailer');
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: 'SwiftlyJS@gmail.com',
            pass: 'nvze kzsy qvly eohy'
          }
        });

        const mailOptions = {
          from: '"SwiftJS Security" <SwiftlyJS@gmail.com>',
          to: email,
          subject: 'Reset Your SwiftJS Password 🔑',
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #06082a; color: #ffffff;">
              <h2 style="color: #00c6ff; text-align: center;">SwiftJS Password Recovery</h2>
              <p style="color: #b9beca;">Hello,</p>
              <p style="color: #b9beca;">We received a request to reset the password for your SwiftJS investment account. Click the button below to set a new password:</p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="${recoveryLink}" style="background: linear-gradient(135deg, #0052d4, #4364f7, #6fb1fc); color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block; box-shadow: 0 4px 15px rgba(0,82,212,0.4);">Reset Password</a>
              </div>
              <p style="color: #b9beca;">If you did not request this change, you can safely ignore this email. Your password will remain unchanged.</p>
              <hr style="border: 0; border-top: 1px solid #1f2937; margin: 20px 0;" />
              <p style="font-size: 11px; color: #9ca3af; text-align: center;">This is an automated security notification from SwiftJS. Please do not reply directly to this email.</p>
            </div>
          `
        };

        await transporter.sendMail(mailOptions);
        res.end(JSON.stringify({ ok: true }));

      } catch (err) {
        console.error("Forgot password API failed:", err);
        res.end(JSON.stringify({ ok: false, error: 'SMTP Send failed: ' + err.message }));
      }
    });
    return;
  }

  // --- SMTP WELCOME EMAIL API ---
  if (req.method === 'POST' && req.url.startsWith('/api/welcome-email')) {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      try {
        const payload = JSON.parse(body);
        const { email, firstName } = payload;

        if (!email) {
          return res.end(JSON.stringify({ ok: false, error: 'Email is required.' }));
        }

        const name = firstName || 'Investor';

        // Send welcome email via SMTP
        const nodemailer = require('nodemailer');
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: 'SwiftlyJS@gmail.com',
            pass: 'nvze kzsy qvly eohy'
          }
        });

        const mailOptions = {
          from: '"SwiftJS Welcome" <SwiftlyJS@gmail.com>',
          to: email,
          subject: 'Welcome to SwiftJS! 🚀',
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #06082a; color: #ffffff;">
              <h2 style="color: #00c6ff; text-align: center;">Welcome to SwiftJS, ${name}!</h2>
              <p style="color: #b9beca;">Your account is successfully registered and active. Get ready to grow your wealth with premium daily returns!</p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="http://localhost:3000/auth.html" style="background: linear-gradient(135deg, #0052d4, #4364f7, #6fb1fc); color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block; box-shadow: 0 4px 15px rgba(0,82,212,0.4);">Access Your Dashboard</a>
              </div>
              <p style="color: #b9beca;">Secure your account by setting a security withdrawal PIN inside your dashboard Settings panel immediately.</p>
              <hr style="border: 0; border-top: 1px solid #1f2937; margin: 20px 0;" />
              <p style="font-size: 11px; color: #9ca3af; text-align: center;">This is an automated notification from SwiftJS. Please do not reply directly to this email.</p>
            </div>
          `
        };

        await transporter.sendMail(mailOptions);
        res.end(JSON.stringify({ ok: true }));

      } catch (err) {
        console.error("Welcome email failed:", err);
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // --- SMTP PASSWORD CHANGE WARNING API ---
  if (req.method === 'POST' && req.url.startsWith('/api/change-password')) {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      try {
        const payload = JSON.parse(body);
        const { userId, email, newPassword } = payload;

        if (!userId || !newPassword) {
          return res.end(JSON.stringify({ ok: false, error: 'User details and password are required.' }));
        }

        // Initialize Supabase admin inside endpoint to perform changes
        const { createClient } = require('@supabase/supabase-js');
        const SUPABASE_URL = "https://pgvijjpqbpekdwdwhymn.supabase.co";
        const SUPABASE_SERVICE_ROLE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBndmlqanBxYnBla2R3ZHdoeW1uIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4Mjk5MDk3NiwiZXhwIjoyMDk4NTY2OTc2fQ.WhTCYYnrJwbtL9uPRh90V3up6aGaXkeZ0afDGNkZB3w";
        const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE);

        // 1. Update user password in auth system
        const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          password: newPassword
        });

        if (updateError) {
          return res.end(JSON.stringify({ ok: false, error: updateError.message }));
        }

        // 2. Fetch email if not supplied
        let userEmail = email;
        if (!userEmail) {
          const { data: userObj } = await supabaseAdmin.auth.admin.getUserById(userId);
          if (userObj && userObj.user) userEmail = userObj.user.email;
        }

        // 3. Send "Password Changed" alert email via SMTP
        if (userEmail) {
          const nodemailer = require('nodemailer');
          const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
              user: 'SwiftlyJS@gmail.com',
              pass: 'nvze kzsy qvly eohy'
            }
          });

          const mailOptions = {
            from: '"SwiftJS Security" <SwiftlyJS@gmail.com>',
            to: userEmail,
            subject: 'Security Alert: Password Changed 🔒',
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #06082a; color: #ffffff;">
                <h2 style="color: #ff5252; text-align: center;">Security Notification</h2>
                <p style="color: #b9beca;">Hello,</p>
                <p style="color: #b9beca;">This is a security confirmation that the password for your SwiftJS account has been successfully changed.</p>
                <p style="color: #b9beca; font-weight: bold;">If you initiated this change, no further action is required.</p>
                <p style="color: #ff5252; font-weight: bold;">If you did not make this change, please contact support immediately to lock your account.</p>
                <hr style="border: 0; border-top: 1px solid #1f2937; margin: 20px 0;" />
                <p style="font-size: 11px; color: #9ca3af; text-align: center;">This is an automated security notification from SwiftJS. Please do not reply directly to this email.</p>
              </div>
            `
          };

          await transporter.sendMail(mailOptions);
        }

        res.end(JSON.stringify({ ok: true }));

      } catch (err) {
        console.error("Change password API failed:", err);
        res.end(JSON.stringify({ ok: false, error: 'SMTP alert failed: ' + err.message }));
      }
    });
    return;
  }

  let filePath = path.join(__dirname, req.url === '/' ? 'index.html' : req.url);
  
  const qIndex = filePath.indexOf('?');
  if (qIndex !== -1) filePath = filePath.substring(0, qIndex);
  const hIndex = filePath.indexOf('#');
  if (hIndex !== -1) filePath = filePath.substring(0, hIndex);

  const ext = path.extname(filePath);
  let contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        fs.readFile(path.join(__dirname, '404.html'), (err404, content404) => {
          res.writeHead(404, { 'Content-Type': 'text/html' });
          res.end(content404 || '<h1>404 Not Found</h1>', 'utf-8');
        });
      } else {
        res.writeHead(500);
        res.end(`Server Error: ${err.code}`);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

// ===== STARTUP PIPELINE =====
async function start() {
  await runMigrations();

  server.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`🚀 SwiftJS dev server running at:`);
    console.log(`   👉 http://localhost:${PORT}`);
    console.log(`====================================================`);
  });
}

start();
