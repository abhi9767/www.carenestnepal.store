-- Skin AID by CareNest — Supabase PostgreSQL Schema
-- Run this SQL in your Supabase Project SQL Editor to persist products,
-- orders, payment verifications, shoppers, and Admin-issued Creator Partner IDs.

create table if not exists public.products (
  id text primary key,
  name text not null,
  short_name text not null,
  brand_line text not null,
  category text not null,
  price_npr integer not null,
  compare_at_npr integer not null,
  manufacturer_cost_npr integer default 0,
  volume text not null,
  rating numeric default 5.0,
  review_count integer default 0,
  image text not null,
  is_packshot boolean default true,
  batch_code text not null,
  origin_region text not null,
  key_metric_stat text not null,
  key_metric_label text not null,
  formulation_type text not null,
  description text not null,
  ingredients jsonb not null default '[]'::jsonb,
  affiliate_commission_pct numeric not null default 5,
  stock_units integer not null default 0,
  featured boolean default false,
  sort_order integer default 0,
  updated_at timestamptz default now()
);

create table if not exists public.orders (
  id text primary key,
  date text not null,
  customer_name text not null,
  customer_email text,
  phone text not null,
  address text not null,
  city text not null,
  items_summary text not null,
  subtotal_npr integer not null,
  discount_npr integer not null default 0,
  total_npr integer not null,
  delivery_fee_npr integer default 0,
  promo_code_used text,
  promo_discount_npr integer default 0,
  promo_label text,
  affiliate_code_used text,
  affiliate_commission_npr integer default 0,
  commission_settled boolean not null default false,
  payment_method text not null,
  payment_collected boolean not null default false,
  payment_status text not null,
  payment_transaction_id text,
  payment_remarks text,
  payment_receiving_id text,
  payment_submitted_at text,
  payment_verified_at text,
  payment_rejection_note text,
  payment_gateway_mode text,
  status text not null,
  courier_channel text not null,
  created_at timestamptz default now()
);

create table if not exists public.creators (
  id text primary key,
  creator_partner_id text unique not null,
  name text not null,
  email text not null default '',
  phone text not null default '',
  handle text not null,
  tiktok_handle text not null default '',
  delivery_address text not null default 'Kathmandu, Nepal',
  referral_code text unique not null,
  passcode_hash text not null,
  tier_pct numeric not null default 5,
  clicks integer not null default 0,
  orders integer not null default 0,
  gross_sales_npr integer not null default 0,
  payable_commission_npr integer not null default 0,
  payout_channel text not null default 'eSewa',
  status text not null default 'Active',
  created_at text not null,
  created_by_admin text not null default 'CareNest HQ Admin',
  inserted_at timestamptz default now()
);

create table if not exists public.shoppers (
  id text primary key,
  full_name text not null,
  email text unique not null,
  phone text not null,
  city text not null,
  address text not null,
  skin_focus text not null,
  preferred_payment text not null default 'eSewa',
  member_since text not null,
  password_hash text not null,
  created_at timestamptz default now()
);

create table if not exists public.promo_offers (
  id text primary key,
  code text unique not null,
  title text not null,
  discount_type text not null default 'percentage',
  discount_value integer not null default 10,
  min_subtotal_npr integer not null default 0,
  usage_limit integer,
  expires_at text,
  active boolean not null default true,
  show_in_banner boolean not null default false,
  banner_text text,
  redemption_count integer not null default 0,
  total_discount_given_npr integer not null default 0,
  created_at text not null,
  inserted_at timestamptz default now()
);

create table if not exists public.store_settings (
  id text primary key,
  free_gift_threshold_npr integer not null default 2500,
  free_gift_label text not null default 'Free Chitwan Lab Travel Rose Mist',
  free_delivery_threshold_npr integer not null default 1500,
  delivery_fee_npr integer not null default 150,
  updated_at timestamptz default now()
);

