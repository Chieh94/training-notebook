-- 註冊人數上限 70 人。貼到 SQL Editor 執行後，還要到 Authentication → Hooks 啟用
-- Before User Created hook（Postgres、public、limit_signups）才會生效。可重複執行；改人數就改 70 後重貼。
-- 計入已驗證帳號，以及 24 小時內還沒驗證的帳號。SIGNUP_FULL 由 src/supabase.mjs 轉成提示文字。
create or replace function public.limit_signups(event jsonb)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if (select count(*) from auth.users
      where email_confirmed_at is not null
        or created_at > now() - interval '1 day') >= 70 then
    return '{"error":{"http_code":403,"message":"SIGNUP_FULL"}}'::jsonb;
  end if;
  return '{}'::jsonb;
end; $$;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.limit_signups(jsonb) to supabase_auth_admin;
revoke execute on function public.limit_signups(jsonb) from public, anon, authenticated;
