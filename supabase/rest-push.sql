-- 在既有專案另加兩張表。訓練文件、歷史與備份格式各自維持原狀。
begin;

create table if not exists public.rest_push_subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  subscription jsonb,
  registration_id uuid not null default gen_random_uuid(),
  active boolean not null default true,
  last_version bigint not null default 0,
  primary key (user_id, device_id),
  check (active = (subscription is not null))
);
create table if not exists public.rest_push_schedules (
  user_id uuid not null,
  device_id uuid not null,
  version bigint not null,
  deadline timestamptz not null,
  retry_after timestamptz not null default '-infinity',
  primary key (user_id, device_id),
  foreign key (user_id, device_id) references public.rest_push_subscriptions on delete cascade
);
create index if not exists rest_push_due on public.rest_push_schedules (deadline);

alter table public.rest_push_subscriptions enable row level security;
alter table public.rest_push_schedules enable row level security;
revoke all on table public.rest_push_subscriptions, public.rest_push_schedules from public, anon, authenticated;
grant select on table public.rest_push_subscriptions, public.rest_push_schedules to authenticated;
drop policy if exists rest_push_subscriptions_read_own on public.rest_push_subscriptions;
create policy rest_push_subscriptions_read_own on public.rest_push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists rest_push_schedules_read_own on public.rest_push_schedules;
create policy rest_push_schedules_read_own on public.rest_push_schedules
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.register_rest_push(p_device_id uuid, p_subscription jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := p_subscription ->> 'endpoint';
begin
  if v_uid is null then raise insufficient_privilege; end if;
  if p_device_id is null or length(p_subscription::text) > 8192 or
     (v_endpoint ~ '^https://([a-z0-9-]+[.])*push[.]apple[.]com/[^[:space:]#]+$') is not true or
     (p_subscription #>> '{keys,p256dh}' ~ '^[A-Za-z0-9_-]{87}$') is not true or
     (p_subscription #>> '{keys,auth}' ~ '^[A-Za-z0-9_-]{22}$') is not true then
    raise exception 'Invalid Apple push subscription' using errcode = '22023';
  end if;
  insert into public.rest_push_subscriptions as s (user_id, device_id, subscription)
    values (v_uid, p_device_id, p_subscription)
    on conflict (user_id, device_id) do update
      set subscription = excluded.subscription, active = true, registration_id = gen_random_uuid()
      where not s.active or s.subscription is distinct from excluded.subscription;
  if found then
    delete from public.rest_push_schedules where user_id = v_uid and device_id = p_device_id;
  end if;
  return true;
end; $$;

create or replace function public.disable_rest_push(p_device_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise insufficient_privilege; end if;
  update public.rest_push_subscriptions set active = false, subscription = null
    where user_id = v_uid and device_id = p_device_id;
  delete from public.rest_push_schedules where user_id = v_uid and device_id = p_device_id;
  return true;
end; $$;

-- 以訂閱列為同一台裝置所有改動的交易鎖。刪掉排程後仍記得已接受的最大版號。
create or replace function public.set_rest_push_schedule(p_device_id uuid, p_version bigint, p_deadline timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  s public.rest_push_subscriptions%rowtype;
begin
  if v_uid is null then raise insufficient_privilege; end if;
  if p_version is null or p_version not between 1 and 9007199254740991 or
     (p_deadline is not null and not isfinite(p_deadline)) then
    raise exception 'Invalid rest version or deadline' using errcode = '22023';
  end if;
  select * into s from public.rest_push_subscriptions
    where user_id = v_uid and device_id = p_device_id for update;
  if not found or not s.active or p_version < s.last_version then return false; end if;
  if p_version = s.last_version then
    if p_deadline is null then
      return not exists (select 1 from public.rest_push_schedules
        where user_id = v_uid and device_id = p_device_id);
    end if;
    return exists (select 1 from public.rest_push_schedules where user_id = v_uid
      and device_id = p_device_id and version = p_version and deadline = p_deadline);
  end if;
  update public.rest_push_subscriptions set last_version = p_version
    where user_id = v_uid and device_id = p_device_id;
  if p_deadline is null or p_deadline < clock_timestamp() - interval '1 minute' then
    delete from public.rest_push_schedules where user_id = v_uid and device_id = p_device_id;
    return p_deadline is null;
  else
    insert into public.rest_push_schedules (user_id, device_id, version, deadline)
      values (v_uid, p_device_id, p_version, p_deadline)
      on conflict (user_id, device_id) do update
        set version = excluded.version, deadline = excluded.deadline, retry_after = '-infinity';
  end if;
  return true;
end; $$;

-- Edge 發送前重新核對（Cron 快照可能已過時）。原子取走後才可向推播服務送一次。
create or replace function public.claim_rest_push(p_user_id uuid, p_device_id uuid, p_version bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.rest_push_subscriptions%rowtype;
begin
  select * into s from public.rest_push_subscriptions
    where user_id = p_user_id and device_id = p_device_id for update;
  if not found or not s.active or s.last_version <> p_version then return null; end if;
  delete from public.rest_push_schedules where user_id = p_user_id and device_id = p_device_id
    and version = p_version and deadline <= clock_timestamp()
    and deadline >= clock_timestamp() - interval '1 minute';
  if not found then return null; end if;
  return jsonb_build_object('subscription', s.subscription, 'registration_id', s.registration_id);
end; $$;

-- 舊端點延遲回來的 404/410，不能停用已重新登記的訂閱。
create or replace function public.expire_rest_push(p_user_id uuid, p_device_id uuid, p_registration_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.rest_push_subscriptions set active = false, subscription = null
    where user_id = p_user_id and device_id = p_device_id and registration_id = p_registration_id;
  if found then
    delete from public.rest_push_schedules where user_id = p_user_id and device_id = p_device_id;
  end if;
end; $$;

revoke all on function public.register_rest_push(uuid,jsonb), public.disable_rest_push(uuid),
  public.set_rest_push_schedule(uuid,bigint,timestamptz), public.claim_rest_push(uuid,uuid,bigint),
  public.expire_rest_push(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.register_rest_push(uuid,jsonb), public.disable_rest_push(uuid),
  public.set_rest_push_schedule(uuid,bigint,timestamptz) to authenticated;
grant execute on function public.claim_rest_push(uuid,uuid,bigint), public.expire_rest_push(uuid,uuid,uuid) to service_role;

-- P298B：每位使用者最多 10 台啟用中的推播裝置。upsert 也會先觸發 BEFORE INSERT，所以不算同一台裝置；停用的舊裝置不佔名額。
create or replace function public.limit_rest_push_devices()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 938412));
  if (select count(*) from public.rest_push_subscriptions where user_id = new.user_id
      and device_id <> new.device_id and active) >= 10 then
    raise exception 'Too many push devices' using errcode = '22023';
  end if;
  return new;
end; $$;
revoke all on function public.limit_rest_push_devices() from public, anon, authenticated;
create or replace trigger rest_push_device_limit
  before insert on public.rest_push_subscriptions
  for each row execute function public.limit_rest_push_devices();

notify pgrst, 'reload schema';
commit;
