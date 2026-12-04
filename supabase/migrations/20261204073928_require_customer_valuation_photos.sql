begin;

-- Reuse the token validation and request lock, then enforce the active photo
-- set in the same transaction that submits the request and creates the vehicle.
create function public.valuation_submit_with_required_photos(p_id uuid, p_hash text, p_payload jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  state jsonb;
  missing jsonb;
begin
  state := public.valuation_intake_submit(p_id, p_hash, null);
  if (state->>'submitted')::boolean then
    return state;
  end if;

  select coalesce(jsonb_agg(required.shot order by required.position), '[]'::jsonb)
    into missing
    from unnest(array['registration_back', 'front', 'rear', 'left', 'right', 'interior',
      'interior_rear', 'dashboard', 'cabin_dashboard']) with ordinality as required(shot, position)
    where not exists (
      select 1 from public.valuation_photos photo
      where photo.request_id = p_id and photo.shot = required.shot and not photo.removed
    );

  if jsonb_array_length(missing) > 0 then
    return state || jsonb_build_object('missing_shots', missing);
  end if;
  if p_payload is null then
    return state;
  end if;

  return public.valuation_intake_submit(p_id, p_hash, p_payload);
end;
$$;

revoke all on function public.valuation_submit_with_required_photos(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.valuation_submit_with_required_photos(uuid, text, jsonb) to service_role;

commit;
