create extension if not exists pgcrypto;
create table if not exists public.purchase_receipts(id uuid primary key default gen_random_uuid(),supplier text not null,invoice_no text,purchase_date date not null default current_date,grade text not null check(grade in('Kraft','White Duplex','Golden Yellow')),gsm integer not null check(gsm>0),bf numeric(6,2) not null check(bf>0),total_weight_kg numeric(12,3) not null check(total_weight_kg>0),price_per_kg numeric(12,4) not null check(price_per_kg>=0),total_cost numeric(14,2) not null check(total_cost>=0),created_at timestamptz not null default now());
create table if not exists public.production_jobs(id uuid primary key default gen_random_uuid(),job_no text not null unique,customer text,product text not null,order_qty integer not null check(order_qty>0),due_date date,notes text,status text not null default 'open' check(status in('open','in_progress','completed','cancelled')),created_at timestamptz not null default now());
create table if not exists public.rolls(id uuid primary key default gen_random_uuid(),reel_id text not null unique,grade text not null check(grade in('Kraft','White Duplex','Golden Yellow')),gsm integer not null check(gsm>0),bf numeric(6,2) not null check(bf>0),width_mm numeric(10,2) not null check(width_mm>0),original_weight_kg numeric(12,3) not null check(original_weight_kg>0),current_weight_kg numeric(12,3) not null check(current_weight_kg>=0),status text not null default 'available' check(status in('available','issued','depleted','hold')),source_type text not null default 'opening' check(source_type in('opening','purchase')),purchase_receipt_id uuid references public.purchase_receipts(id),unit_cost_per_kg numeric(12,4) not null default 0,created_at timestamptz not null default now(),check(current_weight_kg<=original_weight_kg));
create table if not exists public.roll_issues(id uuid primary key default gen_random_uuid(),job_id uuid not null references public.production_jobs(id),reel_id text not null references public.rolls(reel_id),weight_kg numeric(12,3) not null check(weight_kg>0),issue_method text not null check(issue_method in('exact','bulk')),unit_cost_per_kg numeric(12,4) not null default 0,created_at timestamptz not null default now());
create table if not exists public.roll_returns(id uuid primary key default gen_random_uuid(),job_id uuid not null references public.production_jobs(id),issue_id uuid not null references public.roll_issues(id),reel_id text not null references public.rolls(reel_id),weight_kg numeric(12,3) not null check(weight_kg>0),return_date date not null default current_date,condition text not null default 'Reusable' check(condition in('Reusable','Damaged')),created_at timestamptz not null default now());
create table if not exists public.wastage_entries(id uuid primary key default gen_random_uuid(),job_id uuid not null references public.production_jobs(id),weight_kg numeric(12,3) not null check(weight_kg>0),reason text not null,waste_date date not null default current_date,created_at timestamptz not null default now());
create index if not exists rolls_grade_status_idx on public.rolls(grade,status);create index if not exists roll_issues_job_idx on public.roll_issues(job_id);create index if not exists roll_returns_job_idx on public.roll_returns(job_id);create index if not exists wastage_job_idx on public.wastage_entries(job_id);
create or replace view public.weighted_average_cost as select grade,case when sum(total_weight_kg)=0 then 0 else sum(total_cost)/sum(total_weight_kg) end avg_price_per_kg,sum(total_weight_kg) purchased_weight_kg,sum(total_cost) purchase_value from public.purchase_receipts group by grade;
create or replace function public.issue_exact_reels(p_job_id uuid,p_reel_ids text[]) returns void language plpgsql security invoker as $$ declare r public.rolls%rowtype; n integer:=0; begin if not exists(select 1 from public.production_jobs where id=p_job_id and status in('open','in_progress')) then raise exception 'Job is not open';end if; for r in select * from public.rolls where reel_id=any(p_reel_ids) order by reel_id for update loop n:=n+1;if r.status<>'available' or r.current_weight_kg<=0 then raise exception 'Reel % unavailable',r.reel_id;end if;insert into public.roll_issues(job_id,reel_id,weight_kg,issue_method,unit_cost_per_kg) values(p_job_id,r.reel_id,r.current_weight_kg,'exact',r.unit_cost_per_kg);update public.rolls set current_weight_kg=0,status='issued' where id=r.id;end loop;if n<>coalesce(array_length(p_reel_ids,1),0) then raise exception 'One or more reels not found';end if;update public.production_jobs set status='in_progress' where id=p_job_id;end $$;
create or replace function public.issue_bulk_fifo(p_job_id uuid,p_grade text,p_weight_kg numeric) returns void language plpgsql security invoker as $$ declare r public.rolls%rowtype; rem numeric(12,3); take_kg numeric(12,3);begin if p_weight_kg<=0 then raise exception 'Weight must be positive';end if;if not exists(select 1 from public.production_jobs where id=p_job_id and status in('open','in_progress')) then raise exception 'Job is not open';end if;rem:=p_weight_kg;for r in select * from public.rolls where grade=p_grade and status='available' and current_weight_kg>0 order by created_at,id for update loop exit when rem<=0;take_kg:=least(r.current_weight_kg,rem);insert into public.roll_issues(job_id,reel_id,weight_kg,issue_method,unit_cost_per_kg) values(p_job_id,r.reel_id,take_kg,'bulk',r.unit_cost_per_kg);update public.rolls set current_weight_kg=current_weight_kg-take_kg,status=case when current_weight_kg-take_kg<=0 then 'issued' else 'available' end where id=r.id;rem:=rem-take_kg;end loop;if rem>0 then raise exception 'Insufficient stock; short by % kg',rem;end if;update public.production_jobs set status='in_progress' where id=p_job_id;end $$;
create or replace function public.record_roll_return(p_job_id uuid,p_issue_id uuid,p_reel_id text,p_weight_kg numeric,p_return_date date,p_condition text) returns void language plpgsql security invoker as $$ declare issued numeric;returned numeric;rr public.rolls%rowtype;begin select * into rr from public.rolls where reel_id=p_reel_id for update;if not found then raise exception 'Reel not found';end if;select weight_kg into issued from public.roll_issues where id=p_issue_id and job_id=p_job_id and reel_id=p_reel_id;if issued is null then raise exception 'Issue not found';end if;select coalesce(sum(weight_kg),0) into returned from public.roll_returns where issue_id=p_issue_id;if p_weight_kg<=0 or returned+p_weight_kg>issued then raise exception 'Return exceeds issued balance';end if;if p_condition not in('Reusable','Damaged') then raise exception 'Invalid condition';end if;insert into public.roll_returns(job_id,issue_id,reel_id,weight_kg,return_date,condition) values(p_job_id,p_issue_id,p_reel_id,p_weight_kg,p_return_date,p_condition);if p_condition='Reusable' then update public.rolls set current_weight_kg=current_weight_kg+p_weight_kg,status='available' where id=rr.id;end if;end $$;
-- RLS enabled. These policies allow authenticated project users. Create staff accounts
-- yourself in Supabase Authentication; never enable anonymous access for business data.
alter table public.purchase_receipts enable row level security;alter table public.production_jobs enable row level security;alter table public.rolls enable row level security;alter table public.roll_issues enable row level security;alter table public.roll_returns enable row level security;alter table public.wastage_entries enable row level security;
grant select,insert,update,delete on public.purchase_receipts,public.production_jobs,public.rolls,public.roll_issues,public.roll_returns,public.wastage_entries to authenticated;grant select on public.weighted_average_cost to authenticated;grant execute on function public.issue_exact_reels(uuid,text[]) to authenticated;grant execute on function public.issue_bulk_fifo(uuid,text,numeric) to authenticated;grant execute on function public.record_roll_return(uuid,uuid,text,numeric,date,text) to authenticated;

create policy "staff_access" on public.purchase_receipts for all to authenticated using (true) with check (true);
create policy "staff_access" on public.production_jobs for all to authenticated using (true) with check (true);
create policy "staff_access" on public.rolls for all to authenticated using (true) with check (true);
create policy "staff_access" on public.roll_issues for all to authenticated using (true) with check (true);
create policy "staff_access" on public.roll_returns for all to authenticated using (true) with check (true);
create policy "staff_access" on public.wastage_entries for all to authenticated using (true) with check (true);

-- =========================================================
-- BOX CALCULATION REPORT GENERATOR
-- ADMINISTRATOR ONLY
-- =========================================================

CREATE TABLE IF NOT EXISTS public.calculation_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  set_name text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'generated')),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.box_calculations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  calculation_set_id uuid NOT NULL
    REFERENCES public.calculation_sets(id) ON DELETE CASCADE,
  box_number integer NOT NULL,
  calculation_data jsonb NOT NULL,
  costing_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS calculation_sets_created_by_idx
ON public.calculation_sets(created_by);

CREATE INDEX IF NOT EXISTS box_calculations_set_idx
ON public.box_calculations(calculation_set_id);

-- Enable administrator-only access
ALTER TABLE public.calculation_sets
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.box_calculations
ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_access_calculation_sets"
ON public.calculation_sets
FOR ALL TO authenticated
USING (public.is_erp_admin())
WITH CHECK (public.is_erp_admin());

CREATE POLICY "admin_access_box_calculations"
ON public.box_calculations
FOR ALL TO authenticated
USING (public.is_erp_admin())
WITH CHECK (public.is_erp_admin());
