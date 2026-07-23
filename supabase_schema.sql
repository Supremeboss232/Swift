-- ================================================================
-- SwiftJS – Supabase PostgreSQL Schema
-- Run this script in your Supabase SQL Editor to initialize the database.
-- ================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── ENUMS ───────────────────────────────────────────────────────
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
        CREATE TYPE user_role AS ENUM ('investor', 'admin');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'kyc_status') THEN
        CREATE TYPE kyc_status AS ENUM ('pending', 'verified', 'rejected');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'transaction_type') THEN
        CREATE TYPE transaction_type AS ENUM ('deposit', 'profit', 'withdrawal', 'bonus');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'transaction_status') THEN
        CREATE TYPE transaction_status AS ENUM ('pending', 'completed', 'rejected');
    END IF;
END$$;

-- ─── TABLES ──────────────────────────────────────────────────────
-- 1. Profiles Table (extends Supabase Auth metadata)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(50),
    country VARCHAR(100),
    referral_code VARCHAR(50) UNIQUE NOT NULL,
    referred_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    two_fa BOOLEAN DEFAULT FALSE,
    kyc_status kyc_status DEFAULT 'rejected',
    role user_role DEFAULT 'investor',
    last_login_ip VARCHAR(50),
    last_login_location VARCHAR(150),
    kyc_document_url TEXT,
    kyc_selfie_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 2. Wallets Table
CREATE TABLE IF NOT EXISTS public.wallets (
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE PRIMARY KEY,
    balance DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    total_deposited DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    total_withdrawn DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    total_profit DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    referral_earnings DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    pending_withdrawals DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 3. Investments Table
CREATE TABLE IF NOT EXISTS public.investments (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    plan_key VARCHAR(50) NOT NULL,
    plan_name VARCHAR(100) NOT NULL,
    amount DECIMAL(15, 2) NOT NULL,
    daily_rate DECIMAL(5, 4) NOT NULL,
    days INT NOT NULL,
    daily_profit DECIMAL(15, 2) NOT NULL,
    total_return DECIMAL(15, 2) NOT NULL,
    crypto VARCHAR(20) NOT NULL,
    status VARCHAR(50) DEFAULT 'active' NOT NULL, -- active, completed, cancelled
    profit_synced DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    start_date TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    end_date TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 4. Transactions Table (ledger)
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    type transaction_type NOT NULL,
    description VARCHAR(255) NOT NULL,
    amount DECIMAL(15, 2) NOT NULL,
    fee DECIMAL(15, 2) DEFAULT 0.00 NOT NULL,
    net DECIMAL(15, 2) NOT NULL,
    crypto VARCHAR(20),
    address VARCHAR(255),
    status transaction_status DEFAULT 'pending' NOT NULL,
    date TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 5. Referrals Table
CREATE TABLE IF NOT EXISTS public.referrals (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    referrer_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    referred_name VARCHAR(200) NOT NULL,
    referred_email VARCHAR(255) NOT NULL,
    deposit_amount DECIMAL(15, 2) NOT NULL,
    commission_earned DECIMAL(15, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 6. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    type VARCHAR(50) DEFAULT 'info' NOT NULL,
    icon VARCHAR(100),
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    read BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 7. Plans Configuration (Admin Adjustable)
CREATE TABLE IF NOT EXISTS public.plan_configs (
    key VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    daily_rate DECIMAL(5, 4) NOT NULL,
    days INT NOT NULL,
    min_amt DECIMAL(15, 2) NOT NULL,
    max_amt DECIMAL(15, 2) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Seed default plans
INSERT INTO public.plan_configs (key, name, daily_rate, days, min_amt, max_amt) VALUES
('starter', 'Starter', 0.05, 7, 200.00, 999.00),
('standard', 'Standard', 0.10, 14, 1000.00, 4999.00),
('premium', 'Premium', 0.15, 30, 5000.00, 999999.00)
ON CONFLICT (key) DO NOTHING;


-- ─── AUTOMATIC TRIGGERS & PROCEDURES ─────────────────────────────────────

-- A. Auto-create user profile and wallet when a user registers via Supabase Auth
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

-- Trigger connector
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE OR REPLACE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- ─── ROW LEVEL SECURITY (RLS) POLICIES ───────────────────────────────
-- Restricts who can read/write directly from tables.

-- Security Definer helper function to prevent infinite select recursion loops
CREATE OR REPLACE FUNCTION public.is_admin(user_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE id = user_id AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_configs ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Users can read own profile." ON public.profiles;
CREATE POLICY "Users can read own profile." ON public.profiles FOR SELECT USING (auth.uid() = id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can view all profiles." ON public.profiles;
CREATE POLICY "Admins can view all profiles." ON public.profiles FOR SELECT USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can update own details." ON public.profiles;
CREATE POLICY "Users can update own details." ON public.profiles FOR UPDATE USING (auth.uid() = id OR public.is_admin(auth.uid()));

-- Wallets Policies
DROP POLICY IF EXISTS "Users can view own wallet." ON public.wallets;
CREATE POLICY "Users can view own wallet." ON public.wallets FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can view all wallets." ON public.wallets;
CREATE POLICY "Admins can view all wallets." ON public.wallets FOR SELECT USING (public.is_admin(auth.uid()));

-- Investments Policies
DROP POLICY IF EXISTS "Users can view own investments." ON public.investments;
CREATE POLICY "Users can view own investments." ON public.investments FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can insert own investments." ON public.investments;
CREATE POLICY "Users can insert own investments." ON public.investments FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view and update all investments." ON public.investments;
CREATE POLICY "Admins can view and update all investments." ON public.investments FOR ALL USING (public.is_admin(auth.uid()));

-- Transactions Policies
DROP POLICY IF EXISTS "Users can view own transactions." ON public.transactions;
CREATE POLICY "Users can view own transactions." ON public.transactions FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can request transaction insert." ON public.transactions;
CREATE POLICY "Users can request transaction insert." ON public.transactions FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view and manage all transactions." ON public.transactions;
CREATE POLICY "Admins can view and manage all transactions." ON public.transactions FOR ALL USING (public.is_admin(auth.uid()));

-- Referrals Policies
DROP POLICY IF EXISTS "Users can view own referrals." ON public.referrals;
CREATE POLICY "Users can view own referrals." ON public.referrals FOR SELECT USING (auth.uid() = referrer_id);

-- Notifications Policies
DROP POLICY IF EXISTS "Users can manage own notifications." ON public.notifications;
CREATE POLICY "Users can manage own notifications." ON public.notifications FOR ALL USING (auth.uid() = user_id);

-- Plan Configurations Policies
DROP POLICY IF EXISTS "Anyone can view plan setups." ON public.plan_configs;
CREATE POLICY "Anyone can view plan setups." ON public.plan_configs FOR SELECT TO PUBLIC USING (TRUE);

DROP POLICY IF EXISTS "Only admins can modify configurations." ON public.plan_configs;
CREATE POLICY "Only admins can modify configurations." ON public.plan_configs FOR ALL USING (public.is_admin(auth.uid()));

-- ─── DATABASE RPC HELPERS ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.deduct_wallet_balance(amount_to_deduct DECIMAL, user_uuid UUID)
RETURNS VOID AS $$
BEGIN
    UPDATE public.wallets 
    SET balance = balance - amount_to_deduct 
    WHERE user_id = user_uuid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
