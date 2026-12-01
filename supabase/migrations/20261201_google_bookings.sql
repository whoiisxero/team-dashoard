-- Run this entire migration as postgres after Quest personal calendars.
begin;
do $$ begin
 if to_regprocedure('public.quest_save_personal_event(uuid,text,text,text,date,time without time zone,text,timestamp without time zone,integer)') is null then
  raise exception 'Install Quest personal calendars before Google bookings.';
 end if;
end $$;
create or replace function public.quest_booking_access()
returns boolean language sql stable security definer set search_path=''
as $$ select public.has_personal_workspace() and exists(select 1 from public.member_access a where user_id=auth.uid()
 and nullif(to_jsonb(a)->>'studio_only_project_id','') is null and nullif(to_jsonb(a)->>'private_fragile_owner_id','') is null); $$;

create table if not exists public.personal_google_connections(
 owner_id uuid primary key references public.team_members(user_id) on delete cascade,
 sealed_token text not null check(char_length(sealed_token) between 20 and 20000),
 google_email text not null check(char_length(google_email) between 3 and 254),
 label_id text,label_name text,time_zone text not null default 'Africa/Johannesburg',
 sync_since timestamptz not null default now(),last_sync_at timestamptz,
 sync_token uuid,sync_until timestamptz,sync_window timestamptz not null default now(),sync_count integer not null default 0,
 connected_at timestamptz not null default now()
);
create table if not exists public.personal_google_oauth(
 owner_id uuid primary key references public.team_members(user_id) on delete cascade,
 state_hash text not null,expires_at timestamptz not null
);
create table if not exists public.personal_booking_requests(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.team_members(user_id) on delete cascade,
 gmail_id text not null,subject text not null default '',sender text not null default '',excerpt text not null default '',
 received_at timestamptz not null,proposal jsonb not null default '{}',
 state text not null default 'review' check(state in ('review','saving','imported','dismissed','ignored')),
 event_id uuid not null default gen_random_uuid(),reviewed jsonb,revision integer not null default 1,
 save_token uuid,save_until timestamptz,google_url text,created_at timestamptz not null default now(),
 unique(owner_id,gmail_id)
);
create index if not exists personal_booking_requests_owner on public.personal_booking_requests(owner_id,created_at desc);
alter table public.personal_google_connections enable row level security;
alter table public.personal_google_oauth enable row level security;
alter table public.personal_booking_requests enable row level security;
revoke all on public.personal_google_connections,public.personal_google_oauth,public.personal_booking_requests from public,anon,authenticated;
grant select(id,owner_id,gmail_id,subject,sender,excerpt,received_at,proposal,state,event_id,reviewed,revision,google_url,created_at) on public.personal_booking_requests to authenticated;
drop policy if exists booking_owner on public.personal_booking_requests;
create policy booking_owner on public.personal_booking_requests for select to authenticated using(owner_id=auth.uid() and public.quest_booking_access());

create or replace function public.quest_google_oauth_start(state_hash text)
returns boolean language plpgsql security definer set search_path=''
as $$ begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 if state_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid connection state.'; end if;
 insert into public.personal_google_oauth values(auth.uid(),state_hash,now()+interval '10 minutes')
 on conflict(owner_id) do update set state_hash=excluded.state_hash,expires_at=excluded.expires_at;
 return true;
end $$;
create or replace function public.quest_google_oauth_take(state_hash text)
returns boolean language plpgsql security definer set search_path=''
as $$ begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 delete from public.personal_google_oauth o where owner_id=auth.uid() and o.state_hash=quest_google_oauth_take.state_hash and expires_at>now();
 return found;
end $$;
create or replace function public.quest_google_connection_read()
returns jsonb language plpgsql stable security definer set search_path=''
as $$ begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 -- Token ciphertext is bound to this owner by server-side authenticated encryption.
 return (select to_jsonb(c) from public.personal_google_connections c where owner_id=auth.uid());
end $$;
create or replace function public.quest_google_connection_store(sealed text,email text)
returns boolean language plpgsql security definer set search_path=''
as $$ begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 if sealed is null or char_length(sealed) not between 20 and 20000 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid Google connection.'; end if;
 insert into public.personal_google_connections(owner_id,sealed_token,google_email) values(auth.uid(),sealed,email)
 on conflict(owner_id) do update set sealed_token=excluded.sealed_token,google_email=excluded.google_email,
 label_id=case when personal_google_connections.google_email=excluded.google_email then personal_google_connections.label_id end,
 label_name=case when personal_google_connections.google_email=excluded.google_email then personal_google_connections.label_name end;
 return true;
end $$;
create or replace function public.quest_google_booking_settings(label text,label_title text,zone text,since_day date)
returns boolean language plpgsql security definer set search_path=''
as $$ declare since timestamptz;begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 since:=since_day::timestamp at time zone zone;
 if label is null or label !~ '^[A-Za-z0-9_-]{1,128}$' or char_length(label_title) not between 1 and 200 or not public.quest_valid_timezone(zone)
  or since is null or since<now()-interval '31 days' or since>now()+interval '1 day' then raise exception 'Choose a booking label, time zone and recent import date.'; end if;
 update public.personal_google_connections set label_id=label,label_name=label_title,time_zone=zone,sync_since=since where owner_id=auth.uid();
 if not found then raise exception 'Connect Google first.'; end if;return true;
end $$;
create or replace function public.quest_google_disconnect()
returns boolean language plpgsql security definer set search_path=''
as $$ begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 delete from public.personal_google_connections where owner_id=auth.uid();delete from public.personal_google_oauth where owner_id=auth.uid();return true;
end $$;
create or replace function public.quest_booking_sync_start()
returns uuid language plpgsql security definer set search_path=''
as $$ declare c public.personal_google_connections; token uuid:=gen_random_uuid(); begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 select * into c from public.personal_google_connections where owner_id=auth.uid() for update;
 if not found or c.label_id is null then raise exception 'Choose a Gmail booking label first.'; end if;
 if c.sync_until>now() then raise exception 'A booking check is already running.'; end if;
 if c.sync_window>now()-interval '1 hour' and c.sync_count>=6 then raise exception 'Six booking checks per hour are allowed.'; end if;
 update public.personal_google_connections set sync_token=token,sync_until=now()+interval '120 seconds',
 sync_count=case when sync_window<=now()-interval '1 hour' then 1 else sync_count+1 end,
 sync_window=case when sync_window<=now()-interval '1 hour' then now() else sync_window end where owner_id=auth.uid();return token;
end $$;
create or replace function public.quest_booking_sync_finish(token uuid,bookings jsonb)
returns integer language plpgsql security definer set search_path=''
as $$ declare c public.personal_google_connections;b jsonb;added integer:=0;n integer;begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 select * into c from public.personal_google_connections where owner_id=auth.uid() for update;
 if not found or token is null or c.sync_token is distinct from token or c.sync_until is null or c.sync_until<now() then raise exception 'Booking check expired.'; end if;
 if jsonb_typeof(bookings) is distinct from 'array' or jsonb_array_length(bookings)>6 then raise exception 'Invalid booking batch.'; end if;
 for b in select value from jsonb_array_elements(bookings) loop
  if coalesce(b->>'gmail_id','') !~ '^[a-f0-9]{1,128}$' or coalesce(b->>'state','') not in ('review','ignored')
   or jsonb_typeof(b->'proposal') is distinct from 'object' then raise exception 'Invalid booking suggestion.'; end if;
  insert into public.personal_booking_requests(owner_id,gmail_id,subject,sender,excerpt,received_at,proposal,state)
   values(auth.uid(),b->>'gmail_id',left(coalesce(b->>'subject',''),200),left(coalesce(b->>'sender',''),200),left(coalesce(b->>'excerpt',''),600),
    (b->>'received_at')::timestamptz,b->'proposal',b->>'state') on conflict(owner_id,gmail_id) do nothing;
  get diagnostics n=row_count;added:=added+n;
 end loop;
 update public.personal_google_connections set last_sync_at=now(),sync_token=null,sync_until=null where owner_id=auth.uid();return added;
end $$;
create or replace function public.quest_booking_sync_fail(token uuid)
returns boolean language plpgsql security definer set search_path=''
as $$ begin
 update public.personal_google_connections set sync_token=null,sync_until=null where owner_id=auth.uid() and sync_token=token;return found;
end $$;

create or replace function public.quest_booking_apply_start(booking uuid,details jsonb,expected_revision integer)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare b public.personal_booking_requests;p jsonb;instant timestamptz;local_start timestamp;duration integer;token uuid:=gen_random_uuid();begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 select * into b from public.personal_booking_requests where id=booking and owner_id=auth.uid() for update;
 if not found then raise exception 'Booking unavailable.' using errcode='42501'; end if;
 if b.state='imported' then return jsonb_build_object('done',true,'booking',to_jsonb(b)-'save_token'); end if;
 if b.state not in ('review','saving') or b.save_until>now() then raise exception 'This booking changed or a save is running.'; end if;
 if b.revision is distinct from expected_revision or jsonb_typeof(details) is distinct from 'object' then raise exception 'Refresh this booking before saving.'; end if;
 if jsonb_typeof(details->'title') is distinct from 'string' or char_length(btrim(details->>'title')) not between 1 and 160
  or coalesce(details->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(details->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  or details->>'time_zone' is null or not coalesce(public.quest_valid_timezone(details->>'time_zone'),false) or char_length(coalesce(details->>'notes',''))>3000 or char_length(coalesce(details->>'location',''))>300 then raise exception 'Check the appointment title, date, time and time zone.'; end if;
 duration:=(details->>'duration_minutes')::integer;if duration is null or duration not between 1 and 720 then raise exception 'Choose the session duration in minutes.'; end if;
 local_start:=(details->>'date')::date+(details->>'time')::time;instant:=local_start at time zone (details->>'time_zone');
 if instant at time zone (details->>'time_zone')<>local_start then raise exception 'This local time does not exist in the selected time zone.'; end if;
 p:=jsonb_build_object('title',btrim(details->>'title'),'date',details->>'date','time',details->>'time','time_zone',details->>'time_zone',
 'duration_minutes',duration,'location',coalesce(details->>'location',''),'notes',coalesce(details->>'notes',''));
 if b.reviewed is not null and b.reviewed<>p then raise exception 'A save was already started. Retry the same saved details.'; end if;
 update public.personal_booking_requests set state='saving',reviewed=p,save_token=token,save_until=now()+interval '120 seconds' where id=b.id;
 return jsonb_build_object('token',token,'event_id',b.event_id,'details',p,'start_at',instant,'end_at',instant+make_interval(mins=>duration));
end $$;
create or replace function public.quest_booking_apply_finish(booking uuid,token uuid,google_link text)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare b public.personal_booking_requests;e jsonb;p jsonb;begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 select * into b from public.personal_booking_requests where id=booking and owner_id=auth.uid() for update;
 if not found then raise exception 'Booking unavailable.' using errcode='42501'; end if;
 if b.state='imported' then return to_jsonb(b)-'save_token'; end if;
 if b.state<>'saving' or b.save_token is distinct from token or b.save_until<now() then raise exception 'Booking save expired.'; end if;
 p:=b.reviewed;
 e:=public.quest_save_personal_event(b.event_id,p->>'title',concat_ws(E'\n',nullif(p->>'notes',''),'Duration: '||(p->>'duration_minutes')||' minutes'),p->>'location',(p->>'date')::date,(p->>'time')::time,p->>'time_zone',null,null);
 update public.personal_booking_requests set state='imported',google_url=case when google_link ~ '^https://(calendar\.google\.com/|www\.google\.com/calendar/)' then left(google_link,2000) else null end,
  save_token=null,save_until=null,revision=revision+1 where id=b.id returning * into b;
 return to_jsonb(b)-'save_token';
end $$;
create or replace function public.quest_booking_apply_fail(booking uuid,token uuid)
returns boolean language plpgsql security definer set search_path=''
as $$ begin
 update public.personal_booking_requests set state='review',save_token=null,save_until=null where id=booking and owner_id=auth.uid() and save_token=token and state='saving';return found;
end $$;
create or replace function public.quest_booking_dismiss(booking uuid,expected_revision integer)
returns boolean language plpgsql security definer set search_path=''
as $$ begin
 if not public.quest_booking_access() then raise exception 'Private calendar access required.' using errcode='42501'; end if;
 update public.personal_booking_requests set state='dismissed',revision=revision+1 where id=booking and owner_id=auth.uid() and state='review' and reviewed is null and revision=expected_revision;
 if not found then raise exception 'This booking changed or a save was already started.'; end if;return true;
end $$;
do $$ declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'quest_google_%' or p.proname like 'quest_booking_%') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
  execute format('grant execute on function %s to authenticated',f.signature);
 end loop;
end $$;
insert into public.quest_schema_migrations(version) values('20261201_google_bookings') on conflict do nothing;
notify pgrst,'reload schema';
commit;
select 'Quest Google bookings storage ready' as result;
-- END QUEST GOOGLE BOOKINGS SETUP
