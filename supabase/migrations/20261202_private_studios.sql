-- Project-scoped names for the two private business workstations.
begin;
create or replace function public.quest_private_studio_members(target_project uuid)
returns table(user_id uuid,display_name text) language sql stable security definer set search_path=''
as $$ select m.user_id,m.display_name from public.team_members m join public.member_access a using(user_id)
 where public.can_access_project(target_project)
 and exists(select 1 from public.projects p where p.id=target_project and lower(regexp_replace(btrim(p.name),'[.]$','')) in ('cryptink','groundxero'))
 and public.project_access_for(m.user_id,target_project) and not coalesce(a.directory_hidden,false); $$;
revoke all on function public.quest_private_studio_members(uuid) from public,anon,authenticated;
grant execute on function public.quest_private_studio_members(uuid) to authenticated;
insert into public.quest_schema_migrations(version) values('20261202_private_studios') on conflict do nothing;
notify pgrst,'reload schema';
commit;
