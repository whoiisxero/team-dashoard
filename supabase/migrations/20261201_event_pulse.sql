-- Quest Event Pulse. Run the COMPLETE file as postgres after the existing Quest setup.
begin;
do $$ begin
  if to_regprocedure('public.can_edit_project(uuid)') is null or to_regclass('public.project_notes') is null
    or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='calendar_events' and column_name='time_zone') then
    raise exception 'Install Quest project workspaces, project editing permissions and daily workflow before Event Pulse.';
  end if;
end $$;

create or replace function public.quest_pulse_can_read(target_project uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select target_project is not null and exists(select 1 from public.projects where id=target_project)
  and exists(select 1 from public.team_members m join public.member_access a using(user_id)
    where m.user_id=auth.uid() and not coalesce((to_jsonb(a)->>'personal_only')::boolean,false)
    and nullif(to_jsonb(a)->>'studio_only_project_id','') is null and nullif(to_jsonb(a)->>'private_fragile_owner_id','') is null)
  and public.can_access_project(target_project); $$;
create or replace function public.quest_pulse_can_write(target_project uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select public.quest_pulse_can_read(target_project) and public.can_edit_project(target_project); $$;

create table if not exists public.quest_pulse_events(
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  source_table text not null,source_id uuid not null,event_type text not null check(char_length(event_type) between 1 and 100),
  actor_id uuid references auth.users(id) on delete set null,created_at timestamptz not null default clock_timestamp(),
  state text not null default 'queued' check(state in ('queued','processed','dead')),
  attempts integer not null default 0 check(attempts between 0 and 5),
  available_at timestamptz not null default now(),processed_at timestamptz,error_code text
);
create index if not exists quest_pulse_events_project_time on public.quest_pulse_events(project_id,created_at desc);
create index if not exists quest_pulse_events_queue on public.quest_pulse_events(available_at) where state='queued';
create table if not exists public.quest_pulse_reviews(
  id uuid primary key,project_id uuid not null references public.projects(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  role text not null check(role in ('work','schedule','notes')),
  state text not null default 'running' check(state in ('running','done','failed')),
  attempts integer not null default 1 check(attempts between 1 and 3),
  claim_token uuid,lease_until timestamptz,summary text not null default '' check(char_length(summary)<=6000),
  input_tokens integer check(input_tokens>=0),output_tokens integer check(output_tokens>=0),duration_ms integer check(duration_ms between 0 and 60000),
  error_code text,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index if not exists quest_pulse_reviews_scope on public.quest_pulse_reviews(project_id,created_at desc);
create index if not exists quest_pulse_reviews_actor on public.quest_pulse_reviews(created_by,created_at desc);
create table if not exists public.quest_pulse_proposals(
  id uuid primary key default gen_random_uuid(),review_id uuid not null references public.quest_pulse_reviews(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null check(kind in ('task','note','event')),payload jsonb not null,evidence_ids jsonb not null default '[]',
  state text not null default 'pending' check(state in ('pending','applied','rejected')),
  reviewed_payload jsonb,revision integer not null default 1,result_id uuid,
  decided_by uuid references auth.users(id) on delete set null,decided_at timestamptz,created_at timestamptz not null default now()
);
create index if not exists quest_pulse_proposals_scope on public.quest_pulse_proposals(project_id,created_at desc);

alter table public.quest_pulse_events enable row level security;
alter table public.quest_pulse_reviews enable row level security;
alter table public.quest_pulse_proposals enable row level security;
revoke all on public.quest_pulse_events,public.quest_pulse_reviews,public.quest_pulse_proposals from public,anon,authenticated;
grant select on public.quest_pulse_events,public.quest_pulse_proposals to authenticated;
grant select(id,project_id,created_by,role,state,attempts,lease_until,summary,input_tokens,output_tokens,duration_ms,error_code,created_at,updated_at)
  on public.quest_pulse_reviews to authenticated;
drop policy if exists pulse_read on public.quest_pulse_events;
create policy pulse_read on public.quest_pulse_events for select to authenticated using(public.quest_pulse_can_read(project_id));
drop policy if exists pulse_read on public.quest_pulse_reviews;
create policy pulse_read on public.quest_pulse_reviews for select to authenticated using(public.quest_pulse_can_read(project_id));
drop policy if exists pulse_read on public.quest_pulse_proposals;
create policy pulse_read on public.quest_pulse_proposals for select to authenticated using(public.quest_pulse_can_read(project_id));

-- Metadata only: private chats, personal workspaces, bodies and member names never enter this outbox.
create or replace function public.quest_pulse_capture()
returns trigger language plpgsql security definer set search_path=''
as $$ declare item jsonb; scope uuid; domain text; event_name text; begin
  item:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  scope:=case when tg_table_name='projects' then (item->>'id')::uuid else coalesce(nullif(item->>'project_id',''),nullif(item->>'access_project_id',''))::uuid end;
  if scope is null or not exists(select 1 from public.projects where id=scope) then return null; end if;
  domain:=case tg_table_name when 'calendar_events' then 'calendar' when 'project_notes' then 'note'
    when 'quest_pulse_reviews' then 'review' when 'quest_pulse_proposals' then 'draft'
    when 'projects' then 'project' when 'expenses' then 'expense' else 'task' end;
  event_name:=domain||'.'||case when domain in ('review','draft') then item->>'state' else lower(tg_op) end;
  insert into public.quest_pulse_events(project_id,source_table,source_id,event_type,actor_id)
    values(scope,tg_table_name,(item->>'id')::uuid,event_name,auth.uid());
  return null;
end $$;
do $$ declare tab text; begin
  foreach tab in array array['projects','tasks','calendar_events','project_notes','expenses','quest_pulse_reviews','quest_pulse_proposals'] loop
    execute format('drop trigger if exists quest_pulse_capture on public.%I',tab);
    execute format('create trigger quest_pulse_capture after insert or update or delete on public.%I for each row execute function public.quest_pulse_capture()',tab);
  end loop;
end $$;

create or replace function public.quest_pulse_snapshot(target_project uuid default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$ declare result jsonb; begin
  if target_project is not null and not public.quest_pulse_can_read(target_project) then raise exception 'Project access is unavailable.' using errcode='42501'; end if;
  select jsonb_build_object('schema_version','20261201_event_pulse','server_time',now(),
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from
      (select * from public.quest_pulse_events where public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project) order by created_at desc limit 80) e),'[]'::jsonb),
    'reviews',coalesce((select jsonb_agg(to_jsonb(r)-'claim_token' order by r.created_at desc) from
      (select * from public.quest_pulse_reviews where public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project) order by created_at desc limit 30) r),'[]'::jsonb),
    'proposals',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from
      (select * from public.quest_pulse_proposals where public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project) order by created_at desc limit 40) p),'[]'::jsonb),
    'metrics',jsonb_build_object(
      'events_24h',(select count(*) from public.quest_pulse_events where created_at>=now()-interval '24 hours' and public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project)),
      'backlog',(select count(*) from public.quest_pulse_events where state='queued' and public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project)),
      'dead',(select count(*) from public.quest_pulse_events where state='dead' and public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project)),
      'pending_drafts',(select count(*) from public.quest_pulse_proposals where state='pending' and public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project)),
      'review_p95_ms',(select percentile_cont(.95) within group(order by duration_ms) from public.quest_pulse_reviews where state='done' and duration_ms is not null and created_at>=now()-interval '24 hours' and public.quest_pulse_can_read(project_id) and (target_project is null or project_id=target_project))
    )) into result;
  return result;
end $$;

-- A bounded, transactional activity handler; no external message or paid AI call.
create or replace function public.quest_pulse_process(target_project uuid, batch_limit integer default 20)
returns integer language plpgsql security definer set search_path=''
as $$ declare item public.quest_pulse_events; handled integer:=0; begin
  if not public.quest_pulse_can_write(target_project) then raise exception 'Project editing access is required.' using errcode='42501'; end if;
  if batch_limit is null or batch_limit not between 1 and 50 then raise exception 'Invalid batch size.'; end if;
  for item in select * from public.quest_pulse_events where project_id=target_project and state='queued' and available_at<=now() order by created_at limit batch_limit for update skip locked loop
    update public.quest_pulse_events set attempts=attempts+1 where id=item.id;
    begin
      if item.source_table not in ('projects','tasks','calendar_events','project_notes','expenses','quest_pulse_reviews','quest_pulse_proposals') then raise exception 'Unsupported activity source.'; end if;
      update public.quest_pulse_events set state='processed',processed_at=clock_timestamp(),error_code=null where id=item.id;
      handled:=handled+1;
    exception when others then
      update public.quest_pulse_events set state=case when attempts>=5 then 'dead' else 'queued' end,
        available_at=now()+make_interval(secs=>power(2,least(attempts,5))::integer),error_code='activity_processing_failed' where id=item.id;
    end;
  end loop;
  return handled;
end $$;

create or replace function public.quest_pulse_claim_review(review_id uuid,target_project uuid,review_role text,allow_retry boolean default false)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare item public.quest_pulse_reviews; token uuid:=gen_random_uuid(); begin
  if not public.quest_pulse_can_write(target_project) then raise exception 'Project editing access is required.' using errcode='42501'; end if;
  if review_role is null or review_role not in ('work','schedule','notes') or review_id is null then raise exception 'Invalid review.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  select * into item from public.quest_pulse_reviews where id=review_id for update;
  if found then
    if item.created_by is distinct from auth.uid() or item.project_id<>target_project or item.role<>review_role then raise exception 'Review unavailable.' using errcode='42501'; end if;
    if item.state='running' and item.lease_until<clock_timestamp() then
      update public.quest_pulse_reviews set state='failed',error_code='review_interrupted',claim_token=null,lease_until=null,updated_at=now() where id=review_id returning * into item;
    end if;
    if item.state<>'failed' or allow_retry is not true then return jsonb_build_object('claimed',false,'review',to_jsonb(item)-'claim_token'); end if;
    if item.attempts>=3 then raise exception 'This review has reached its three-attempt limit.' using errcode='P0001'; end if;
    update public.quest_pulse_reviews set state='running',attempts=attempts+1,claim_token=token,lease_until=now()+interval '120 seconds',error_code=null,updated_at=now()
      where id=review_id returning * into item;
  else
    if (select count(*) from public.quest_pulse_reviews where created_by=auth.uid() and created_at>now()-interval '1 hour')>=6 then raise exception 'Six new reviews per hour are allowed. Retry an existing failed review or wait.' using errcode='P0001'; end if;
    insert into public.quest_pulse_reviews(id,project_id,created_by,role,claim_token,lease_until)
      values(review_id,target_project,auth.uid(),review_role,token,now()+interval '120 seconds') returning * into item;
  end if;
  return jsonb_build_object('claimed',true,'claim_token',token,'review',to_jsonb(item)-'claim_token');
end $$;

create or replace function public.quest_pulse_valid_payload(action_kind text,data jsonb)
returns jsonb language plpgsql stable security definer set search_path=''
as $$ declare zone text; key text; value text; begin
  if action_kind is null or action_kind not in ('task','note','event') or coalesce(jsonb_typeof(data),'null')<>'object' then raise exception 'Invalid draft.'; end if;
  for key in select jsonb_object_keys(data) loop
    if key not in ('title','body','due_date','event_date','event_time','time_zone','location') then raise exception 'Unexpected draft field.'; end if;
  end loop;
  if coalesce(jsonb_typeof(data->'title'),'null')<>'string' or char_length(btrim(data->>'title')) not between 1 and 160
    or coalesce(jsonb_typeof(data->'body'),'null') not in ('string','null') or char_length(coalesce(data->>'body',''))>6000
    or char_length(coalesce(data->>'location',''))>300 then raise exception 'Enter a valid draft title and text.'; end if;
  if action_kind='note' and char_length(btrim(coalesce(data->>'body','')))=0 then raise exception 'A note needs text.'; end if;
  foreach key in array array['due_date','event_date'] loop
    value:=data->>key;
    if value is not null then
      if value !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid draft date.'; end if;
      perform value::date;
    end if;
  end loop;
  foreach key in array array['event_time','time_zone','location'] loop
    if coalesce(jsonb_typeof(data->key),'null') not in ('string','null') then raise exception 'Invalid draft field type.'; end if;
  end loop;
  if data->>'event_time' is not null and data->>'event_time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Invalid event time.'; end if;
  zone:=coalesce(nullif(data->>'time_zone',''),'Africa/Johannesburg');
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then raise exception 'Choose a valid event time zone.'; end if;
  return jsonb_build_object('title',btrim(data->>'title'),'body',coalesce(data->>'body',''),'due_date',data->>'due_date',
    'event_date',data->>'event_date','event_time',data->>'event_time','time_zone',zone,'location',coalesce(data->>'location',''));
end $$;

create or replace function public.quest_pulse_finish_review(review_id uuid,token uuid,review_summary text,drafts jsonb,tokens_in integer default null,tokens_out integer default null,elapsed_ms integer default null)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare item public.quest_pulse_reviews; draft jsonb; data jsonb; begin
  select * into item from public.quest_pulse_reviews where id=review_id for update;
  if not found or item.created_by is distinct from auth.uid() or not public.quest_pulse_can_write(item.project_id) then raise exception 'Review access is unavailable.' using errcode='42501'; end if;
  if item.state='done' then return to_jsonb(item)-'claim_token'; end if;
  if item.state<>'running' or item.claim_token is distinct from token or item.lease_until<clock_timestamp() then raise exception 'Review claim expired.'; end if;
  if char_length(btrim(coalesce(review_summary,''))) not between 1 and 6000 or coalesce(jsonb_typeof(drafts),'null')<>'array' or jsonb_array_length(drafts)>6 then raise exception 'Invalid review output.'; end if;
  for draft in select value from jsonb_array_elements(drafts) loop
    data:=public.quest_pulse_valid_payload(draft->>'kind',draft->'payload');
    if coalesce(jsonb_typeof(draft->'evidence_ids'),'null')<>'array' or jsonb_array_length(draft->'evidence_ids')>20
      or exists(select 1 from jsonb_array_elements(draft->'evidence_ids') e where jsonb_typeof(e)<>'string') then raise exception 'Invalid draft evidence.'; end if;
    insert into public.quest_pulse_proposals(review_id,project_id,kind,payload,evidence_ids)
      values(review_id,item.project_id,draft->>'kind',data,draft->'evidence_ids');
  end loop;
  update public.quest_pulse_reviews set state='done',summary=btrim(review_summary),claim_token=null,lease_until=null,
    input_tokens=tokens_in,output_tokens=tokens_out,duration_ms=elapsed_ms,error_code=null,updated_at=now() where id=review_id returning * into item;
  return to_jsonb(item)-'claim_token';
end $$;

create or replace function public.quest_pulse_fail_review(review_id uuid,token uuid,failure_code text)
returns boolean language plpgsql security definer set search_path=''
as $$ begin
  update public.quest_pulse_reviews set state='failed',claim_token=null,lease_until=null,
    error_code=case when failure_code in ('ai_unavailable','ai_timeout','invalid_ai_output','scope_changed') then failure_code else 'ai_unavailable' end,updated_at=now()
    where id=review_id and created_by=auth.uid() and claim_token=token and state='running';
  return found;
end $$;

create or replace function public.quest_pulse_decide(draft_id uuid,decision text,reviewed jsonb default null,expected_revision integer default 1)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare item public.quest_pulse_proposals; data jsonb; event_day date; begin
  select * into item from public.quest_pulse_proposals where id=draft_id for update;
  if not found or not public.quest_pulse_can_write(item.project_id) then raise exception 'Project editing access is required.' using errcode='42501'; end if;
  if decision is null or decision not in ('apply','reject') then raise exception 'Choose apply or reject.'; end if;
  data:=case when decision='apply' then public.quest_pulse_valid_payload(item.kind,coalesce(reviewed,item.payload)) else null end;
  if item.state<>'pending' then
    if (decision='reject' and item.state='rejected') or (decision='apply' and item.state='applied' and item.reviewed_payload=data) then return to_jsonb(item); end if;
    raise exception 'This draft was already decided. Refresh its current state.';
  end if;
  if item.revision is distinct from expected_revision then raise exception 'This draft changed. Copy your edits and refresh before saving.'; end if;
  if decision='apply' then
    if item.kind='task' then
      insert into public.tasks(id,title,project_id,due_date,status,created_by,assigned_to)
        values(item.id,data->>'title',item.project_id,(data->>'due_date')::date,'To do',auth.uid(),auth.uid());
    elsif item.kind='note' then
      insert into public.project_notes(id,project_id,title,body,created_by)
        values(item.id,item.project_id,data->>'title',data->>'body',auth.uid());
    else
      event_day:=(data->>'event_date')::date;
      if event_day is null then raise exception 'Choose an event date before saving.'; end if;
      insert into public.calendar_events(id,title,detail,event_date,event_time,time_zone,project_id,created_by)
        values(item.id,data->>'title',(data->>'body')||case when data->>'location'<>'' then E'\nLocation: '||(data->>'location') else '' end,
          event_day,(data->>'event_time')::time,data->>'time_zone',item.project_id,auth.uid());
    end if;
  end if;
  update public.quest_pulse_proposals set state=case when decision='apply' then 'applied' else 'rejected' end,
    reviewed_payload=data,result_id=case when decision='apply' then id else null end,
    decided_by=auth.uid(),decided_at=now(),revision=revision+1 where id=draft_id returning * into item;
  return to_jsonb(item);
end $$;

-- Revoke implicit PUBLIC function execution. Helpers and triggers stay internal.
do $$ declare fn record; begin
  for fn in select p.oid::regprocedure as signature,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'quest_pulse_%' loop
    execute format('revoke all on function %s from public,anon,authenticated',fn.signature);
    if fn.proname in ('quest_pulse_can_read','quest_pulse_can_write','quest_pulse_snapshot','quest_pulse_process','quest_pulse_claim_review','quest_pulse_finish_review','quest_pulse_fail_review','quest_pulse_decide') then
      execute format('grant execute on function %s to authenticated',fn.signature);
    end if;
  end loop;
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='quest_pulse_events') then
    alter publication supabase_realtime add table public.quest_pulse_events;
  end if;
end $$;
create table if not exists public.quest_schema_migrations(version text primary key,applied_at timestamptz not null default now());
revoke all on public.quest_schema_migrations from public,anon,authenticated;
alter table public.quest_schema_migrations enable row level security;
insert into public.quest_schema_migrations(version) values('20261201_event_pulse') on conflict do nothing;
notify pgrst,'reload schema';
commit;
select 'Quest Event Pulse storage ready' as result;
-- END QUEST EVENT PULSE SETUP
