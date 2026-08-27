-- Staff admin account management: the owner (or an admin with manage_admins)
-- can list staff admins, edit their granular permissions, and remove them.
--
-- All functions run as SECURITY DEFINER and are gated so only an owner or an
-- admin holding perm_manage_admins may call them. The owner is protected: their
-- permissions cannot be edited and their account cannot be removed here. A
-- non-owner can never edit or remove themselves (prevents self-escalation).
--
-- brixon_admins columns: id (= auth user id), email, name, role
--   (enum brixon_admin_role: 'owner' + non-owner e.g. 'sales_desk'),
--   perm_view_reports, perm_manage_orders, perm_manage_pricing,
--   perm_manage_discounts, perm_manage_buyers, perm_edit_billing,
--   perm_manage_catalogue, perm_manage_rm, perm_manage_admins,
--   created_at, last_active_at.

-- Caller gate: true when the current user is an owner or holds manage_admins.
create or replace function public.brixon_can_manage_admins()
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists (
    select 1 from public.brixon_admins
    where id = auth.uid()
      and (role = 'owner' or perm_manage_admins = true)
  );
$$;
grant execute on function public.brixon_can_manage_admins() to authenticated;

-- List all admins, owner-first then oldest-first. Each row exposes the role,
-- an is_owner convenience flag, and the nine permission booleans as an object.
create or replace function public.brixon_list_admins()
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  result jsonb;
begin
  if not public.brixon_can_manage_admins() then raise exception 'no_permission'; end if;

  select coalesce(jsonb_agg(row_obj order by is_owner_sort desc, created_at asc), '[]'::jsonb)
  into result
  from (
    select
      (a.role = 'owner') as is_owner_sort,
      a.created_at as created_at,
      jsonb_build_object(
        'id', a.id,
        'email', a.email,
        'name', a.name,
        'role', a.role,
        'is_owner', (a.role = 'owner'),
        'permissions', jsonb_build_object(
          'view_reports', a.perm_view_reports,
          'manage_orders', a.perm_manage_orders,
          'manage_pricing', a.perm_manage_pricing,
          'manage_discounts', a.perm_manage_discounts,
          'manage_buyers', a.perm_manage_buyers,
          'edit_billing', a.perm_edit_billing,
          'manage_catalogue', a.perm_manage_catalogue,
          'manage_rm', a.perm_manage_rm,
          'manage_admins', a.perm_manage_admins
        ),
        'created_at', a.created_at,
        'last_active_at', a.last_active_at
      ) as row_obj
    from public.brixon_admins a
  ) ordered;

  return result;
end $$;
grant execute on function public.brixon_list_admins() to authenticated;

-- Update a staff admin's nine permission flags from a jsonb object. Missing
-- keys default to false. Owner-protected and self-escalation-protected.
create or replace function public.brixon_update_admin_permissions(p_admin_id uuid, p_permissions jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  target_role text;
  caller_is_owner boolean;
  updated jsonb;
begin
  if not public.brixon_can_manage_admins() then raise exception 'no_permission'; end if;

  select role into target_role from public.brixon_admins where id = p_admin_id;
  if target_role is null then raise exception 'admin_not_found'; end if;

  -- The owner's permissions are implicit and immutable here.
  if target_role = 'owner' then raise exception 'cannot_edit_owner'; end if;

  -- A non-owner may not edit their own permissions (no self-escalation).
  select exists (
    select 1 from public.brixon_admins where id = auth.uid() and role = 'owner'
  ) into caller_is_owner;
  if p_admin_id = auth.uid() and not caller_is_owner then
    raise exception 'cannot_edit_self';
  end if;

  update public.brixon_admins set
    perm_view_reports     = coalesce((p_permissions->>'view_reports')::boolean, false),
    perm_manage_orders    = coalesce((p_permissions->>'manage_orders')::boolean, false),
    perm_manage_pricing   = coalesce((p_permissions->>'manage_pricing')::boolean, false),
    perm_manage_discounts = coalesce((p_permissions->>'manage_discounts')::boolean, false),
    perm_manage_buyers    = coalesce((p_permissions->>'manage_buyers')::boolean, false),
    perm_edit_billing     = coalesce((p_permissions->>'edit_billing')::boolean, false),
    perm_manage_catalogue = coalesce((p_permissions->>'manage_catalogue')::boolean, false),
    perm_manage_rm        = coalesce((p_permissions->>'manage_rm')::boolean, false),
    perm_manage_admins    = coalesce((p_permissions->>'manage_admins')::boolean, false)
  where id = p_admin_id;

  select jsonb_build_object(
    'id', a.id,
    'email', a.email,
    'name', a.name,
    'role', a.role,
    'is_owner', (a.role = 'owner'),
    'permissions', jsonb_build_object(
      'view_reports', a.perm_view_reports,
      'manage_orders', a.perm_manage_orders,
      'manage_pricing', a.perm_manage_pricing,
      'manage_discounts', a.perm_manage_discounts,
      'manage_buyers', a.perm_manage_buyers,
      'edit_billing', a.perm_edit_billing,
      'manage_catalogue', a.perm_manage_catalogue,
      'manage_rm', a.perm_manage_rm,
      'manage_admins', a.perm_manage_admins
    ),
    'created_at', a.created_at,
    'last_active_at', a.last_active_at
  ) into updated
  from public.brixon_admins a where a.id = p_admin_id;

  return updated;
end $$;
grant execute on function public.brixon_update_admin_permissions(uuid, jsonb) to authenticated;

-- Remove a staff admin. Owner-protected; a caller may never remove themselves.
create or replace function public.brixon_remove_admin(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  target_role text;
begin
  if not public.brixon_can_manage_admins() then raise exception 'no_permission'; end if;

  select role into target_role from public.brixon_admins where id = p_admin_id;
  if target_role is null then raise exception 'admin_not_found'; end if;
  if target_role = 'owner' then raise exception 'cannot_remove_owner'; end if;
  if p_admin_id = auth.uid() then raise exception 'cannot_remove_self'; end if;

  delete from public.brixon_admins where id = p_admin_id;

  return jsonb_build_object('removed', true);
end $$;
grant execute on function public.brixon_remove_admin(uuid) to authenticated;

notify pgrst, 'reload schema';
