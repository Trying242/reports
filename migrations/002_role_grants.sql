do $$
begin
  if exists (select 1 from pg_roles where rolname = 'app_rls') then
    begin
      grant app_rls to current_user;
    exception when others then
      null;
    end;
    grant usage on schema public to app_rls;
    grant select, insert, update, delete on
      profiles, groups, group_codes, reports, notifications, audit_log, settings, app_flags, join_attempts
      to app_rls;
    grant usage, select on all sequences in schema public to app_rls;
    grant execute on function refresh_actor() to app_rls;
    grant execute on function join_with_code(text) to app_rls;
    grant execute on function notify(uuid, text, integer, integer, uuid, jsonb) to app_rls;
    grant execute on function send_due_reminders() to app_rls;
    grant execute on function remind_group(uuid, integer, integer) to app_rls;
  end if;
end $$;
