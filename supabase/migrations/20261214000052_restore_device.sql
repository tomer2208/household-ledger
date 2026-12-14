-- An iPhone removed in the app by mistake can come back. With the household key an iPhone is
-- known by its name, so a removed "iPhone" kept turning away every later iPhone of that name,
-- and the Shortcut only said the key wasn't valid (capture now says the iPhone was removed).
create function public.restore_device(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.device_tokens set revoked_at = null
  where id = p_id and household_id = app.require_household() and revoked_at is not null
    and token_hash is null;   -- an old per-device token stays revoked: its Shortcut is replaced
  if not found then
    raise exception 'unknown device' using errcode = 'P0002';
  end if;
end $$;

revoke execute on function public.restore_device(uuid) from public, anon;
grant execute on function public.restore_device(uuid) to authenticated;
