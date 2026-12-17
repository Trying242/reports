-- Group Reports schema. Additive migration: tables, functions, triggers, and row level security.
-- The app connects as the table owner. Row level security is forced so the owner is subject to it.
-- Writes are also checked by triggers. Preview and production data are separated by stage.

create table app_flags (
  stage text primary key check (stage in ('production', 'preview')),
  has_admin boolean not null default false
);

insert into app_flags (stage, has_admin) values ('production', false), ('preview', false);

create table profiles (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('production', 'preview')),
  identity_sub text not null,
  email text not null default '',
  first_name text not null,
  last_name text not null,
  role text not null default 'member' check (role in ('member', 'group_leader', 'admin')),
  group_id uuid,
  disabled boolean not null default false,
  locale text not null default 'en' check (locale in ('en', 'es')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (stage, identity_sub)
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('production', 'preview')),
  name text not null,
  description text not null default '',
  leader_id uuid references profiles (id),
  archived boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table profiles
  add constraint profiles_group_fk foreign key (group_id) references groups (id);

create table group_codes (
  group_id uuid primary key references groups (id),
  stage text not null check (stage in ('production', 'preview')),
  code text not null check (code ~ '^[A-Z2-9]{8}$'),
  created_at timestamptz not null default now(),
  unique (stage, code)
);

create table reports (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('production', 'preview')),
  member_id uuid not null references profiles (id),
  group_id uuid not null references groups (id),
  year int not null check (year between 2000 and 2100),
  month int not null check (month between 1 and 12),
  hours numeric(6, 2) not null check (hours >= 0 and hours <= 744 and hours = round(hours, 2)),
  notes text not null default '' check (char_length(notes) <= 500),
  status text not null check (status in ('submitted', 'approved', 'correction_requested')),
  correction_note text not null default '' check (char_length(correction_note) <= 500),
  entered_by uuid references profiles (id),
  reviewed_by uuid references profiles (id),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, year, month)
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('production', 'preview')),
  recipient_id uuid not null references profiles (id),
  kind text not null check (kind in (
    'reminder', 'reminder_manual', 'submitted_member', 'submitted_leader',
    'approved', 'correction', 'hours_corrected', 'joined'
  )),
  year int,
  month int,
  report_id uuid references reports (id),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (char_length(payload::text) <= 2000)
);

create unique index notifications_auto_reminder_idx
  on notifications (recipient_id, year, month)
  where kind = 'reminder';

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('production', 'preview')),
  actor_id uuid references profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table settings (
  stage text not null check (stage in ('production', 'preview')),
  key text not null check (key in ('org_name', 'deadline_day', 'reminder_day', 'timezone')),
  value text not null,
  primary key (stage, key)
);

insert into settings (stage, key, value) values
  ('production', 'org_name', 'Group Reports'),
  ('production', 'deadline_day', '5'),
  ('production', 'reminder_day', '1'),
  ('production', 'timezone', 'America/Denver'),
  ('preview', 'org_name', 'Group Reports'),
  ('preview', 'deadline_day', '5'),
  ('preview', 'reminder_day', '1'),
  ('preview', 'timezone', 'America/Denver');

create table join_attempts (
  id bigint generated always as identity primary key,
  stage text not null,
  identity_sub text not null,
  created_at timestamptz not null default now()
);

create index profiles_group_idx on profiles (group_id);
create index profiles_stage_role_idx on profiles (stage, role);
create index reports_group_period_idx on reports (stage, group_id, year, month);
create index reports_member_idx on reports (member_id);
create index notifications_recipient_idx on notifications (recipient_id, created_at desc);
create index audit_stage_created_idx on audit_log (stage, created_at desc);
create index join_attempts_lookup_idx on join_attempts (stage, identity_sub, created_at desc);

create function app_sub() returns text
language sql stable as $$
  select coalesce(current_setting('app.sub', true), '')
$$;

create function app_stage() returns text
language sql stable as $$
  select case when current_setting('app.stage', true) = 'preview' then 'preview' else 'production' end
$$;

create function app_role() returns text
language sql stable as $$
  select coalesce(nullif(current_setting('app.role', true), ''), 'none')
$$;

create function app_profile_id() returns text
language sql stable as $$
  select coalesce(current_setting('app.profile_id', true), '')
$$;

create function app_group_id() returns text
language sql stable as $$
  select coalesce(current_setting('app.group_id', true), '')
$$;

create function app_internal() returns text
language sql stable as $$
  select coalesce(current_setting('app.internal', true), '')
$$;

create function refresh_actor() returns void
language plpgsql security definer set search_path = public as $$
declare
  rec profiles%rowtype;
begin
  select * into rec from profiles
  where identity_sub = app_sub() and stage = app_stage();
  if not found then
    perform set_config('app.role', 'none', true);
    perform set_config('app.profile_id', '', true);
    perform set_config('app.group_id', '', true);
    return;
  end if;
  perform set_config('app.role', case when rec.disabled then 'disabled' else rec.role end, true);
  perform set_config('app.profile_id', rec.id::text, true);
  perform set_config('app.group_id', coalesce(rec.group_id::text, ''), true);
end;
$$;

create function write_audit(p_action text, p_entity text, p_id uuid, p_detail jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() < 1 then
    raise exception 'forbidden';
  end if;
  perform set_config('app.internal', 'audit', true);
  insert into audit_log (stage, actor_id, action, entity_type, entity_id, detail)
  values (
    app_stage(),
    nullif(app_profile_id(), '')::uuid,
    p_action,
    p_entity,
    p_id,
    coalesce(p_detail, '{}'::jsonb)
  );
  perform set_config('app.internal', '', true);
end;
$$;

create function profiles_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  flag boolean;
  actor text;
  actor_disabled boolean;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('group-reports-admin-' || app_stage()));
    select has_admin into flag from app_flags where stage = app_stage();
    new.stage := app_stage();
    new.identity_sub := app_sub();
    new.group_id := null;
    new.disabled := false;
    new.role := case when coalesce(flag, false) then 'member' else 'admin' end;
  else
    if old.stage <> app_stage() then
      raise exception 'forbidden';
    end if;
    new.stage := old.stage;
    new.identity_sub := old.identity_sub;
    new.created_at := old.created_at;
    select role, disabled into actor, actor_disabled
    from profiles where identity_sub = app_sub() and stage = app_stage();
    if actor is null or actor_disabled or actor is distinct from 'admin' then
      new.role := old.role;
      new.disabled := old.disabled;
      if new.group_id is distinct from old.group_id then
        if old.group_id is not null then
          raise exception 'already_in_group';
        end if;
        if not exists (
          select 1 from group_codes c
          join groups g on g.id = c.group_id
          where c.code = upper(coalesce(current_setting('app.join_code', true), ''))
            and c.group_id = new.group_id
            and c.stage = new.stage
            and g.archived = false
            and g.stage = new.stage
        ) then
          raise exception 'invalid_code';
        end if;
      end if;
      if new.email is distinct from old.email and old.identity_sub is distinct from app_sub() then
        new.email := old.email;
      end if;
    else
      if old.role = 'admin' and (new.role is distinct from 'admin' or new.disabled = true) then
        if (
          select count(*) from profiles
          where stage = old.stage and role = 'admin' and disabled = false and id <> old.id
        ) = 0 then
          raise exception 'last_admin';
        end if;
      end if;
    end if;
  end if;

  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  new.email := left(coalesce(btrim(new.email), ''), 320);
  if char_length(new.first_name) < 1 or char_length(new.first_name) > 80
     or char_length(new.last_name) < 1 or char_length(new.last_name) > 80 then
    raise exception 'invalid_name';
  end if;
  if new.locale not in ('en', 'es') then
    new.locale := 'en';
  end if;
  if new.role not in ('member', 'group_leader', 'admin') then
    raise exception 'forbidden';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create function profiles_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'admin' then
    perform set_config('app.internal', 'flags', true);
    update app_flags set has_admin = true where stage = new.stage;
    perform set_config('app.internal', '', true);
  end if;
  perform write_audit(
    case when new.role = 'admin' then 'admin.bootstrap' else 'profile.create' end,
    'profile',
    new.id,
    jsonb_build_object('role', new.role)
  );
  return null;
end;
$$;

create function profiles_after_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role
     or new.group_id is distinct from old.group_id
     or new.disabled is distinct from old.disabled then
    perform write_audit(
      'profile.update',
      'profile',
      new.id,
      jsonb_build_object(
        'role', jsonb_build_object('from', old.role, 'to', new.role),
        'group_id', jsonb_build_object('from', old.group_id, 'to', new.group_id),
        'disabled', jsonb_build_object('from', old.disabled, 'to', new.disabled)
      )
    );
  end if;
  return null;
end;
$$;

create function groups_before_write() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.stage := app_stage();
  else
    if old.stage <> app_stage() then
      raise exception 'forbidden';
    end if;
    new.stage := old.stage;
    new.created_at := old.created_at;
    new.is_sample := old.is_sample;
  end if;
  new.name := btrim(new.name);
  new.description := coalesce(btrim(new.description), '');
  if char_length(new.name) < 1 or char_length(new.name) > 80 or char_length(new.description) > 280 then
    raise exception 'invalid_name';
  end if;
  if new.leader_id is not null and not exists (
    select 1 from profiles p
    where p.id = new.leader_id and p.stage = new.stage and p.disabled = false
      and p.role in ('group_leader', 'admin', 'member')
  ) then
    raise exception 'forbidden';
  end if;
  if new.leader_id is not null and exists (
    select 1 from groups g
    where g.leader_id = new.leader_id
      and g.stage = new.stage
      and g.archived = false
      and (tg_op = 'INSERT' or g.id <> new.id)
  ) then
    raise exception 'leads_other_group';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create function groups_after_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform write_audit(
    case when tg_op = 'INSERT' then 'group.create' else 'group.update' end,
    'group',
    new.id,
    jsonb_build_object('name', new.name, 'archived', new.archived, 'leader_id', new.leader_id)
  );
  return null;
end;
$$;

create function reports_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor uuid;
  arole text;
  adisabled boolean;
  member_group uuid;
  member_disabled boolean;
  member_stage text;
  group_archived boolean;
  group_stage text;
  acting_leader boolean;
begin
  if tg_op = 'INSERT' then
    new.stage := app_stage();
    new.created_at := now();
  else
    if old.stage <> app_stage() then
      raise exception 'forbidden';
    end if;
    new.stage := old.stage;
    new.member_id := old.member_id;
    new.group_id := old.group_id;
    new.year := old.year;
    new.month := old.month;
    new.created_at := old.created_at;
  end if;

  if new.hours < 0 or new.hours > 744 or new.hours <> round(new.hours, 2) then
    raise exception 'invalid_hours';
  end if;
  new.notes := coalesce(btrim(new.notes), '');
  new.correction_note := coalesce(btrim(new.correction_note), '');
  if char_length(new.notes) > 500 or char_length(new.correction_note) > 500 then
    raise exception 'invalid_name';
  end if;

  select id, role, disabled into actor, arole, adisabled
  from profiles where identity_sub = app_sub() and stage = app_stage();
  if actor is null or adisabled then
    raise exception 'forbidden';
  end if;

  select group_id, disabled, stage into member_group, member_disabled, member_stage
  from profiles where id = new.member_id;
  select archived, stage into group_archived, group_stage
  from groups where id = new.group_id;
  if member_stage is distinct from new.stage or group_stage is distinct from new.stage then
    raise exception 'forbidden';
  end if;
  if member_disabled then
    raise exception 'forbidden';
  end if;

  acting_leader := exists (
    select 1 from groups g
    where g.id = new.group_id and g.leader_id = actor and g.stage = new.stage
  ) and arole = 'group_leader';

  if tg_op = 'INSERT' then
    if group_archived then
      raise exception 'group_unavailable';
    end if;
    if member_group is distinct from new.group_id then
      raise exception 'forbidden';
    end if;
    new.entered_by := actor;
    new.submitted_at := now();
    if arole = 'admin' or acting_leader then
      if new.status not in ('submitted', 'approved') then
        raise exception 'forbidden';
      end if;
      if new.status = 'approved' then
        new.reviewed_by := actor;
        new.reviewed_at := now();
      else
        new.reviewed_by := null;
        new.reviewed_at := null;
      end if;
      new.correction_note := '';
      new.updated_at := now();
      return new;
    end if;
    if new.member_id is distinct from actor then
      raise exception 'forbidden';
    end if;
    new.status := 'submitted';
    new.correction_note := '';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.updated_at := now();
    return new;
  end if;

  if group_archived and arole is distinct from 'admin' then
    raise exception 'group_unavailable';
  end if;

  if arole = 'admin' or acting_leader then
    if new.status not in ('submitted', 'approved', 'correction_requested') then
      raise exception 'forbidden';
    end if;
    if new.status = 'correction_requested' and char_length(new.correction_note) < 3 then
      raise exception 'correction_note_required';
    end if;
    if new.status in ('approved', 'correction_requested') and new.status is distinct from old.status then
      new.reviewed_by := actor;
      new.reviewed_at := now();
    end if;
    new.updated_at := now();
    return new;
  end if;

  if old.member_id = actor and old.status in ('submitted', 'correction_requested') and new.status = 'submitted' then
    new.correction_note := '';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.entered_by := actor;
    new.submitted_at := now();
    new.updated_at := now();
    return new;
  end if;

  raise exception 'forbidden';
end;
$$;

create function reports_after_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  action text;
begin
  if tg_op = 'INSERT' then
    action := case when new.entered_by is distinct from new.member_id then 'report.enter' else 'report.submit' end;
  elsif new.status is distinct from old.status and new.status = 'approved' then
    action := 'report.approve';
  elsif new.status is distinct from old.status and new.status = 'correction_requested' then
    action := 'report.correction';
  elsif new.hours is distinct from old.hours then
    action := 'report.correct';
  else
    action := 'report.update';
  end if;
  perform write_audit(
    action,
    'report',
    new.id,
    jsonb_build_object(
      'before', case when tg_op = 'UPDATE' then jsonb_build_object('hours', old.hours, 'status', old.status) else null end,
      'after', jsonb_build_object('hours', new.hours, 'status', new.status, 'year', new.year, 'month', new.month)
    )
  );
  return null;
end;
$$;

create function notifications_before_update() returns trigger
language plpgsql as $$
begin
  if old.stage <> app_stage() then
    raise exception 'forbidden';
  end if;
  new.id := old.id;
  new.stage := old.stage;
  new.recipient_id := old.recipient_id;
  new.kind := old.kind;
  new.year := old.year;
  new.month := old.month;
  new.report_id := old.report_id;
  new.payload := old.payload;
  new.created_at := old.created_at;
  if old.read_at is null and new.read_at is not null then
    new.read_at := now();
  else
    new.read_at := old.read_at;
  end if;
  return new;
end;
$$;

create function settings_before_update() returns trigger
language plpgsql as $$
declare
  deadline int;
  reminder int;
begin
  if old.stage <> app_stage() or new.stage is distinct from old.stage or new.key is distinct from old.key then
    raise exception 'forbidden';
  end if;
  new.value := btrim(new.value);
  if new.key = 'org_name' and (char_length(new.value) < 1 or char_length(new.value) > 80) then
    raise exception 'invalid_setting';
  end if;
  if new.key = 'deadline_day' then
    if new.value !~ '^(?:[1-9]|1[0-9]|2[0-8])$' then
      raise exception 'invalid_setting';
    end if;
    select value::int into reminder from settings where stage = new.stage and key = 'reminder_day';
    if reminder > new.value::int then
      raise exception 'reminder_after_deadline';
    end if;
  end if;
  if new.key = 'reminder_day' then
    if new.value !~ '^(?:[1-9]|1[0-9]|2[0-8])$' then
      raise exception 'invalid_setting';
    end if;
    select value::int into deadline from settings where stage = new.stage and key = 'deadline_day';
    if new.value::int > deadline then
      raise exception 'reminder_after_deadline';
    end if;
  end if;
  if new.key = 'timezone' then
    begin
      perform now() at time zone new.value;
    exception when others then
      raise exception 'invalid_timezone';
    end;
  end if;
  return new;
end;
$$;

create function settings_after_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform write_audit(
    'settings.update',
    'settings',
    null,
    jsonb_build_object('key', new.key, 'from', old.value, 'to', new.value)
  );
  return null;
end;
$$;

create function group_codes_before_write() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.stage := app_stage();
  else
    if old.stage <> app_stage() then
      raise exception 'forbidden';
    end if;
    new.stage := old.stage;
    new.group_id := old.group_id;
  end if;
  new.code := upper(btrim(new.code));
  if new.code !~ '^[A-Z2-9]{8}$' then
    raise exception 'invalid_code';
  end if;
  if not exists (select 1 from groups g where g.id = new.group_id and g.stage = new.stage) then
    raise exception 'forbidden';
  end if;
  return new;
end;
$$;

create function join_with_code(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  aid uuid;
  current_group uuid;
  gid uuid;
  normalized text;
begin
  normalized := upper(btrim(coalesce(p_code, '')));
  if normalized !~ '^[A-Z2-9]{8}$' then
    raise exception 'invalid_code';
  end if;
  select id, group_id into aid, current_group
  from profiles
  where identity_sub = app_sub() and stage = app_stage() and disabled = false
  for update;
  if aid is null then
    raise exception 'forbidden';
  end if;
  if current_group is not null then
    raise exception 'already_in_group';
  end if;
  perform set_config('app.internal', 'join', true);
  insert into join_attempts (stage, identity_sub) values (app_stage(), app_sub());
  delete from join_attempts
  where stage = app_stage() and created_at < now() - interval '1 day';
  if (
    select count(*) from join_attempts
    where stage = app_stage()
      and identity_sub = app_sub()
      and created_at > now() - interval '10 minutes'
  ) > 8 then
    perform set_config('app.internal', '', true);
    raise exception 'rate_limited';
  end if;
  perform set_config('app.internal', '', true);
  perform set_config('app.join_code', normalized, true);
  select c.group_id into gid
  from group_codes c
  join groups g on g.id = c.group_id
  where c.code = normalized and c.stage = app_stage() and g.archived = false and g.stage = app_stage();
  if gid is null then
    perform set_config('app.join_code', '', true);
    raise exception 'invalid_code';
  end if;
  update profiles set group_id = gid, updated_at = now() where id = aid;
  perform set_config('app.join_code', '', true);
  return gid;
end;
$$;

create function notify(
  p_recipient uuid,
  p_kind text,
  p_year int,
  p_month int,
  p_report uuid,
  p_payload jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  aid uuid;
  arole text;
  agroup uuid;
  rgroup uuid;
  rstage text;
begin
  if p_kind not in (
    'reminder', 'reminder_manual', 'submitted_member', 'submitted_leader',
    'approved', 'correction', 'hours_corrected', 'joined'
  ) then
    raise exception 'forbidden';
  end if;
  select id, role, group_id into aid, arole, agroup
  from profiles where identity_sub = app_sub() and stage = app_stage() and disabled = false;
  if aid is null then
    raise exception 'forbidden';
  end if;
  select group_id, stage into rgroup, rstage from profiles where id = p_recipient;
  if rstage is distinct from app_stage() then
    raise exception 'forbidden';
  end if;
  if p_kind in ('reminder', 'reminder_manual') then
    if exists (
      select 1 from reports r
      where r.member_id = p_recipient and r.year = p_year and r.month = p_month
    ) then
      raise exception 'already_submitted';
    end if;
    if exists (
      select 1 from notifications n
      where n.recipient_id = p_recipient
        and n.kind in ('reminder', 'reminder_manual')
        and n.year = p_year
        and n.month = p_month
        and n.created_at > now() - interval '20 hours'
    ) then
      raise exception 'reminded_recently';
    end if;
  end if;
  if not (
    arole = 'admin'
    or p_recipient = aid
    or (arole = 'group_leader' and agroup is not null and agroup = rgroup)
    or exists (
      select 1 from groups g
      where g.id = agroup and g.leader_id = p_recipient and g.stage = app_stage()
    )
  ) then
    raise exception 'forbidden';
  end if;
  perform set_config('app.internal', 'notify', true);
  insert into notifications (stage, recipient_id, kind, year, month, report_id, payload)
  values (app_stage(), p_recipient, p_kind, p_year, p_month, p_report, coalesce(p_payload, '{}'::jsonb));
  perform set_config('app.internal', '', true);
end;
$$;

create function send_due_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  tz text;
  deadline int;
  reminder int;
  local_ts timestamp;
  y int;
  m int;
  day int;
  rec record;
  sent int := 0;
begin
  if nullif(app_profile_id(), '') is null then
    return 0;
  end if;
  select value into tz from settings where stage = app_stage() and key = 'timezone';
  select value::int into deadline from settings where stage = app_stage() and key = 'deadline_day';
  select value::int into reminder from settings where stage = app_stage() and key = 'reminder_day';
  begin
    local_ts := now() at time zone coalesce(tz, 'UTC');
  exception when others then
    local_ts := now() at time zone 'UTC';
  end;
  day := extract(day from local_ts);
  if day < coalesce(reminder, 1) or day > coalesce(deadline, 5) then
    return 0;
  end if;
  if extract(month from local_ts) = 1 then
    y := extract(year from local_ts)::int - 1;
    m := 12;
  else
    y := extract(year from local_ts)::int;
    m := extract(month from local_ts)::int - 1;
  end if;

  for rec in
    select p.id, p.group_id
    from profiles p
    join groups g on g.id = p.group_id and g.stage = p.stage
    where p.stage = app_stage()
      and p.disabled = false
      and g.archived = false
      and not exists (
        select 1 from reports r
        where r.member_id = p.id and r.year = y and r.month = m
      )
      and not exists (
        select 1 from notifications n
        where n.recipient_id = p.id and n.kind = 'reminder' and n.year = y and n.month = m
      )
      and (
        app_role() = 'admin'
        or p.id::text = app_profile_id()
        or (app_role() = 'group_leader' and p.group_id::text = app_group_id())
      )
  loop
    perform set_config('app.internal', 'notify', true);
    insert into notifications (stage, recipient_id, kind, year, month, payload)
    values (app_stage(), rec.id, 'reminder', y, m, '{}'::jsonb)
    on conflict (recipient_id, year, month) where kind = 'reminder' do nothing;
    perform set_config('app.internal', '', true);
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

create function remind_group(p_group uuid, p_year int, p_month int) returns integer
language plpgsql security definer set search_path = public as $$
declare
  rec record;
  sent int := 0;
begin
  if p_month < 1 or p_month > 12 or p_year < 2000 or p_year > 2100 then
    raise exception 'forbidden';
  end if;
  if app_role() = 'group_leader' and p_group::text is distinct from app_group_id() then
    raise exception 'forbidden';
  end if;
  if app_role() not in ('admin', 'group_leader') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from groups g where g.id = p_group and g.stage = app_stage() and g.archived = false) then
    raise exception 'group_unavailable';
  end if;
  for rec in
    select p.id
    from profiles p
    where p.group_id = p_group
      and p.stage = app_stage()
      and p.disabled = false
      and not exists (
        select 1 from reports r where r.member_id = p.id and r.year = p_year and r.month = p_month
      )
      and not exists (
        select 1 from notifications n
        where n.recipient_id = p.id
          and n.kind in ('reminder', 'reminder_manual')
          and n.year = p_year and n.month = p_month
          and n.created_at > now() - interval '20 hours'
      )
  loop
    perform notify(rec.id, 'reminder_manual', p_year, p_month, null, '{}'::jsonb);
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

create trigger profiles_before_write_trg
  before insert or update on profiles
  for each row execute function profiles_before_write();

create trigger profiles_after_insert_trg
  after insert on profiles
  for each row execute function profiles_after_insert();

create trigger profiles_after_update_trg
  after update on profiles
  for each row execute function profiles_after_update();

create trigger groups_before_write_trg
  before insert or update on groups
  for each row execute function groups_before_write();

create trigger groups_after_write_trg
  after insert or update on groups
  for each row execute function groups_after_write();

create trigger reports_before_write_trg
  before insert or update on reports
  for each row execute function reports_before_write();

create trigger reports_after_write_trg
  after insert or update on reports
  for each row execute function reports_after_write();

create trigger notifications_before_update_trg
  before update on notifications
  for each row execute function notifications_before_update();

create trigger settings_before_update_trg
  before update on settings
  for each row execute function settings_before_update();

create trigger settings_after_update_trg
  after update on settings
  for each row execute function settings_after_update();

create trigger group_codes_before_write_trg
  before insert or update on group_codes
  for each row execute function group_codes_before_write();

alter table profiles enable row level security;
alter table profiles force row level security;
alter table groups enable row level security;
alter table groups force row level security;
alter table group_codes enable row level security;
alter table group_codes force row level security;
alter table reports enable row level security;
alter table reports force row level security;
alter table notifications enable row level security;
alter table notifications force row level security;
alter table audit_log enable row level security;
alter table audit_log force row level security;
alter table settings enable row level security;
alter table settings force row level security;
alter table app_flags enable row level security;
alter table app_flags force row level security;
alter table join_attempts enable row level security;
alter table join_attempts force row level security;

create policy profiles_select on profiles for select using (
  stage = app_stage() and (
    identity_sub = app_sub()
    or app_role() = 'admin'
    or (app_role() = 'group_leader' and group_id::text = app_group_id() and app_group_id() <> '')
    or exists (
      select 1 from groups g
      where g.stage = profiles.stage
        and g.id::text = app_group_id()
        and g.leader_id = profiles.id
    )
  )
);

create policy profiles_insert on profiles for insert with check (
  stage = app_stage()
  and identity_sub = app_sub()
  and role in ('member', 'admin')
  and group_id is null
  and disabled = false
);

create policy profiles_update on profiles for update using (
  stage = app_stage() and (identity_sub = app_sub() or app_role() = 'admin')
) with check (
  stage = app_stage() and (identity_sub = app_sub() or app_role() = 'admin')
);

create policy groups_select on groups for select using (
  stage = app_stage() and (
    app_role() = 'admin'
    or leader_id::text = app_profile_id()
    or (app_group_id() <> '' and id::text = app_group_id())
    or exists (
      select 1 from group_codes c
      where c.group_id = groups.id
        and c.stage = groups.stage
        and c.code = upper(coalesce(current_setting('app.join_code', true), ''))
        and coalesce(current_setting('app.join_code', true), '') <> ''
    )
  )
);

create policy groups_insert on groups for insert with check (
  stage = app_stage() and app_role() = 'admin'
);

create policy groups_update on groups for update using (
  stage = app_stage() and app_role() = 'admin'
) with check (
  stage = app_stage() and app_role() = 'admin'
);

create policy group_codes_select on group_codes for select using (
  stage = app_stage() and (
    app_role() = 'admin'
    or (app_role() = 'group_leader' and group_id::text = app_group_id() and app_group_id() <> '')
    or (
      code = upper(coalesce(current_setting('app.join_code', true), ''))
      and coalesce(current_setting('app.join_code', true), '') <> ''
    )
  )
);

create policy group_codes_write on group_codes for insert with check (
  stage = app_stage() and app_role() = 'admin'
);

create policy group_codes_update on group_codes for update using (
  stage = app_stage() and app_role() = 'admin'
) with check (
  stage = app_stage() and app_role() = 'admin'
);

create policy reports_select on reports for select using (
  stage = app_stage() and (
    app_role() = 'admin'
    or member_id::text = app_profile_id()
    or (app_role() = 'group_leader' and group_id::text = app_group_id() and app_group_id() <> '')
  )
);

create policy reports_insert on reports for insert with check (
  stage = app_stage() and (
    app_role() = 'admin'
    or member_id::text = app_profile_id()
    or (app_role() = 'group_leader' and group_id::text = app_group_id() and app_group_id() <> '')
  )
);

create policy reports_update on reports for update using (
  stage = app_stage() and (
    app_role() = 'admin'
    or member_id::text = app_profile_id()
    or (app_role() = 'group_leader' and group_id::text = app_group_id() and app_group_id() <> '')
  )
) with check (
  stage = app_stage() and (
    app_role() = 'admin'
    or member_id::text = app_profile_id()
    or (app_role() = 'group_leader' and group_id::text = app_group_id() and app_group_id() <> '')
  )
);

create policy notifications_select on notifications for select using (
  stage = app_stage() and (recipient_id::text = app_profile_id() or app_role() = 'admin')
);

create policy notifications_insert on notifications for insert with check (
  stage = app_stage() and app_internal() = 'notify'
);

create policy notifications_update on notifications for update using (
  stage = app_stage() and recipient_id::text = app_profile_id()
) with check (
  stage = app_stage() and recipient_id::text = app_profile_id()
);

create policy audit_select on audit_log for select using (
  stage = app_stage() and app_role() = 'admin'
);

create policy audit_insert on audit_log for insert with check (
  stage = app_stage() and app_internal() = 'audit'
);

create policy settings_select on settings for select using (
  stage = app_stage() and app_sub() <> ''
);

create policy settings_update on settings for update using (
  stage = app_stage() and app_role() = 'admin'
) with check (
  stage = app_stage() and app_role() = 'admin'
);

create policy flags_select on app_flags for select using (stage = app_stage());

create policy flags_update on app_flags for update using (
  stage = app_stage() and app_internal() = 'flags'
) with check (
  stage = app_stage() and app_internal() = 'flags'
);

create policy join_attempts_insert on join_attempts for insert with check (
  stage = app_stage() and identity_sub = app_sub() and app_internal() = 'join'
);

create policy join_attempts_select on join_attempts for select using (
  stage = app_stage() and identity_sub = app_sub() and app_internal() = 'join'
);

create policy join_attempts_delete on join_attempts for delete using (
  stage = app_stage() and app_internal() = 'join'
);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'app_rls') then
    grant usage on schema public to app_rls;
    grant select, insert, update on profiles to app_rls;
    grant select, insert, update on groups to app_rls;
    grant select, insert, update on group_codes to app_rls;
    grant select, insert, update on reports to app_rls;
    grant select, update on notifications to app_rls;
    grant select on audit_log to app_rls;
    grant select, update on settings to app_rls;
    grant select, update on app_flags to app_rls;
    grant select, insert, delete on join_attempts to app_rls;
    grant execute on function refresh_actor() to app_rls;
    grant execute on function join_with_code(text) to app_rls;
    grant execute on function notify(uuid, text, integer, integer, uuid, jsonb) to app_rls;
    grant execute on function send_due_reminders() to app_rls;
    grant execute on function remind_group(uuid, integer, integer) to app_rls;
  end if;
end $$;

revoke all on function write_audit(text, text, uuid, jsonb) from public;
