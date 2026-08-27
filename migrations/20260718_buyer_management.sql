-- Buyer management: admin controls to set a buyer's access status and edit
-- their core record. Both functions are admin-gated (is_admin) and run as
-- security definer so the desk can manage buyers without direct table grants.
--
-- Access states (brixon_buyer_status enum): invited, active, suspended, view_only
--   active     -> browse + order
--   view_only  -> browse, cannot order
--   invited    -> browse, cannot order (until activated)
--   suspended  -> no access (browse + order RPCs blocked elsewhere)

-- Set a buyer's access status.
create or replace function public.brixon_set_buyer_status(p_buyer_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if p_status not in ('active','view_only','suspended','invited') then raise exception 'invalid_status'; end if;
  update public.brixon_buyers set status = p_status::brixon_buyer_status, updated_at=now() where id = p_buyer_id;
  if not found then raise exception 'buyer_not_found'; end if;
  return jsonb_build_object('id',p_buyer_id,'status',p_status);
end $$;
grant execute on function public.brixon_set_buyer_status(uuid,text) to authenticated;

-- Edit a buyer's core record. Blank inputs are ignored (existing value kept);
-- note that changing fto_party_no re-links the buyer to a different FTO party.
create or replace function public.brixon_update_buyer(p_buyer_id uuid, p_party_name text, p_contact_email text, p_fto_party_no text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update public.brixon_buyers
    set party_name = coalesce(nullif(trim(p_party_name),''), party_name),
        contact_email = coalesce(nullif(trim(p_contact_email),''), contact_email),
        fto_party_no = coalesce(nullif(trim(p_fto_party_no),''), fto_party_no),
        updated_at = now()
  where id = p_buyer_id;
  if not found then raise exception 'buyer_not_found'; end if;
  return (select row_to_json(b)::jsonb from public.brixon_buyers b where b.id=p_buyer_id);
end $$;
grant execute on function public.brixon_update_buyer(uuid,text,text,text) to authenticated;
