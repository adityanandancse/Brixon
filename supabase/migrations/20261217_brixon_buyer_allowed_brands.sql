-- Brixon: per-buyer brand allow-list ("show only these brands")
begin;

create table if not exists public.brixon_buyer_allowed_brands (
  id          uuid primary key default gen_random_uuid(),
  buyer_id    uuid not null references public.brixon_buyers(id) on delete cascade,
  brand       text not null,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);

alter table public.brixon_buyer_allowed_brands drop constraint if exists brixon_bbab_buyer_brand_uniq;
alter table public.brixon_buyer_allowed_brands add constraint brixon_bbab_buyer_brand_uniq unique (buyer_id, brand);

alter table public.brixon_buyer_allowed_brands enable row level security;
drop policy if exists brixon_bbab_admin on public.brixon_buyer_allowed_brands;
create policy brixon_bbab_admin on public.brixon_buyer_allowed_brands
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on table public.brixon_buyer_allowed_brands to authenticated, service_role;
revoke all on table public.brixon_buyer_allowed_brands from anon;
revoke truncate, trigger, references on table public.brixon_buyer_allowed_brands from authenticated;

-- Helper: allow-list first, then existing hide rules (body otherwise identical to live)
create or replace function public.brixon_is_article_hidden_for_buyer(p_buyer_id uuid, p_article_no text)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_item  text;
  v_brand text;
begin
  if p_buyer_id is null then return false; end if;
  select item, brand into v_item, v_brand from public.articles where article_no = p_article_no;

  if exists (select 1 from public.brixon_buyer_allowed_brands a where a.buyer_id = p_buyer_id)
     and not exists (select 1 from public.brixon_buyer_allowed_brands a
                     where a.buyer_id = p_buyer_id and a.brand = v_brand) then
    return true;
  end if;

  return exists (
    select 1 from public.brixon_buyer_hidden_rules r
    where r.buyer_id = p_buyer_id
      and (
        (r.rule_type = 'article' and r.article_no = p_article_no) or
        (r.rule_type = 'range'   and p_article_no ~ '^\d+$' and p_article_no::bigint between r.range_start and r.range_end) or
        (r.rule_type = 'item'    and r.match_value = v_item) or
        (r.rule_type = 'brand'   and r.match_value = v_brand)
      )
  );
end$function$;

-- Admin RPC: list
drop function if exists public.brixon_list_buyer_allowed_brands(uuid);
create function public.brixon_list_buyer_allowed_brands(p_buyer_id uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  return coalesce((
    select jsonb_agg(a.brand order by a.brand)
    from public.brixon_buyer_allowed_brands a where a.buyer_id = p_buyer_id
  ), '[]'::jsonb);
end $function$;

-- Admin RPC: replace whole list (empty array = clear = buyer sees all brands)
drop function if exists public.brixon_set_buyer_allowed_brands(uuid, text[]);
create function public.brixon_set_buyer_allowed_brands(p_buyer_id uuid, p_brands text[])
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_clean   text[];
  v_unknown text;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if not exists (select 1 from public.brixon_buyers b where b.id = p_buyer_id) then raise exception 'buyer_not_found'; end if;

  select coalesce(array_agg(distinct s.b order by s.b), '{}'::text[]) into v_clean
  from (select nullif(btrim(x), '') as b from unnest(coalesce(p_brands, '{}'::text[])) x) s
  where s.b is not null;

  select u.b into v_unknown
  from unnest(v_clean) as u(b)
  where not exists (select 1 from public.articles a where a.brand = u.b)
  limit 1;
  if v_unknown is not null then raise exception 'unknown_brand: %', v_unknown; end if;

  delete from public.brixon_buyer_allowed_brands
  where buyer_id = p_buyer_id and brand <> all(v_clean);

  insert into public.brixon_buyer_allowed_brands(buyer_id, brand)
  select p_buyer_id, u.b from unnest(v_clean) as u(b)
  on conflict (buyer_id, brand) do nothing;

  return public.brixon_list_buyer_allowed_brands(p_buyer_id);
end $function$;

revoke all on function public.brixon_list_buyer_allowed_brands(uuid) from public, anon;
revoke all on function public.brixon_set_buyer_allowed_brands(uuid, text[]) from public, anon;
grant execute on function public.brixon_list_buyer_allowed_brands(uuid) to authenticated, service_role;
grant execute on function public.brixon_set_buyer_allowed_brands(uuid, text[]) to authenticated, service_role;

commit;