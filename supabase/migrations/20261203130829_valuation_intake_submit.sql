begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Only the intake Edge Function can call this RPC. A null payload checks the
-- draft token before OCR. A verified payload submits and links the same draft.
create function public.valuation_intake_submit(p_id uuid, p_hash text, p_payload jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  request_row public.valuation_requests;
  token_row public.valuation_tokens;
  registration public.valuation_photos;
  odometer public.valuation_photos;
  customer_data jsonb;
  technical_data jsonb;
  saved_car_id bigint;
  duplicate_vehicle boolean;
  vehicle_vin text;
  vehicle_plate text;
  normalized_plate text;
begin
  select * into request_row from public.valuation_requests
    where id = p_id and is_test = false for update;
  if not found then raise exception 'Poptávka není dostupná.'; end if;

  select * into token_row from public.valuation_tokens
    where request_id = p_id and hash = p_hash and purpose = 'draft' and expires_at > now() for update;
  if not found then raise exception 'Odkaz není platný nebo již vypršel.'; end if;

  if request_row.submitted_at is not null then
    return jsonb_build_object('submitted', true, 'number', request_row.number, 'car_id', request_row.converted_car_id);
  end if;
  if token_row.used_at is not null or request_row.status <> 'draft' then
    raise exception 'Podání nelze odeslat.';
  end if;

  select * into registration from public.valuation_photos
    where request_id = p_id and shot = 'registration_back' and removed = false
    order by created_at desc, id desc limit 1;
  select * into odometer from public.valuation_photos
    where request_id = p_id and shot = 'dashboard' and removed = false
    order by created_at desc, id desc limit 1;
  if p_payload is null then
    return jsonb_build_object(
      'submitted', false,
      'registration', case when registration.id is not null then jsonb_build_object('id', registration.id, 'path', registration.path) end,
      'odometer', case when odometer.id is not null then jsonb_build_object('id', odometer.id, 'path', odometer.path) end
    );
  end if;

  if registration.id is null or registration.id::text is distinct from p_payload->>'registration_id' then
    raise exception 'Fotografie technického průkazu se změnila. Odeslání zopakujte.';
  end if;
  if p_payload->>'odometer_id' is not null and odometer.id::text is distinct from p_payload->>'odometer_id' then
    raise exception 'Fotografie tachometru se změnila. Odeslání zopakujte.';
  end if;

  customer_data := p_payload->'data';
  technical_data := p_payload->'technical';
  vehicle_vin := customer_data->>'vin';
  vehicle_plate := coalesce(customer_data->>'spz', '');
  normalized_plate := upper(regexp_replace(vehicle_plate, '[^A-Z0-9]', '', 'gi'));
  if jsonb_typeof(technical_data) is distinct from 'object' or vehicle_vin is null or vehicle_vin !~ '^[A-HJ-NPR-Z0-9]{17}$' then
    raise exception 'Chybí ověřený VIN z technického průkazu.';
  end if;

  -- The manual conversion takes the same lock. Empty plates never match.
  perform pg_advisory_xact_lock(774201);
  select exists (
    select 1 from public.cars
    where upper(regexp_replace(coalesce(vin, ''), '[^A-Z0-9]', '', 'gi')) = vehicle_vin
       or (normalized_plate <> '' and upper(regexp_replace(coalesce(spz, ''), '[^A-Z0-9]', '', 'gi')) = normalized_plate)
  ) into duplicate_vehicle;

  if not duplicate_vehicle then
    insert into public.cars (
      name, year, km, vin, spz, status, lifecycle_stage, deal_type, valuation_date,
      created_by, updated_by, technical_params, customer_info, checklist, equipment, notes, photos,
      damage_report, ai_technical_report, customer_expected_price
    ) values (
      coalesce(nullif(btrim(concat_ws(' ', nullif(customer_data->>'brand', ''), nullif(customer_data->>'model', ''))), ''), 'Vůz ' || vehicle_vin),
      customer_data->>'year', (customer_data->>'km')::bigint, vehicle_vin, vehicle_plate,
      'valuation', 'valuation', 'buyout', current_date, 'Online nacenění', 'Online nacenění',
      technical_data || jsonb_build_object('onlineValuation', customer_data, 'onlineValuationPricing', request_row.pricing),
      jsonb_build_object('firstName', customer_data->>'full_name', 'lastName', '', 'phone', customer_data->>'phone',
        'email', customer_data->>'email', 'preferredContact', customer_data->>'preferred_contact', 'notes', customer_data->>'additional'),
      case when customer_data->>'keys' = 'yes' then '{"Počet klíčů 2x": true}'::jsonb else '{}'::jsonb end,
      '{}', '[]', '[]',
      jsonb_strip_nulls(jsonb_build_object(
        'exterior', coalesce(nullif(customer_data->>'damage_description', ''),
          case when customer_data->>'damage' = 'yes' then 'Současné poškození uvedené zákazníkem' end),
        'technical', coalesce(nullif(customer_data->>'faults_description', ''),
          case when customer_data->>'faults' = 'yes' then 'Technická závada uvedená zákazníkem' end),
        'otherDamage', coalesce(nullif(customer_data->>'accident_description', ''),
          case when customer_data->>'accident' = 'yes' then 'Dřívější havárie uvedená zákazníkem' end)
      )),
      p_payload->>'report', (customer_data->>'customer_expected_price')::numeric
    ) returning id into saved_car_id;
  end if;

  update public.valuation_requests
    set data = customer_data, status = 'new', submitted_at = now(), updated_at = now(),
        revision = revision + 1, retain_until = now() + interval '180 days', converted_car_id = saved_car_id
    where id = p_id;
  update public.valuation_tokens set used_at = now() where id = token_row.id;
  insert into public.valuation_events(request_id, kind, detail) values (
    p_id, 'submit', jsonb_build_object('manual_intake', true, 'mail', 'disabled',
      'duplicate_vehicle', duplicate_vehicle, 'registry_available', p_payload->'registry_available')
  );
  if saved_car_id is not null then
    insert into public.valuation_events(request_id, kind, detail)
      values (p_id, 'convert', jsonb_build_object('automatic', true, 'car_id', saved_car_id));
  end if;

  return jsonb_build_object('submitted', true, 'number', request_row.number, 'car_id', saved_car_id);
end;
$$;

revoke all on function public.valuation_intake_submit(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.valuation_intake_submit(uuid, text, jsonb) to service_role;
commit;
