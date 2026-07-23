/**
 * SwiftJS – Core Data Engine (With Admin Capabilities)
 * localStorage-backed database, utilities, and constants
 */

"use strict";

// ─── DEFAULT INVESTMENT PLANS (Saved to localStorage on first boot) ──────────
const DEFAULT_PLANS = {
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

// Get dynamic plans from storage or fallback to defaults
function getPlans() {
  let stored = localStorage.getItem('swiftjs_plans_config');
  if (!stored) {
    localStorage.setItem('swiftjs_plans_config', JSON.stringify(DEFAULT_PLANS));
    return DEFAULT_PLANS;
  }
  return JSON.parse(stored);
}
const PLANS = getPlans();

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

  requireAuth() {
    const session = DB.getSession();
    if (!session) {
      window.location.href = 'auth.html';
      return false;
    }
    return true;
  },

  requireGuest() {
    const session = DB.getSession();
    if (session) {
      const user = DB.getUserById(session.userId);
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

// ─── DATABASE ─────────────────────────────────────────────────────────────────
const DB = {
  _k: (key) => `swiftjs_${key}`,
  _get: (k) => JSON.parse(localStorage.getItem(DB._k(k)) || 'null'),
  _set: (k, v) => localStorage.setItem(DB._k(k), JSON.stringify(v)),

  // ── USERS ──
  getUsers()           { return this._get('users') || []; },
  saveUsers(u)         { this._set('users', u); },
  getUserById(id)      { return this.getUsers().find(u => u.id === id) || null; },
  getUserByEmail(em)   { return this.getUsers().find(u => u.email.toLowerCase() === em.toLowerCase()) || null; },
  getUserByRef(code)   { return this.getUsers().find(u => u.referralCode === code) || null; },

  createUser(data) {
    const users = this.getUsers();
    const user  = {
      id: Utils.uuid(),
      firstName: data.firstName,
      lastName:  data.lastName,
      email:     data.email.toLowerCase(),
      phone:     data.phone || '',
      country:   data.country || '',
      passwordHash: Utils.hashPassword(data.password),
      referralCode: Utils.genReferralCode(data.firstName),
      referredBy:   data.referredBy || null,
      pin:          null,
      twoFA:        false,
      kycStatus:    data.kycStatus || 'pending', // pending, verified, rejected
      createdAt:    new Date().toISOString(),
      profilePic:   null,
      role:         data.role || 'investor', // investor, admin
    };
    users.push(user);
    this.saveUsers(users);
    
    // Initialize wallet
    this.saveWallet(user.id, {
      balance: data.balance || 0,
      totalDeposited: data.totalDeposited || 0,
      totalWithdrawn: 0,
      totalProfit: 0,
      referralEarnings: 0,
      pendingWithdrawals: 0
    });
    return user;
  },

  updateUser(id, updates) {
    const users = this.getUsers();
    const idx   = users.findIndex(u => u.id === id);
    if (idx < 0) return null;
    users[idx] = { ...users[idx], ...updates };
    this.saveUsers(users);
    return users[idx];
  },

  // ── SESSION ──
  getSession()     { return this._get('session'); },
  setSession(uid)  { this._set('session', { userId: uid, loginAt: new Date().toISOString() }); },
  clearSession()   { localStorage.removeItem(DB._k('session')); },
  getCurrentUser() {
    const s = this.getSession();
    return s ? this.getUserById(s.userId) : null;
  },

  // ── WALLET ──
  getWallet(uid) {
    return this._get(`wallet_${uid}`) || {
      balance: 0, totalDeposited: 0, totalWithdrawn: 0,
      totalProfit: 0, referralEarnings: 0, pendingWithdrawals: 0
    };
  },
  saveWallet(uid, w) { this._set(`wallet_${uid}`, w); },

  // ── INVESTMENTS ──
  getInvestments(uid)       { return this._get(`investments_${uid}`) || []; },
  saveInvestments(uid, arr) { this._set(`investments_${uid}`, arr); },
  addInvestment(uid, data) {
    const arr = this.getInvestments(uid);
    const inv = { id: Utils.uuid(), userId: uid, ...data, createdAt: new Date().toISOString() };
    arr.unshift(inv);
    this.saveInvestments(uid, arr);
    return inv;
  },
  updateInvestment(uid, id, updates) {
    const arr = this.getInvestments(uid);
    const idx = arr.findIndex(i => i.id === id);
    if (idx >= 0) { arr[idx] = { ...arr[idx], ...updates }; this.saveInvestments(uid, arr); return arr[idx]; }
    return null;
  },

  // ── TRANSACTIONS ──
  getTransactions(uid)       { return this._get(`transactions_${uid}`) || []; },
  saveTransactions(uid, arr) { this._set(`transactions_${uid}`, arr); },
  addTransaction(uid, data) {
    const arr = this.getTransactions(uid);
    const tx  = { id: Utils.uuid(), userId: uid, date: new Date().toISOString(), ...data };
    arr.unshift(tx);
    this.saveTransactions(uid, arr);
    
    // Log globally for admin views
    const globalTxs = this._get('global_transactions') || [];
    globalTxs.unshift({ ...tx, id: tx.id });
    this._set('global_transactions', globalTxs);

    return tx;
  },
  
  getGlobalTransactions() {
    return this._get('global_transactions') || [];
  },
  
  updateGlobalTransactionStatus(txId, status) {
    const globalTxs = this.getGlobalTransactions();
    const idx = globalTxs.findIndex(t => t.id === txId);
    if (idx >= 0) {
      const tx = globalTxs[idx];
      tx.status = status;
      this._set('global_transactions', globalTxs);
      
      // Sync to user specific transaction too
      const userTxs = this.getTransactions(tx.userId);
      const uIdx = userTxs.findIndex(t => t.id === txId);
      if (uIdx >= 0) {
        userTxs[uIdx].status = status;
        this.saveTransactions(tx.userId, userTxs);
      }
      return tx;
    }
    return null;
  },

  // ── REFERRALS ──
  getReferrals(uid)       { return this._get(`referrals_${uid}`) || []; },
  saveReferrals(uid, arr) { this._set(`referrals_${uid}`, arr); },
  addReferral(uid, data) {
    const arr = this.getReferrals(uid);
    arr.unshift({ id: Utils.uuid(), ...data, date: new Date().toISOString() });
    this.saveReferrals(uid, arr);
  },

  // ── NOTIFICATIONS ──
  getNotifications(uid)       { return this._get(`notifications_${uid}`) || []; },
  saveNotifications(uid, arr) { this._set(`notifications_${uid}`, arr); },
  addNotification(uid, data) {
    const arr = this.getNotifications(uid);
    arr.unshift({ id: Utils.uuid(), read: false, date: new Date().toISOString(), ...data });
    this.saveNotifications(uid, arr);
  },
  markAllRead(uid) {
    const arr = this.getNotifications(uid).map(n => ({ ...n, read: true }));
    this.saveNotifications(uid, arr);
  },

  // ── DEPOSIT ADDRESSES (per session) ──
  getDepAddr(uid, crypto) {
    const key = `depaddr_${uid}_${crypto}`;
    let addr = this._get(key);
    if (!addr) { addr = Utils.genWalletAddress(crypto); this._set(key, addr); }
    return addr;
  },

  // ── CLEAR ALL USER DATA ──
  clearUserData(uid) {
    ['wallet', 'investments', 'transactions', 'referrals', 'notifications'].forEach(k => {
      localStorage.removeItem(DB._k(`${k}_${uid}`));
    });
  }
};

// ─── SEED DEFAULT ADMIN & TEST DATA ON BOOT ──────────────────────────────────
(function seedDatabase() {
  const users = DB.getUsers();
  if (users.length === 0) {
    // Seed Admin
    DB.createUser({
      firstName: 'System',
      lastName: 'Admin',
      email: 'admin@swiftjs.io',
      password: 'admin1234',
      phone: '+44 7700 900077',
      country: 'United Kingdom',
      role: 'admin',
      kycStatus: 'verified'
    });

    // Seed Standard Test User 1 (Active standard plan, some balance)
    const user1 = DB.createUser({
      firstName: 'Sarah',
      lastName: 'Jenkins',
      email: 'sarah@email.com',
      password: 'user1234',
      phone: '+1 202 555 0143',
      country: 'United States',
      role: 'investor',
      kycStatus: 'verified',
      balance: 1420.50,
      totalDeposited: 2000.00
    });
    
    // Seed an active Standard plan for Sarah starting 5 days ago
    const plan = PLANS.standard;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 5);
    const endDate = new Date(startDate.getTime() + plan.days * 86400000);
    
    DB.addInvestment(user1.id, {
      plan: 'standard', planName: plan.name,
      amount: 1000.00, dailyRate: plan.dailyRate, days: plan.days,
      dailyProfit: 1000.00 * plan.dailyRate,
      totalReturn: 1000.00 + 1000.00 * plan.dailyRate * plan.days,
      startDate: startDate.toISOString(), endDate: endDate.toISOString(),
      crypto: 'usdt', status: 'active', profitSynced: 0
    });
    
    DB.addTransaction(user1.id, {
      type: 'deposit', description: 'Standard Plan Deposit',
      amount: 1000.00, crypto: 'usdt', status: 'completed'
    });

    // Seed Standard Test User 2 (Pending KYC and Pending deposit)
    const user2 = DB.createUser({
      firstName: 'Marcus',
      lastName: 'Chen',
      email: 'marcus@email.com',
      password: 'user1234',
      phone: '+65 6789 0123',
      country: 'Singapore',
      role: 'investor',
      kycStatus: 'pending',
      balance: 0.00,
      totalDeposited: 0.00
    });
    
    // Pending deposit transaction
    DB.addTransaction(user2.id, {
      type: 'deposit', description: 'Pending Starter Plan Deposit',
      amount: 250.00, crypto: 'btc', status: 'pending'
    });
  }
})();

// ─── INVESTMENT ENGINE ────────────────────────────────────────────────────────
const Engine = {
  calcProfit(inv) {
    if (inv.status === 'cancelled') return 0;
    const start   = new Date(inv.startDate).getTime();
    const end     = new Date(inv.endDate).getTime();
    const now     = Math.min(Date.now(), end);
    const elapsed = Math.max(0, now - start) / 86400000; // days
    return inv.amount * inv.dailyRate * elapsed;
  },

  syncProfits(uid) {
    const investments = DB.getInvestments(uid);
    if (!investments.length) return;
    const wallet = DB.getWallet(uid);
    let totalRealProfit = 0;

    const updated = investments.map(inv => {
      if (inv.status !== 'active') return inv;

      const currentProfit = Engine.calcProfit(inv);
      const newProfit     = currentProfit - (inv.profitSynced || 0);

      // Check completion
      if (Date.now() >= new Date(inv.endDate).getTime() && inv.status === 'active') {
        const finalProfit = Engine.calcProfit(inv);
        const finalNew    = finalProfit - (inv.profitSynced || 0);
        totalRealProfit += finalNew;
        
        DB.addNotification(uid, {
          type: 'success',
          icon: 'fa-trophy',
          title: 'Investment Matured! 🎉',
          body: `Your ${inv.planName} plan has completed. Profit of ${Utils.formatMoney(finalProfit)} credited.`
        });
        
        DB.addTransaction(uid, {
          type: 'profit', description: `${inv.planName} Plan – Final Return`,
          amount: finalProfit, status: 'completed'
        });
        
        // Return principal back to wallet balance
        wallet.balance += inv.amount;
        
        return { ...inv, status: 'completed', profitSynced: finalProfit };
      }

      if (newProfit > 0.001) {
        totalRealProfit += newProfit;
        return { ...inv, profitSynced: currentProfit };
      }
      return inv;
    });

    DB.saveInvestments(uid, updated);

    if (totalRealProfit > 0.001) {
      wallet.balance     += totalRealProfit;
      wallet.totalProfit += totalRealProfit;
      DB.saveWallet(uid, wallet);
    }
  },

  activatePlan(uid, planKey, amount, cryptoKey, isPending = false) {
    const plan    = PLANS[planKey];
    const now     = new Date();
    const endDate = new Date(now.getTime() + plan.days * 86400000);

    // Create the transaction record
    const tx = DB.addTransaction(uid, {
      type: 'deposit',
      description: `${plan.name} Plan Deposit`,
      amount, crypto: cryptoKey, status: isPending ? 'pending' : 'completed',
    });

    if (!isPending) {
      // Create active investment immediately
      DB.addInvestment(uid, {
        plan: planKey, planName: plan.name,
        amount, dailyRate: plan.dailyRate, days: plan.days,
        dailyProfit: amount * plan.dailyRate,
        totalReturn: amount + amount * plan.dailyRate * plan.days,
        startDate: now.toISOString(), endDate: endDate.toISOString(),
        crypto: cryptoKey, status: 'active', profitSynced: 0,
      });

      const wallet = DB.getWallet(uid);
      wallet.balance        += amount;
      wallet.totalDeposited += amount;
      DB.saveWallet(uid, wallet);

      DB.addNotification(uid, {
        type: 'success', icon: 'fa-chart-line',
        title: `${plan.name} Plan Activated!`,
        body: `${Utils.formatMoney(amount)} invested at ${(plan.dailyRate*100).toFixed(0)}% daily for ${plan.days} days.`
      });
      
      // Award referral bonus if applicable
      const user = DB.getUserById(uid);
      if (user && user.referredBy) {
        const referrer = DB.getUserById(user.referredBy);
        if (referrer) {
          Engine.awardReferralBonus(referrer.id, user, amount);
        }
      }
    } else {
      DB.addNotification(uid, {
        type: 'warning', icon: 'fa-clock',
        title: 'Deposit Received',
        body: `Your deposit of ${Utils.formatMoney(amount)} is pending blockchain confirmation.`
      });
    }

    return tx;
  },

  withdraw(uid, amount, method, address) {
    const wallet = DB.getWallet(uid);
    const fee    = amount * 0.01;
    const net    = amount - fee;

    wallet.balance           -= amount;
    wallet.totalWithdrawn    += net;
    DB.saveWallet(uid, wallet);

    // Admin requires approval, so initially let's mark it as completed for testing but log it
    DB.addTransaction(uid, {
      type: 'withdrawal', description: `Withdrawal – ${method.toUpperCase()}`,
      amount, fee, net, address, status: 'completed', crypto: method,
    });

    DB.addNotification(uid, {
      type: 'info', icon: 'fa-money-bill-wave',
      title: 'Withdrawal Processed',
      body: `${Utils.formatMoney(net)} sent to your ${method.toUpperCase()} wallet.`
    });
  },

  awardReferralBonus(referrerId, newUser, depositAmount) {
    const commission = depositAmount * 0.05;
    const wallet     = DB.getWallet(referrerId);
    wallet.balance           += commission;
    wallet.referralEarnings  += commission;
    DB.saveWallet(referrerId, wallet);

    DB.addTransaction(referrerId, {
      type: 'bonus', description: `Referral Commission – ${newUser.firstName} ${newUser.lastName}`,
      amount: commission, status: 'completed',
    });

    DB.addReferral(referrerId, {
      name:     `${newUser.firstName} ${newUser.lastName}`,
      email:    newUser.email,
      plan:     null,
      deposit:  depositAmount,
      commission,
    });

    DB.addNotification(referrerId, {
      type: 'success', icon: 'fa-users',
      title: 'Referral Commission Earned!',
      body: `${newUser.firstName} joined using your link. You earned ${Utils.formatMoney(commission)}.`
    });
  },

  getUnreadCount(uid) {
    return DB.getNotifications(uid).filter(n => !n.read).length;
  },

  getActiveInvestments(uid) {
    Engine.syncProfits(uid);
    return DB.getInvestments(uid).filter(i => i.status === 'active');
  }
};
