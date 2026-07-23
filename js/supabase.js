/**
 * SwiftJS – Unified Supabase Client Adapter (Production Core)
 * Single script containing DB client, Auth helpers, and UI hooks connected to PostgreSQL
 */

"use strict";

(function() {
  const SUPABASE_URL = "https://pgvijjpqbpekdwdwhymn.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBndmlqanBxYnBla2R3ZHdoeW1uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI5OTA5NzYsImV4cCI6MjA5ODU2Njk3Nn0.LrBRmSSgcsaZfoTdeiu9GQPksZtk8YxIVnRyu3X5oIk";

  // Initialize Supabase Client (scoped inside IIFE)
  const supabase = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

  // ─── INVESTMENT PLANS ────────────────────────────────────────────────────────
  const PLANS = {
    starter:  { key:'starter',  name:'Starter',  dailyRate:0.05, days:7,  min:200,   max:999,    icon:'fa-seedling', color:'#00c6ff', gradient:'linear-gradient(135deg,#0052d4,#00c6ff)' },
    standard: { key:'standard', name:'Standard', dailyRate:0.10, days:14, min:1000,  max:4999,   icon:'fa-rocket',   color:'#a78bfa', gradient:'linear-gradient(135deg,#7c3aed,#a78bfa)' },
    premium:  { key:'premium',  name:'Premium',  dailyRate:0.15, days:30, min:5000,  max:999999, icon:'fa-crown',    color:'#ffd600', gradient:'linear-gradient(135deg,#f7971e,#ffd200)' },
  };

  const CRYPTO_WALLETS = {
    btc:  { name:'Bitcoin',   symbol:'BTC',  icon:'fa-bitcoin',    iconClass:'fab', prefix:'bc1q',   len:42, fee:'~$1.50' },
    eth:  { name:'Ethereum',  symbol:'ETH',  icon:'fa-ethereum',   iconClass:'fab', prefix:'0x',     len:42, fee:'~$3.00' },
    usdt: { name:'USDT',      symbol:'USDT', icon:'fa-dollar-sign', iconClass:'fa', prefix:'T',      len:34, fee:'~$1.00', note:'TRC-20' },
    bnb:  { name:'BNB',       symbol:'BNB',  icon:'fa-coins',       iconClass:'fa', prefix:'bnb1',   len:41, fee:'~$0.50' },
    sol:  { name:'Solana',    symbol:'SOL',  icon:'fa-sun',         iconClass:'fa', prefix:'',       len:44, fee:'~$0.01' },
  };

  // ─── UTILITIES ────────────────────────────────────────────────────────────────
  const Utils = {
    uuid() {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      });
    },

    hashPassword(pw) {
      let h = 5381;
      for (let i = 0; i < pw.length; i++) h = ((h << 5) + h) ^ pw.charCodeAt(i);
      return (h >>> 0).toString(36);
    },

    formatMoney(n) {
      return '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    formatDate(iso) {
      return new Date(iso).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' });
    },

    formatDateTime(iso) {
      return new Date(iso).toLocaleString('en-GB', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
    },

    timeAgo(iso) {
      const diff = Date.now() - new Date(iso).getTime();
      const mins  = Math.floor(diff / 60000);
      const hours = Math.floor(diff / 3600000);
      const days  = Math.floor(diff / 86400000);
      if (mins < 1)  return 'just now';
      if (mins < 60) return `${mins}m ago`;
      if (hours < 24) return `${hours}h ago`;
      if (days < 7)  return `${days}d ago`;
      return Utils.formatDate(iso);
    },

    daysRemaining(endIso) {
      return Math.max(0, Math.ceil((new Date(endIso) - Date.now()) / 86400000));
    },

    progressPercent(startIso, endIso) {
      const start = new Date(startIso).getTime();
      const end   = new Date(endIso).getTime();
      return Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
    },

    genReferralCode(name) {
      const prefix = ((name || 'SWT').replace(/\s+/g, '').toUpperCase()).slice(0, 3);
      return `${prefix}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
    },

    genWalletAddress(crypto) {
      const c = CRYPTO_WALLETS[crypto] || CRYPTO_WALLETS.btc;
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789';
      let addr = c.prefix;
      const need = c.len - c.prefix.length;
      for (let i = 0; i < need; i++) addr += chars[Math.floor(Math.random() * chars.length)];
      return addr;
    },

    clamp(v, min, max) { return Math.min(max, Math.max(min, v)); },

    debounce(fn, ms) {
      let t;
      return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    },

    toast(msg, type = 'success') {
      const el = document.getElementById('toast');
      if (!el) return;
      const icons = { success: 'fa-check-circle', error: 'fa-circle-xmark', info: 'fa-circle-info', warning: 'fa-triangle-exclamation' };
      const colors = { success: '#00e676', error: '#ff5252', info: '#00c6ff', warning: '#ff9800' };
      el.querySelector('.t-icon').innerHTML = `<i class="fa ${icons[type]||icons.success}" style="color:${colors[type]||colors.success}"></i>`;
      el.querySelector('.t-msg').textContent = msg;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 3600);
    },

    async requireAuth() {
      const session = await DB.getSession();
      if (!session) {
        window.location.href = 'auth.html';
        return false;
      }
      return true;
    },

    async requireGuest() {
      const session = await DB.getSession();
      if (session) {
        const user = await DB.getUserById(session.user.id);
        if (user && user.role === 'admin') {
          window.location.href = 'admin.html';
        } else {
          window.location.href = 'dashboard.html';
        }
        return false;
      }
      return true;
    }
  };

  // ─── DATABASE ADAPTER ─────────────────────────────────────────────────────────
  const DB = {
    // ── SESSION ──
    async getSession() {
      if (!supabase) return null;
      const { data } = await supabase.auth.getSession();
      return data?.session || null;
    },

    async getCurrentUser() {
      const session = await DB.getSession();
      if (!session) return null;
      return await DB.getUserById(session.user.id);
    },

    // ── USERS ──
    async getUserById(id) {
      if (!supabase) return null;
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', id)
        .single();
      
      if (!data) return null;
      // Map snake_case database columns to camelCase JS properties
      return {
        id: data.id,
        firstName: data.first_name,
        lastName: data.last_name,
        email: data.email,
        phone: data.phone,
        country: data.country,
        referralCode: data.referral_code,
        referredBy: data.referred_by,
        kycStatus: data.kyc_status,
        role: data.role,
        createdAt: data.created_at,
        pin: data.pin_hash,
        twoFA: data.two_fa,
        kycDocumentUrl: data.kyc_document_url,
        kycSelfieUrl: data.kyc_selfie_url
      };
    },

    async getUsers() {
      if (!supabase) return [];
      const { data } = await supabase.from('profiles').select('*');
      return (data || []).map(u => ({
        id: u.id,
        firstName: u.first_name,
        lastName: u.last_name,
        email: u.email,
        phone: u.phone,
        country: u.country,
        referralCode: u.referral_code,
        referredBy: u.referred_by,
        kycStatus: u.kyc_status,
        role: u.role,
        createdAt: u.created_at,
        kycDocumentUrl: u.kyc_document_url,
        kycSelfieUrl: u.kyc_selfie_url
      }));
    },

    async updateUser(id, updates) {
      if (!supabase) return null;
      const mapped = {};
      if (updates.firstName !== undefined) mapped.first_name = updates.firstName;
      if (updates.lastName !== undefined) mapped.last_name = updates.lastName;
      if (updates.phone !== undefined) mapped.phone = updates.phone;
      if (updates.country !== undefined) mapped.country = updates.country;
      if (updates.kycStatus !== undefined) mapped.kyc_status = updates.kycStatus;
      if (updates.twoFA !== undefined) mapped.two_fa = updates.twoFA;
      if (updates.pin !== undefined) mapped.pin_hash = updates.pin;
      if (updates.kycDocumentUrl !== undefined) mapped.kyc_document_url = updates.kycDocumentUrl;
      if (updates.kycSelfieUrl !== undefined) mapped.kyc_selfie_url = updates.kycSelfieUrl;

      const { data } = await supabase
        .from('profiles')
        .update(mapped)
        .eq('id', id)
        .select()
        .single();

      return data;
    },

    // ── WALLET ──
    async getWallet(uid) {
      if (!supabase) return null;
      const { data } = await supabase
        .from('wallets')
        .select('*')
        .eq('user_id', uid)
        .single();

      if (!data) return { balance: 0, totalDeposited: 0, totalWithdrawn: 0, totalProfit: 0, referralEarnings: 0, pendingWithdrawals: 0 };
      
      return {
        balance: parseFloat(data.balance),
        totalDeposited: parseFloat(data.total_deposited),
        totalWithdrawn: parseFloat(data.total_withdrawn),
        totalProfit: parseFloat(data.total_profit),
        referralEarnings: parseFloat(data.referral_earnings),
        pendingWithdrawals: parseFloat(data.pending_withdrawals)
      };
    },

    async updateWallet(uid, walletUpdates) {
      if (!supabase) return null;
      const mapped = {};
      if (walletUpdates.balance !== undefined) mapped.balance = walletUpdates.balance;
      if (walletUpdates.totalDeposited !== undefined) mapped.total_deposited = walletUpdates.totalDeposited;
      if (walletUpdates.totalWithdrawn !== undefined) mapped.total_withdrawn = walletUpdates.totalWithdrawn;
      if (walletUpdates.totalProfit !== undefined) mapped.total_profit = walletUpdates.totalProfit;
      if (walletUpdates.referralEarnings !== undefined) mapped.referral_earnings = walletUpdates.referralEarnings;
      if (walletUpdates.pendingWithdrawals !== undefined) mapped.pending_withdrawals = walletUpdates.pendingWithdrawals;

      const { data } = await supabase
        .from('wallets')
        .update(mapped)
        .eq('user_id', uid)
        .select()
        .single();
      
      return data;
    },

    // ── INVESTMENTS ──
    async getInvestments(uid) {
      if (!supabase) return [];
      const { data } = await supabase
        .from('investments')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false });

      return (data || []).map(i => ({
        id: i.id,
        userId: i.user_id,
        plan: i.plan_key,
        planName: i.plan_name,
        amount: parseFloat(i.amount),
        dailyRate: parseFloat(i.daily_rate),
        days: i.days,
        dailyProfit: parseFloat(i.daily_profit),
        totalReturn: parseFloat(i.total_return),
        startDate: i.start_date,
        endDate: i.end_date,
        crypto: i.crypto,
        status: i.status,
        profitSynced: parseFloat(i.profit_synced)
      }));
    },

    async addInvestment(uid, data) {
      if (!supabase) return null;
      const { data: inv } = await supabase
        .from('investments')
        .insert({
          user_id: uid,
          plan_key: data.plan,
          plan_name: data.planName,
          amount: data.amount,
          daily_rate: data.dailyRate,
          days: data.days,
          daily_profit: data.dailyProfit,
          total_return: data.totalReturn,
          crypto: data.crypto,
          status: data.status || 'active',
          profit_synced: data.profitSynced || 0.00,
          start_date: data.startDate,
          end_date: data.endDate
        })
        .select()
        .single();

      return inv;
    },

    // ── TRANSACTIONS ──
    async getTransactions(uid) {
      if (!supabase) return [];
      const { data } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', uid)
        .order('date', { ascending: false });

      return (data || []).map(t => ({
        id: t.id,
        userId: t.user_id,
        type: t.type,
        description: t.description,
        amount: parseFloat(t.amount),
        fee: parseFloat(t.fee),
        net: parseFloat(t.net),
        crypto: t.crypto,
        address: t.address,
        status: t.status,
        date: t.date
      }));
    },

    async addTransaction(uid, data) {
      if (!supabase) return null;
      const { data: tx } = await supabase
        .from('transactions')
        .insert({
          user_id: uid,
          type: data.type,
          description: data.description,
          amount: data.amount,
          fee: data.fee || 0.00,
          net: data.net || data.amount,
          crypto: data.crypto,
          address: data.address,
          status: data.status || 'pending'
        })
        .select()
        .single();

      return tx;
    },

    // ── REFERRALS ──
    async getReferrals(uid) {
      if (!supabase) return [];
      const { data } = await supabase
        .from('referrals')
        .select('*')
        .eq('referrer_id', uid)
        .order('created_at', { ascending: false });

      return (data || []).map(r => ({
        id: r.id,
        name: r.referred_name,
        email: r.referred_email,
        deposit: parseFloat(r.deposit_amount),
        commission: parseFloat(r.commission_earned),
        date: r.created_at
      }));
    },

    async addReferral(uid, data) {
      if (!supabase) return null;
      await supabase.from('referrals').insert({
        referrer_id: uid,
        referred_name: data.name,
        referred_email: data.email,
        deposit_amount: data.deposit,
        commission_earned: data.commission
      });
    },

    // ── NOTIFICATIONS ──
    async getNotifications(uid) {
      if (!supabase) return [];
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false });

      return (data || []).map(n => ({
        id: n.id,
        userId: n.user_id,
        type: n.type,
        icon: n.icon,
        title: n.title,
        body: n.body,
        read: n.read,
        date: n.created_at
      }));
    },

    async addNotification(uid, data) {
      if (!supabase) return null;
      await supabase.from('notifications').insert({
        user_id: uid,
        type: data.type || 'info',
        icon: data.icon,
        title: data.title,
        body: data.body
      });
    },

    async markAllRead(uid) {
      if (!supabase) return;
      await supabase
        .from('notifications')
        .update({ read: true })
        .eq('user_id', uid);
    },

    // ── DEPOSIT ADDRESSES ──
    async getDepAddr(uid, crypto) {
      const c = CRYPTO_WALLETS[crypto] || CRYPTO_WALLETS.btc;
      const raw = uid.replace(/-/g, '');
      let addr = c.prefix + raw.substring(0, c.len - c.prefix.length);
      return addr;
    },

    // ── GLOBAL TRANSACTIONS (Admin views) ──
    async getGlobalTransactions() {
      if (!supabase) return [];
      const { data } = await supabase
        .from('transactions')
        .select('*')
        .order('date', { ascending: false });

      return (data || []).map(t => ({
        id: t.id,
        userId: t.user_id,
        type: t.type,
        description: t.description,
        amount: parseFloat(t.amount),
        fee: parseFloat(t.fee),
        net: parseFloat(t.net),
        crypto: t.crypto,
        address: t.address,
        status: t.status,
        date: t.date
      }));
    },

    async updateGlobalTransactionStatus(txId, status) {
      if (!supabase) return null;
      const { data } = await supabase
        .from('transactions')
        .update({ status })
        .eq('id', txId)
        .select()
        .single();
      return data;
    }
  };

  // ─── AUTHENTICATION ADAPTER ──────────────────────────────────────────────────
  const Auth = {
    async register(formData) {
      if (!supabase) return { ok: false, error: 'Supabase client not loaded.' };
      const { firstName, lastName, email, password, confirmPassword, phone, country, referralCode } = formData;

      if (!firstName || !lastName) return { ok: false, error: 'Please enter your full name.' };
      if (!email || !email.includes('@')) return { ok: false, error: 'Please enter a valid email address.' };
      if (!password || password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
      if (password !== confirmPassword) return { ok: false, error: 'Passwords do not match.' };

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            firstName,
            lastName,
            phone,
            country,
            referralCode: referralCode || ''
          }
        }
      });

      if (error) return { ok: false, error: error.message };

      // Dispatch welcome email directly from Node server SMTP
      try {
        await fetch('/api/welcome-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, firstName })
        });
      } catch (e) {
        console.log("Welcome email fetch failed:", e);
      }

      return { ok: true, user: data.user };
    },

    async login(email, password) {
      if (!supabase) return { ok: false, error: 'Supabase client not loaded.' };
      if (!email || !password) return { ok: false, error: 'Please enter your email and password.' };

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, error: error.message };

      // Gather IP & Geolocation
      let ip = 'Unknown IP';
      let loc = 'Unknown Location';
      try {
        const geoRes = await fetch('https://ipapi.co/json/');
        if (geoRes.ok) {
          const geo = await geoRes.json();
          ip = geo.ip || ip;
          loc = `${geo.city || ''}, ${geo.country_name || ''}`;
        }
      } catch (e) {
        console.log("Geo lookup error:", e);
      }

      // Update database profile with audit details
      await supabase.from('profiles').update({
        last_login_ip: ip,
        last_login_location: loc
      }).eq('id', data.user.id);

      // Create new security login notification card
      await DB.addNotification(data.user.id, {
        type: 'info', icon: 'fa-shield-check',
        title: 'New Login Detected',
        body: `Signed in from ${ip} (${loc}) on ${navigator.userAgent.includes('Mobile') ? 'Mobile' : 'Desktop'} on ${Utils.formatDate(new Date().toISOString())}.`
      });

      // Fetch user profile role from tables
      const userProfile = await DB.getUserById(data.user.id);
      return { ok: true, user: userProfile };
    },

    async logout() {
      if (!supabase) return;
      await supabase.auth.signOut();
      window.location.href = 'index.html';
    },

    async resetPassword(email) {
      try {
        const response = await fetch('/api/forgot-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ email })
        });
        
        if (!response.ok) {
          return { ok: false, error: `Server error: HTTP ${response.status}` };
        }
        
        const result = await response.json();
        return result;
      } catch (err) {
        return { ok: false, error: err.message || 'SMTP request failed.' };
      }
    },

    async loginWithOAuth(provider) {
      if (!supabase) return { ok: false, error: 'Supabase client not loaded.' };
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: provider,
        options: {
          redirectTo: window.location.origin + '/dashboard.html'
        }
      });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    },

    async updateUserPassword(newPassword) {
      if (!supabase) return { ok: false, error: 'Supabase client not loaded.' };
      const { data, error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    },

    async changePassword(uid, currentPw, newPw, confirmPw) {
      if (newPw.length < 8) return { ok: false, error: 'New password must be at least 8 characters.' };
      if (newPw !== confirmPw) return { ok: false, error: 'New passwords do not match.' };

      try {
        const response = await fetch('/api/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ userId: uid, newPassword: newPw })
        });
        
        if (!response.ok) {
          return { ok: false, error: `Server error: HTTP ${response.status}` };
        }
        
        const result = await response.json();
        return result;
      } catch (err) {
        return { ok: false, error: err.message || 'SMTP request failed.' };
      }
    },

    async setPin(uid, pin) {
      if (!/^\d{4,6}$/.test(pin)) return { ok: false, error: 'PIN must be 4–6 digits.' };
      const hash = Utils.hashPassword(pin);
      await DB.updateUser(uid, { pin: hash });
      return { ok: true };
    },

    async verifyPin(uid, pin) {
      const user = await DB.getUserById(uid);
      if (!user || !user.pin) return false;
      return user.pin === Utils.hashPassword(pin);
    }
  };

  // ─── TRANSACTION / DEPOSIT ENGINE ────────────────────────────────────────────
  const Engine = {
    calcProfit(inv) {
      const start = new Date(inv.startDate).getTime();
      const end = new Date(inv.endDate).getTime();
      const now = Math.min(Date.now(), end);
      const elapsed = Math.max(0, now - start) / 86400000;
      return inv.amount * inv.dailyRate * elapsed;
    },

    async syncProfits(uid) {
      const investments = await DB.getInvestments(uid);
      const active = investments.filter(i => i.status === 'active');
      if (active.length === 0) return;

      let totalRealProfit = 0;
      const wallet = await DB.getWallet(uid);

      for (const inv of active) {
        const start = new Date(inv.startDate).getTime();
        const end = new Date(inv.endDate).getTime();
        const now = Math.min(Date.now(), end);
        const elapsed = Math.max(0, now - start) / 86400000;
        
        const currentProfit = inv.amount * inv.dailyRate * elapsed;
        const newProfit = currentProfit - (inv.profitSynced || 0);

        if (Date.now() >= end) {
          await supabase.from('investments').update({ status: 'completed', profit_synced: currentProfit }).eq('id', inv.id);
          totalRealProfit += newProfit;
          wallet.balance += inv.amount;

          await DB.addTransaction(uid, {
            type: 'profit',
            description: `${inv.planName} Plan – Final Return`,
            amount: currentProfit,
            status: 'completed'
          });

          await DB.addNotification(uid, {
            type: 'success', icon: 'fa-trophy',
            title: 'Investment Matured! 🎉',
            body: `Your ${inv.planName} plan has completed. Capital principal of $${inv.amount.toFixed(2)} returned.`
          });
        } else if (newProfit > 0.01) {
          await supabase.from('investments').update({ profit_synced: currentProfit }).eq('id', inv.id);
          totalRealProfit += newProfit;
        }
      }

      if (totalRealProfit > 0.01) {
        wallet.balance += totalRealProfit;
        wallet.totalProfit += totalRealProfit;
        await DB.updateWallet(uid, wallet);
      }
    },

    async activatePlan(uid, planKey, amount, cryptoKey) {
      const plan = PLANS[planKey];
      
      const tx = await DB.addTransaction(uid, {
        type: 'deposit',
        description: `Pending ${plan.name} Plan Deposit`,
        amount,
        fee: 0.00,
        net: amount,
        crypto: cryptoKey,
        status: 'pending'
      });

      await DB.addNotification(uid, {
        type: 'warning', icon: 'fa-clock',
        title: 'Deposit Submitted',
        body: `Your deposit of ${Utils.formatMoney(amount)} is pending blockchain verification.`
      });

      return tx;
    },

    async withdraw(uid, amount, method, address) {
      const wallet = await DB.getWallet(uid);
      const fee = amount * 0.01;
      const net = amount - fee;

      wallet.balance -= amount;
      wallet.pendingWithdrawals += amount;
      await DB.updateWallet(uid, wallet);

      await DB.addTransaction(uid, {
        type: 'withdrawal',
        description: `Withdrawal Request – ${method.toUpperCase()}`,
        amount,
        fee,
        net,
        address,
        status: 'pending',
        crypto: method
      });

      await DB.addNotification(uid, {
        type: 'warning', icon: 'fa-clock',
        title: 'Withdrawal Pending Approval',
        body: `Your withdrawal of ${Utils.formatMoney(net)} has been submitted and is pending compliance review.`
      });
    },

    async getUnreadCount(uid) {
      const notifs = await DB.getNotifications(uid);
      return notifs.filter(n => !n.read).length;
    }
  };

  // Expose adapter namespaces to the global window scope
  window.PLANS = PLANS;
  window.CRYPTO_WALLETS = CRYPTO_WALLETS;
  window.Utils = Utils;
  window.DB = DB;
  window.Auth = Auth;
  window.Engine = Engine;
})();
