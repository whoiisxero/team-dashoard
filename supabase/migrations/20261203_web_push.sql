-- Device push extends the existing recipient inbox. No old notifications are sent.
begin;
do $$ begin
 if to_regprocedure('public.private_chat_access_for(uuid,uuid)') is null
 or to_regclass('public.personal_calendar_events') is null
 or to_regprocedure('public.personal_workspace_for(uuid)') is null then
  raise exception 'Install Quest private workspaces and personal calendars before device push.';
 end if;
end $$;
create table if not exists public.quest_push_subscriptions(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.team_members(user_id) on delete cascade,
 endpoint text unique not null check(length(endpoint) between 30 and 2048),
 p256dh text not null check(p256dh ~ '^[A-Za-z0-9_-]{87}$'),
 auth_key text not null check(auth_key ~ '^[A-Za-z0-9_-]{22}$'),
 binding uuid not null default gen_random_uuid(), last_test_at timestamptz,
 messages boolean not null default true, work boolean not null default true, reminders boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.quest_push_subscriptions enable row level security;
revoke all on public.quest_push_subscriptions from public,anon,authenticated;
-- Endpoints and encryption material are never exposed through table reads.
create table if not exists public.quest_push_deliveries(
 id uuid primary key default gen_random_uuid(),
 notification_id uuid not null references public.team_notifications(id) on delete cascade,
 subscription_id uuid not null references public.quest_push_subscriptions(id) on delete cascade,
 state text not null default 'pending' check(state in ('pending','processing','sent','failed','suppressed')),
 attempts integer not null default 0, available_at timestamptz not null default now(),
 lease uuid, lease_until timestamptz, created_at timestamptz not null default now(),
 finished_at timestamptz, error_code text,
 unique(notification_id,subscription_id)
);
alter table public.quest_push_deliveries enable row level security;
revoke all on public.quest_push_deliveries from public,anon,authenticated;
create index if not exists quest_push_pending_idx on public.quest_push_deliveries(available_at) where state in ('pending','processing');
create table if not exists public.quest_push_dispatch_config(
 singleton boolean primary key default true check(singleton),
 dispatch_url text not null, bearer_secret text not null, last_wake timestamptz
);
alter table public.quest_push_dispatch_config enable row level security;
revoke all on public.quest_push_dispatch_config from public,anon,authenticated,service_role;

create or replace function public.quest_push_access(n public.team_notifications)
returns boolean language sql stable security definer set search_path=''
as $$ select n.read_at is null and (n.notification_type<>'reminder' or exists(select 1 from public.notification_preferences p where p.user_id=n.recipient_id and p.enabled))
 and exists(select 1 from public.team_members m join public.member_access a using(user_id)
 where m.user_id=n.recipient_id and case n.access_scope
 when 'project' then n.project_id is not null and public.project_access_for(n.recipient_id,n.project_id)
 when 'shared' then public.shared_access_for(n.recipient_id)
 when 'private_chat' then public.private_chat_access_for(n.recipient_id,n.private_room_id)
 when 'personal' then public.personal_workspace_for(n.recipient_id) and exists(select 1 from public.personal_notes p where p.id=n.personal_note_id and p.owner_id=n.recipient_id)
 when 'personal_event' then public.personal_workspace_for(n.recipient_id) and exists(select 1 from public.personal_calendar_events e where e.id=n.personal_event_id and e.owner_id=n.recipient_id)
 when 'admin' then a.is_admin else false end); $$;
revoke all on function public.quest_push_access(public.team_notifications) from public,anon,authenticated;
create or replace function public.quest_push_matches(s public.quest_push_subscriptions,n public.team_notifications)
returns boolean language sql stable security definer set search_path=''
as $$ select s.owner_id=n.recipient_id and case when n.notification_type='reminder' then s.reminders
 when n.source_table in ('brand_messages','private_chat_messages','discussion_messages') then s.messages else s.work end; $$;
revoke all on function public.quest_push_matches(public.quest_push_subscriptions,public.team_notifications) from public,anon,authenticated;

create or replace function public.quest_push_device(device_endpoint text,device_key text default null,device_auth text default null,
 want_messages boolean default true,want_work boolean default true,want_reminders boolean default true,operation text default 'status')
returns jsonb language plpgsql security definer set search_path=''
as $$ declare s public.quest_push_subscriptions; begin
 if not public.is_team_member() or not exists(select 1 from public.member_access where user_id=auth.uid()) then raise exception 'Membership required.' using errcode='42501'; end if;
 if operation not in ('status','save','remove') or device_endpoint is null then raise exception 'Invalid device action.'; end if;
 select * into s from public.quest_push_subscriptions where endpoint=device_endpoint and owner_id=auth.uid();
 if operation='remove' then
  delete from public.quest_push_subscriptions where endpoint=device_endpoint and owner_id=auth.uid();return jsonb_build_object('enabled',false);
 elsif operation='save' then
  if device_endpoint !~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|web[.]push[.]apple[.]com|[a-z0-9-]+[.]notify[.]windows[.]com)/[^#[:space:]]+$'
   or device_endpoint ~ '@' or length(device_endpoint)>2048 or device_key !~ '^[A-Za-z0-9_-]{87}$' or device_auth !~ '^[A-Za-z0-9_-]{22}$'
   or device_key is null or device_auth is null or want_messages is null or want_work is null or want_reminders is null then raise exception 'Invalid device subscription.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  if s.id is null and (select count(*) from public.quest_push_subscriptions where owner_id=auth.uid())>=8 then raise exception 'Device limit reached. Remove an unused device first.';end if;
  if exists(select 1 from public.quest_push_subscriptions old where old.endpoint=device_endpoint and old.owner_id<>auth.uid()
   and (old.p256dh<>device_key or old.auth_key<>device_auth)) then raise exception 'This device subscription changed. Disable and enable push again.';end if;
  -- An endpoint is an unguessable device capability. Rebinding it retires its old owner's queued pushes.
  delete from public.quest_push_subscriptions where endpoint=device_endpoint and owner_id<>auth.uid();
  insert into public.quest_push_subscriptions(owner_id,endpoint,p256dh,auth_key,messages,work,reminders)
   values(auth.uid(),device_endpoint,device_key,device_auth,want_messages,want_work,want_reminders)
   on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,messages=excluded.messages,work=excluded.work,reminders=excluded.reminders,updated_at=now()
   returning * into s;
 end if;
 return jsonb_build_object('enabled',s.id is not null,'binding',s.binding,'messages',coalesce(s.messages,true),'work',coalesce(s.work,true),'reminders',coalesce(s.reminders,true));
end $$;
revoke all on function public.quest_push_device(text,text,text,boolean,boolean,boolean,text) from public,anon,authenticated;
grant execute on function public.quest_push_device(text,text,text,boolean,boolean,boolean,text) to authenticated;

create or replace function public.quest_push_ready()
returns boolean language plpgsql stable security definer set search_path=''
as $$ begin
 if not public.is_team_member() or not exists(select 1 from public.member_access where user_id=auth.uid()) then return false;end if;
 if to_regnamespace('net') is null or to_regnamespace('cron') is null then return false;end if;
 return exists(select 1 from public.quest_push_dispatch_config where singleton)
  and exists(select 1 from cron.job where jobname='quest-device-push' and active);
end $$;
revoke all on function public.quest_push_ready() from public,anon,authenticated;
grant execute on function public.quest_push_ready() to authenticated;

create or replace function public.quest_push_wake()
returns void language plpgsql security definer set search_path=''
as $$ declare c public.quest_push_dispatch_config; begin
 if to_regnamespace('net') is null then return; end if;
 select * into c from public.quest_push_dispatch_config where singleton for update;
 if not found or c.last_wake>now()-interval '30 seconds' then return;end if;
 update public.quest_push_dispatch_config set last_wake=now() where singleton;
 execute 'select net.http_post(url := $1, headers := $2, body := ''{"action":"dispatch"}''::jsonb, timeout_milliseconds := 5000)'
 using c.dispatch_url,jsonb_build_object('Authorization','Bearer '||c.bearer_secret,'Content-Type','application/json');
exception when others then
 -- Notification writes must still succeed if the scheduler/network extension is unavailable.
 raise warning 'Quest push wake is unavailable; check push setup.';
end $$;
revoke all on function public.quest_push_wake() from public,anon,authenticated,service_role;
create or replace function public.quest_queue_push()
returns trigger language plpgsql security definer set search_path=''
as $$ begin
 if not public.quest_push_access(new) then return null;end if;
 insert into public.quest_push_deliveries(notification_id,subscription_id)
 select new.id,s.id from public.quest_push_subscriptions s where public.quest_push_matches(s,new)
 on conflict do nothing;
 if found then perform public.quest_push_wake();end if;return null;
end $$;
revoke all on function public.quest_queue_push() from public,anon,authenticated,service_role;
drop trigger if exists quest_device_push on public.team_notifications;
create trigger quest_device_push after insert on public.team_notifications for each row execute function public.quest_queue_push();

create or replace function public.quest_push_claim(batch_size integer default 25)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare result jsonb; begin
 if auth.role() is distinct from 'service_role' then raise exception 'Server delivery only.' using errcode='42501';end if;
 delete from public.quest_push_deliveries where created_at<now()-interval '7 days';
 update public.quest_push_deliveries d set state='suppressed',finished_at=now() from public.team_notifications n,public.quest_push_subscriptions s
 where d.notification_id=n.id and d.subscription_id=s.id and d.state in ('pending','processing')
 and (d.created_at<now()-interval '24 hours' or not public.quest_push_access(n) or not public.quest_push_matches(s,n) or d.attempts>=3);
 with candidates as (select id from public.quest_push_deliveries
  where (state='pending' and available_at<=now()) or (state='processing' and lease_until<now())
  order by created_at for update skip locked limit least(greatest(coalesce(batch_size,25),1),50)),
 claimed as (update public.quest_push_deliveries d set state='processing',attempts=attempts+1,lease=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 from candidates c where d.id=c.id returning d.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'lease',d.lease)), '[]'::jsonb) into result from claimed d;
 return result;
end $$;
create or replace function public.quest_push_context(delivery uuid,claim_token uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare d public.quest_push_deliveries;n public.team_notifications;s public.quest_push_subscriptions;begin
 if auth.role() is distinct from 'service_role' then raise exception 'Server delivery only.' using errcode='42501';end if;
 select * into d from public.quest_push_deliveries where id=delivery and lease=claim_token and state='processing' and lease_until>now();
 if not found then return null;end if;
 select * into n from public.team_notifications where id=d.notification_id;
 select * into s from public.quest_push_subscriptions where id=d.subscription_id;
 if not public.quest_push_access(n) or not public.quest_push_matches(s,n) then
  update public.quest_push_deliveries set state='suppressed',finished_at=now() where id=delivery;return null;
 end if;
 return jsonb_build_object('endpoint',s.endpoint,'keys',jsonb_build_object('p256dh',s.p256dh,'auth',s.auth_key),'binding',s.binding,'notification_id',n.id);
end $$;
create or replace function public.quest_push_finish(delivery uuid,claim_token uuid,result text)
returns void language plpgsql security definer set search_path=''
as $$ declare d public.quest_push_deliveries; begin
 if auth.role() is distinct from 'service_role' then raise exception 'Server delivery only.' using errcode='42501';end if;
 select * into d from public.quest_push_deliveries where id=delivery and lease=claim_token and state='processing' for update;
 if not found then return;end if;
 if result='expired' then delete from public.quest_push_subscriptions where id=d.subscription_id;return;end if;
 if result not in ('sent','retry','rejected') then raise exception 'Invalid delivery result.';end if;
 update public.quest_push_deliveries set state=case when result='sent' then 'sent' when result='retry' and attempts<3 then 'pending' else 'failed' end,
 available_at=now()+interval '2 minutes',finished_at=case when result='retry' and attempts<3 then null else now() end,
 lease=null,lease_until=null,error_code=case when result='sent' then null else result end where id=delivery;
end $$;
revoke all on function public.quest_push_claim(integer),public.quest_push_context(uuid,uuid),public.quest_push_finish(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.quest_push_claim(integer),public.quest_push_context(uuid,uuid),public.quest_push_finish(uuid,uuid,text) to service_role;

create or replace function public.quest_push_test(device_endpoint text)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare s public.quest_push_subscriptions; begin
 if not public.is_team_member() or not exists(select 1 from public.member_access where user_id=auth.uid()) then raise exception 'Membership required.' using errcode='42501';end if;
 select * into s from public.quest_push_subscriptions where endpoint=device_endpoint and owner_id=auth.uid() for update;
 if not found then raise exception 'Enable this device first.';end if;
 if s.last_test_at>now()-interval '1 minute' then raise exception 'Wait a minute before another test.' using errcode='54000';end if;
 update public.quest_push_subscriptions set last_test_at=now() where id=s.id;
 return jsonb_build_object('endpoint',s.endpoint,'keys',jsonb_build_object('p256dh',s.p256dh,'auth',s.auth_key),'binding',s.binding);
end $$;
revoke all on function public.quest_push_test(text) from public,anon,authenticated;
grant execute on function public.quest_push_test(text) to authenticated;

create or replace function public.quest_push_tick()
returns void language plpgsql security definer set search_path=''
as $$ begin
 perform public.queue_due_quest_reminders();perform public.quest_push_wake();
end $$;
revoke all on function public.quest_push_tick() from public,anon,authenticated,service_role;
create or replace function public.quest_configure_push(dispatch_secret text)
returns text language plpgsql security definer set search_path=''
as $$ begin
 if dispatch_secret is null or dispatch_secret !~ '^[a-f0-9]{64}$' then raise exception 'Use the generated 64-character dispatch secret.';end if;
 if to_regnamespace('net') is null or to_regnamespace('cron') is null then raise exception 'Enable pg_net and pg_cron in Supabase Extensions first.';end if;
 insert into public.quest_push_dispatch_config(singleton,dispatch_url,bearer_secret) values(true,'https://team-dashoard-kvdd.vercel.app/api/push',dispatch_secret)
 on conflict(singleton) do update set bearer_secret=excluded.bearer_secret,last_wake=null;
 if not exists(select 1 from cron.job where jobname='quest-device-push') then
  perform cron.schedule('quest-device-push','* * * * *','select public.quest_push_tick();');end if;
 return 'Quest push dispatch active';
end $$;
revoke all on function public.quest_configure_push(text) from public,anon,authenticated,service_role;
insert into public.quest_schema_migrations(version) values('20261203_web_push') on conflict do nothing;
commit;
select 'Quest push storage ready' as result;
