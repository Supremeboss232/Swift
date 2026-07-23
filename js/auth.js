/**
 * SwiftJS – Authentication Module
 * Handles registration, login, session management
 */

"use strict";

const Auth = {
  // ── REGISTER ──────────────────────────────────────────────────────────────
  register(formData) {
    const { firstName, lastName, email, password, confirmPassword, phone, country, referralCode } = formData;

    // Validation
    if (!firstName || !lastName) return { ok: false, error: 'Please enter your full name.' };
    if (!email || !email.includes('@')) return { ok: false, error: 'Please enter a valid email address.' };
    if (DB.getUserByEmail(email)) return { ok: false, error: 'An account with this email already exists.' };
    if (!password || password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
    if (password !== confirmPassword) return { ok: false, error: 'Passwords do not match.' };

    // Check referral code
    let referrer = null;
    if (referralCode && referralCode.trim()) {
      referrer = DB.getUserByRef(referralCode.trim().toUpperCase());
      if (!referrer) return { ok: false, error: 'Invalid referral code. Leave blank if you don\'t have one.' };
    }

    // Create user
    const user = DB.createUser({ firstName, lastName, email, password, phone, country, referredBy: referrer?.id || null });

    // Welcome notification
    DB.addNotification(user.id, {
      type: 'success', icon: 'fa-party-horn',
      title: `Welcome to SwiftJS, ${firstName}! 🎉`,
      body: 'Your account is live. Make your first deposit to start earning.'
    });

    // If referred, notify referrer (bonus awarded on first deposit)
    if (referrer) {
      DB.addNotification(referrer.id, {
        type: 'info', icon: 'fa-user-plus',
        title: 'New Referral Joined',
        body: `${firstName} ${lastName} signed up with your code. You'll earn commission on their first deposit.`
      });
    }

    // Set session & return
    DB.setSession(user.id);
    return { ok: true, user };
  },

  // ── LOGIN ─────────────────────────────────────────────────────────────────
  login(email, password) {
    if (!email || !password) return { ok: false, error: 'Please enter your email and password.' };

    const user = DB.getUserByEmail(email);
    if (!user) return { ok: false, error: 'No account found with this email address.' };
    if (user.passwordHash !== Utils.hashPassword(password)) return { ok: false, error: 'Incorrect password. Please try again.' };

    DB.setSession(user.id);
    DB.addNotification(user.id, {
      type: 'info', icon: 'fa-shield-check',
      title: 'New Login Detected',
      body: `Signed in from ${navigator.userAgent.includes('Mobile') ? 'Mobile' : 'Desktop'} on ${Utils.formatDate(new Date().toISOString())}.`
    });

    return { ok: true, user };
  },

  // ── LOGOUT ────────────────────────────────────────────────────────────────
  logout() {
    DB.clearSession();
    window.location.href = 'index.html';
  },

  // ── CHANGE PASSWORD ───────────────────────────────────────────────────────
  changePassword(uid, currentPw, newPw, confirmPw) {
    const user = DB.getUserById(uid);
    if (!user) return { ok: false, error: 'User not found.' };
    if (user.passwordHash !== Utils.hashPassword(currentPw)) return { ok: false, error: 'Current password is incorrect.' };
    if (newPw.length < 8) return { ok: false, error: 'New password must be at least 8 characters.' };
    if (newPw !== confirmPw) return { ok: false, error: 'New passwords do not match.' };
    DB.updateUser(uid, { passwordHash: Utils.hashPassword(newPw) });
    return { ok: true };
  },

  // ── SET / VERIFY PIN ──────────────────────────────────────────────────────
  setPin(uid, pin) {
    if (!/^\d{4,6}$/.test(pin)) return { ok: false, error: 'PIN must be 4–6 digits.' };
    DB.updateUser(uid, { pin: Utils.hashPassword(pin) });
    return { ok: true };
  },

  verifyPin(uid, pin) {
    const user = DB.getUserById(uid);
    if (!user || !user.pin) return false;
    return user.pin === Utils.hashPassword(pin);
  }
};
