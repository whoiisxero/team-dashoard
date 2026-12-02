-- Shared project members can also have their own private business tools.
-- This grants no access to another member's notes, calendar or documents.
begin;
do $$ begin
 if to_regprocedure('public.quest_save_quote(uuid,jsonb,integer)') is null
 or to_regprocedure('public.quest_save_personal_event(uuid,text,text,text,date,time without time zone,text,timestamp without time zone,integer)') is null
 or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='member_access' and column_name='private_fragile_owner_id') then
  raise exception 'Install Quest private workspaces, calendars, quotes and private Fragile sharing first.';
 end if;
end $$;

alter table public.member_access add column if not exists personal_workspace_enabled boolean not null default false;
alter table public.member_access add column if not exists role_label text not null default '' check(char_length(role_label)<=80);

create or replace function public.personal_workspace_for(member uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.member_access a join public.team_members m using(user_id)
 where a.user_id=member and (a.is_admin or ((a.personal_only or a.personal_workspace_enabled)
 and a.private_fragile_owner_id is null and a.studio_only_project_id is null))); $$;
revoke all on function public.personal_workspace_for(uuid) from public,anon,authenticated;

create or replace function public.my_dashboard_access()
returns jsonb language sql stable security definer set search_path=''
as $$ select jsonb_build_object('ready',true,'is_admin',coalesce(a.is_admin,false),
 'personal_only',coalesce(a.personal_only,false),'personal_workspace_enabled',public.has_personal_workspace(),
 'role_label',coalesce(a.role_label,''),'personal_workspace_ready',true,'personal_calendar_ready',true,
 'private_fragile_owner_id',a.private_fragile_owner_id,'private_fragile_can_edit',coalesce(a.private_fragile_can_edit,false),
 'private_fragile_shared',exists(select 1 from public.member_access g join public.team_members t on t.user_id=g.user_id
   where g.private_fragile_owner_id=m.user_id and not g.is_admin),
 'studio_only_project_id',a.studio_only_project_id,'directory_hidden',coalesce(a.directory_hidden,false),
 'shared_access',public.shared_access_for(auth.uid()),'can_create_projects',public.can_create_project(),
 'project_mode',case when a.personal_only then 'selected' else coalesce(a.project_mode,'selected') end,
 'access_levels_ready',true,'editable_project_ids',case when a.personal_only then '[]'::jsonb
   when a.is_admin then null else to_jsonb(a.editable_project_ids) end)
 from public.team_members m left join public.member_access a using(user_id) where m.user_id=auth.uid(); $$;
revoke all on function public.my_dashboard_access() from public,anon,authenticated;
grant execute on function public.my_dashboard_access() to authenticated;

insert into public.quest_schema_migrations(version) values('20261202_team_business_workspaces') on conflict do nothing;
notify pgrst,'reload schema';
commit;
