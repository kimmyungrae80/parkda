-- PARKDA MARKET (용품 판매관) 스키마 — parkda-staging 전용, 운영 Supabase 적용 금지
-- 원칙
--  1) 고객은 판매 가능·예약 중 상품의 공개 열만 본다 (view: market_products_public). 원가·공급처·내부 메모는 관리자만.
--  2) 관리자 판별은 market_admins 표와 is_market_admin() 으로만 한다. 클라이언트 값은 신뢰하지 않는다.
--  3) 신청(매입·위탁·문의)은 익명 사용자가 함수로만 넣는다. 목록 조회는 관리자만 가능.
--  4) 기존 0001 (동호회·경기 등) 테이블과 정책은 건드리지 않는다.

-- ── 관리자 ──
create table if not exists public.market_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.market_admins enable row level security;
-- 관리자 목록은 누구도 직접 읽거나 쓰지 않는다 (service role 로만 등록)

create or replace function public.is_market_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.market_admins where user_id = auth.uid());
$$;

-- ── 일본 공급처 (관리자 전용) ──
create table if not exists public.market_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  homepage text,
  email text,
  phone text,
  brands text[] not null default '{}',
  stock_note text,
  min_order_qty int,
  quote_note text,
  shipping_terms text,
  contact_log jsonb not null default '[]',
  status text not null default '검토 중' check (status in ('검토 중','거래 중','중단')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.market_suppliers enable row level security;
create policy market_suppliers_admin on public.market_suppliers for all using (public.is_market_admin()) with check (public.is_market_admin());

-- ── 상품 (내부 원본) ──
create table if not exists public.market_products (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^PD-[0-9]{6}-[A-HJ-NP-Z2-9]{4}$'),
  category text not null check (category in ('beginner','general','premium','women-short','left-hand','accessory')),
  brand text not null,
  model text not null,
  title text not null,
  origin text not null default '미확인' check (origin in ('일본','국내','미확인')),
  import_country text,
  grade text not null check (grade in ('S','A','B','C')),
  length_cm numeric(5,1),
  weight_g int,
  hand text check (hand in ('right','left','both')),
  head_condition text,
  shaft_condition text,
  grip_condition text,
  damage_history text,
  certified text not null default '미확인' check (certified in ('공인','비공인','미확인')),
  included_items text,
  sale_price_krw int not null check (sale_price_krw > 0),
  status text not null default '매입 검토' check (status in ('매입 검토','매입 완료','일본 창고','국내 배송 중','검수 중','판매 가능','예약 중','판매 완료')),
  visit_available boolean not null default true,
  ship_available boolean not null default true,
  return_policy text,
  photos text[] not null default '{}',
  -- 내부 전용
  supplier_id uuid references public.market_suppliers(id),
  source_url text,
  purchase_price_jpy int,
  exchange_rate numeric(8,2),
  jp_domestic_ship_jpy int,
  intl_ship_krw int,
  duty_rate numeric(5,4),
  duty_krw int,
  vat_krw int,
  agency_fee_rate numeric(5,4),
  inspection_repair_krw int,
  landed_cost_krw int,
  internal_memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint market_products_status_photo check (status not in ('판매 가능','예약 중') or array_length(photos, 1) >= 1)
);
alter table public.market_products enable row level security;
create policy market_products_admin on public.market_products for all using (public.is_market_admin()) with check (public.is_market_admin());

-- 고객 공개 열만. 판매 가능·예약 중 상품만 보이며 원가·공급처 열은 없다.
-- security_barrier 로 조건을 우회할 수 없게 하고, 기본 테이블 읽기 권한은 anon 에 주지 않는다.
create or replace view public.market_products_public with (security_barrier = true) as
  select id, code, category, brand, model, title, origin, import_country, grade, length_cm, weight_g, hand,
         head_condition, shaft_condition, grip_condition, damage_history, certified, included_items,
         sale_price_krw, status, visit_available, ship_available, return_policy, photos, created_at
  from public.market_products
  where status in ('판매 가능', '예약 중');
revoke all on public.market_products from anon, authenticated;
grant select on public.market_products_public to anon, authenticated;

-- ── 판매내역 (관리자 전용) ──
create table if not exists public.market_sales (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.market_products(id),
  sold_at date not null default current_date,
  channel text not null check (channel in ('방문','배송','당근','기타')),
  sale_price_krw int not null check (sale_price_krw >= 0),
  memo text,
  created_at timestamptz not null default now()
);
alter table public.market_sales enable row level security;
create policy market_sales_admin on public.market_sales for all using (public.is_market_admin()) with check (public.is_market_admin());

-- ── 중고채 매입·위탁 신청 (익명 입력, 관리자만 조회) ──
create table if not exists public.market_tradein_requests (
  id uuid primary key default gen_random_uuid(),
  brand text not null,
  model text not null,
  period_used text,
  condition_note text,
  desired_price_krw int check (desired_price_krw is null or desired_price_krw >= 0),
  photos text[] not null default '{}',
  contact_name text not null,
  contact_phone text not null,
  mode text not null check (mode in ('direct','consign')),
  status text not null default '접수' check (status in ('접수','검토 중','연락 완료','종료')),
  created_at timestamptz not null default now()
);
alter table public.market_tradein_requests enable row level security;
create policy market_tradein_admin on public.market_tradein_requests for all using (public.is_market_admin()) with check (public.is_market_admin());

create or replace function public.submit_tradein(
  p_brand text, p_model text, p_period text, p_condition text, p_price int,
  p_photos text[], p_name text, p_phone text, p_mode text
) returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if coalesce(trim(p_brand), '') = '' or coalesce(trim(p_model), '') = '' then raise exception 'brand_model_required'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'contact_required'; end if;
  if p_mode not in ('direct', 'consign') then raise exception 'invalid_mode'; end if;
  if p_price is not null and p_price < 0 then raise exception 'invalid_price'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 10 then raise exception 'too_many_photos'; end if;
  insert into public.market_tradein_requests (brand, model, period_used, condition_note, desired_price_krw, photos, contact_name, contact_phone, mode)
  values (trim(p_brand), trim(p_model), p_period, p_condition, p_price, coalesce(p_photos, '{}'), trim(p_name), trim(p_phone), p_mode)
  returning id into new_id;
  return new_id;  -- 접수 번호만 돌려준다. 매입·판매 확정이 아님.
end $$;
revoke all on function public.submit_tradein(text,text,text,text,int,text[],text,text,text) from public;
grant execute on function public.submit_tradein(text,text,text,text,int,text[],text,text,text) to anon, authenticated;

-- ── 상품 문의 (익명 입력, 관리자만 조회) ──
create table if not exists public.market_inquiries (
  id uuid primary key default gen_random_uuid(),
  product_code text not null,
  contact_name text,
  contact_phone text,
  message text not null,
  kind text not null check (kind in ('구매 문의','방문 예약','전화 문의','카카오 문의')),
  created_at timestamptz not null default now()
);
alter table public.market_inquiries enable row level security;
create policy market_inquiries_admin on public.market_inquiries for all using (public.is_market_admin()) with check (public.is_market_admin());

create or replace function public.submit_inquiry(p_code text, p_kind text, p_name text, p_phone text, p_message text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not exists (select 1 from public.market_products where code = p_code and status in ('판매 가능','예약 중')) then raise exception 'product_not_available'; end if;
  if p_kind not in ('구매 문의','방문 예약','전화 문의','카카오 문의') then raise exception 'invalid_kind'; end if;
  if coalesce(trim(p_message), '') = '' then raise exception 'message_required'; end if;
  insert into public.market_inquiries (product_code, contact_name, contact_phone, message, kind)
  values (p_code, nullif(trim(p_name), ''), nullif(trim(p_phone), ''), trim(p_message), p_kind)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.submit_inquiry(text,text,text,text,text) from public;
grant execute on function public.submit_inquiry(text,text,text,text,text) to anon, authenticated;

-- 상태 변경 감사: 관리자가 상태를 바꿀 때 이전 값을 남긴다 (전이 규칙은 lib/market-logic.js 와 같아야 함)
create table if not exists public.market_status_logs (
  id bigint generated by default as identity primary key,
  product_id uuid not null references public.market_products(id),
  from_status text,
  to_status text not null,
  actor uuid,
  created_at timestamptz not null default now()
);
alter table public.market_status_logs enable row level security;
create policy market_status_logs_admin on public.market_status_logs for all using (public.is_market_admin()) with check (public.is_market_admin());
