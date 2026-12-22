-- 階段二：整份同步。由使用者把本檔完整貼到此專案的 SQL Editor 執行。
-- https://qdpiguoxuchtuzbdcohz.supabase.co
-- 不需把資料庫密碼或高權限金鑰提供給前端／Codex。可重複執行。
begin;

create table if not exists public.training_documents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  schema_version integer not null check (schema_version > 0),
  revision bigint not null check (revision > 0),
  upload_id uuid not null,
  updated_at timestamptz not null,
  device text not null default '',
  session_count integer not null check (session_count >= 0)
);

create table if not exists public.training_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  schema_version integer not null check (schema_version > 0),
  revision bigint not null check (revision > 0),
  created_at timestamptz not null,
  session_count integer not null check (session_count >= 0),
  kind text not null check (kind in ('normal', 'conflict'))
);

-- 既有安裝也更新外鍵；整份 SQL 可重貼，失敗時由外層交易回滾。
alter table public.training_documents
  drop constraint if exists training_documents_user_id_fkey,
  add constraint training_documents_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.training_history
  drop constraint if exists training_history_user_id_fkey,
  add constraint training_history_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;

create index if not exists training_history_user_kind_id
  on public.training_history (user_id, kind, id desc);

alter table public.training_documents enable row level security;
alter table public.training_history enable row level security;

-- 表與序列的寫入權限不授予任何 App 角色；RLS 另外限制讀取。
revoke all on table public.training_documents, public.training_history from public, anon, authenticated;
revoke all on sequence public.training_history_id_seq from public, anon, authenticated;
grant select on table public.training_documents, public.training_history to authenticated;

do $policies$
begin
  if not exists (select 1 from pg_catalog.pg_policies
      where schemaname = 'public' and tablename = 'training_documents' and policyname = 'training_documents_read_own') then
    create policy training_documents_read_own on public.training_documents
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_catalog.pg_policies
      where schemaname = 'public' and tablename = 'training_history' and policyname = 'training_history_read_own') then
    create policy training_history_read_own on public.training_history
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
end;
$policies$;

-- P319：一般歷史最多 5 份＝最近 2 份，加上另外 3 個最近日期各自的最後 1 份。
-- 日期以台灣時間切日；最近 2 份所在的日期不重複計算。只刪不符規則的舊版，不動主表與衝突副本。
create or replace function public.prune_training_history(p_user_id uuid)
returns void
language sql security definer set search_path = ''
as $function$
  delete from public.training_history
    where user_id = p_user_id and kind = 'normal' and id not in (
      with versions as (
        select id, (created_at at time zone 'Asia/Taipei')::date as day,
            row_number() over (order by id desc) as position
          from public.training_history where user_id = p_user_id and kind = 'normal'
      ), recent as (
        select id, day from versions where position <= 2
      ), daily as (
        select max(id) as id from versions
          where day not in (select day from recent)
          group by day order by day desc limit 3
      )
      select id from recent union all select id from daily
    );
$function$;

revoke all on function public.prune_training_history(uuid) from public, anon, authenticated;

-- Trigger 只由主表更新觸發，存下被取代的版本後依 P319 整理。
create or replace function public.archive_training_document()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
begin
  insert into public.training_history (user_id, data, schema_version, revision, created_at, session_count, kind)
    values (old.user_id, old.data, old.schema_version, old.revision, old.updated_at, old.session_count, 'normal');
  perform public.prune_training_history(old.user_id);
  return new;
end;
$function$;

revoke all on function public.archive_training_document() from public, anon, authenticated;

create or replace trigger training_documents_archive
  before update on public.training_documents
  for each row execute function public.archive_training_document();

-- 同一個使用者的建立、上傳與衝突副本共用交易鎖；空表時也能安全 CAS。
-- 重送目前 upload_id 且內容相同，回原修訂號，不重複寫入／產生歷史。
create or replace function public.upload_training(
  p_base_revision bigint, p_data jsonb, p_upload_id uuid, p_device text default ''
)
returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_current public.training_documents%rowtype;
  v_schema integer;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_base_revision is null or p_base_revision < 0 or p_upload_id is null then
    raise exception 'Invalid revision or upload ID' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object'
      or jsonb_typeof(p_data -> 'schemaVersion') is distinct from 'number'
      or (p_data ->> 'schemaVersion') !~ '^[1-9][0-9]*$'
      or jsonb_typeof(p_data -> 'sessions') is distinct from 'array' then
    raise exception 'Invalid training document' using errcode = '22023';
  end if;
  v_schema := (p_data ->> 'schemaVersion')::integer;
  select count(*)::integer into v_count from jsonb_array_elements(p_data -> 'sessions') as session(value)
    where session.value -> 'counted' = 'true'::jsonb;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 938411));
  select * into v_current from public.training_documents where user_id = v_uid for update;
  if found then
    if v_current.upload_id = p_upload_id then
      if v_current.data is distinct from p_data then
        raise exception 'Upload ID already used for different data' using errcode = '22023';
      end if;
      return jsonb_build_object('status', 'ok', 'revision', v_current.revision,
        'upload_id', v_current.upload_id, 'updated_at', v_current.updated_at, 'session_count', v_current.session_count);
    end if;
    if v_current.revision <> p_base_revision then
      return jsonb_build_object('status', 'conflict', 'revision', v_current.revision,
        'upload_id', v_current.upload_id, 'updated_at', v_current.updated_at, 'session_count', v_current.session_count);
    end if;
    update public.training_documents
      set data = p_data, schema_version = v_schema, revision = v_current.revision + 1,
        upload_id = p_upload_id, updated_at = clock_timestamp(), device = left(coalesce(p_device, ''), 160), session_count = v_count
      where user_id = v_uid returning * into v_current;
  else
    if p_base_revision <> 0 then
      return jsonb_build_object('status', 'conflict', 'revision', 0,
        'upload_id', null, 'updated_at', null, 'session_count', 0);
    end if;
    insert into public.training_documents (user_id, data, schema_version, revision, upload_id, updated_at, device, session_count)
      values (v_uid, p_data, v_schema, 1, p_upload_id, clock_timestamp(), left(coalesce(p_device, ''), 160), v_count)
      returning * into v_current;
  end if;
  return jsonb_build_object('status', 'ok', 'revision', v_current.revision,
    'upload_id', v_current.upload_id, 'updated_at', v_current.updated_at, 'session_count', v_current.session_count);
end;
$function$;

-- 先核對使用者所選的雲端修訂，再保存本機衝突副本；永遠不更動主表。
create or replace function public.save_training_conflict(p_base_revision bigint, p_data jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_current public.training_documents%rowtype;
  v_schema integer;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_base_revision is null or p_base_revision < 1 then
    raise exception 'Invalid revision' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object'
      or jsonb_typeof(p_data -> 'schemaVersion') is distinct from 'number'
      or (p_data ->> 'schemaVersion') !~ '^[1-9][0-9]*$'
      or jsonb_typeof(p_data -> 'sessions') is distinct from 'array' then
    raise exception 'Invalid training document' using errcode = '22023';
  end if;
  v_schema := (p_data ->> 'schemaVersion')::integer;
  select count(*)::integer into v_count from jsonb_array_elements(p_data -> 'sessions') as session(value)
    where session.value -> 'counted' = 'true'::jsonb;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 938411));
  select * into v_current from public.training_documents where user_id = v_uid for update;
  if not found then
    return jsonb_build_object('status', 'conflict', 'revision', 0,
      'upload_id', null, 'updated_at', null, 'session_count', 0);
  end if;
  if v_current.revision <> p_base_revision then
    return jsonb_build_object('status', 'conflict', 'revision', v_current.revision,
      'upload_id', v_current.upload_id, 'updated_at', v_current.updated_at, 'session_count', v_current.session_count);
  end if;
  insert into public.training_history (user_id, data, schema_version, revision, created_at, session_count, kind)
    values (v_uid, p_data, v_schema, p_base_revision, clock_timestamp(), v_count, 'conflict');
  delete from public.training_history
    where user_id = v_uid and kind = 'conflict'
      and id in (select id from public.training_history
        where user_id = v_uid and kind = 'conflict' order by id desc offset 5);
  return jsonb_build_object('status', 'ok', 'revision', v_current.revision,
    'upload_id', v_current.upload_id, 'updated_at', v_current.updated_at, 'session_count', v_current.session_count);
end;
$function$;

-- PostgreSQL 預設讓 PUBLIC 呼叫新函式，必須明確撤銷。
revoke all on function public.upload_training(bigint, jsonb, uuid, text) from public, anon, authenticated;
revoke all on function public.save_training_conflict(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.upload_training(bigint, jsonb, uuid, text) to authenticated;
grant execute on function public.save_training_conflict(bigint, jsonb) to authenticated;

-- P298B／P315：開放註冊，改由資料庫限制單份資料大小（10 MB，約 12 個月逐組紀錄加多年摘要的 2.5 倍）。
-- 主表與歷史表都限制，衝突副本與上傳都會被擋；已有資料超過時整段交易回滾，不會改動。
alter table public.training_documents
  drop constraint if exists training_documents_data_size,
  add constraint training_documents_data_size check (octet_length(data::text) <= 10485760);
alter table public.training_history
  drop constraint if exists training_history_data_size,
  add constraint training_history_data_size check (octet_length(data::text) <= 10485760);

-- P313：衝突副本仍各留最新 5 份。一般歷史由上面的 trigger 在下次上傳時依 P319 整理，
-- 這裡只清掉超過 5 份的舊資料，不會因重貼本檔就先刪掉仍在上限內的版本。可重貼。
delete from public.training_history
  where id in (select id from (select id, row_number() over (partition by user_id, kind order by id desc) as position
    from public.training_history) ranked where ranked.position > 5);

notify pgrst, 'reload schema';
commit;
