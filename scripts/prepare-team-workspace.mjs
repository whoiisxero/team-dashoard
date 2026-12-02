import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareTeamWorkspacePrerequisites} from './prepare-team-workspace-prerequisites.mjs';
const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
export async function prepareTeamWorkspace({email,name,business='Fragile',role='Manager & CEO',includeStudios=false},destination=null){
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||!name?.trim()||name.length>80||!business?.trim()||business.length>100||role.length>80)throw Error('A valid email, welcome name, business name and role are required.');
 const migration=await readFile(new URL('../supabase/migrations/20261202_team_business_workspaces.sql',import.meta.url),'utf8');
 const prerequisites=await prepareTeamWorkspacePrerequisites();
 const studios=includeStudios?(await readFile(new URL('../supabase/migrations/20261202_private_studios.sql',import.meta.url),'utf8')).replace(/^(?:begin;|commit;)\s*$/gm,'')+`
 do $private_studios$ declare person_id uuid; owner_id uuid; studio_id uuid; label text; matches integer; begin
  select id into person_id from auth.users where lower(btrim(email))=${literal(email.trim().toLowerCase())};
  select a.user_id into owner_id from public.member_access a join public.team_members m using(user_id) where a.is_admin;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  foreach label in array array['cryptink','groundxero'] loop
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('quest-private-studio-'||label,0));
   select count(*) into matches from public.projects where lower(regexp_replace(btrim(name),'[.]$',''))=label;
   if matches>1 then raise exception 'More than one % project exists. Choose its stable project link before setup.',label; end if;
   select id into studio_id from public.projects where lower(regexp_replace(btrim(name),'[.]$',''))=label;
   if studio_id is null then
    insert into public.projects(name,client,access_restricted) values(label,case when label='cryptink' then 'Tattoo design studio' else 'Event planning & production' end,true) returning id into studio_id;
   else update public.projects set access_restricted=true where id=studio_id;
   end if;
   delete from public.project_member_access where project_id=studio_id and user_id not in(owner_id,person_id);
   insert into public.project_member_access(user_id,project_id,allowed) values(owner_id,studio_id,true),(person_id,studio_id,true)
    on conflict(user_id,project_id) do update set allowed=true;
  end loop;
 end $private_studios$;
 `:'';

 const sql=`-- Run this COMPLETE query as postgres in Quest's Supabase SQL Editor.
-- Enables one existing Auth user. Other members' private records remain private.
rollback;
reset role;
begin;
do $workspace_base$ begin
 if current_user<>'postgres' then raise exception 'Select the postgres role and run the complete query.'; end if;
 if to_regclass('public.member_access') is null or to_regclass('public.project_member_access') is null
 or to_regclass('public.private_chat_rooms') is null or to_regclass('public.team_notifications') is null then
  raise exception 'This is not the configured Quest project. Open the existing Quest Supabase project before running setup.';
 end if;
end $workspace_base$;
${prerequisites}
${migration.replace(/^(?:begin;|commit;)\s*$/gm,'')}
do $team_workspace$ declare person_id uuid; owner_id uuid; owner_name text; fragile_id uuid; chat_id uuid; begin
 if current_user<>'postgres' then raise exception 'Select the postgres role and run the complete query.'; end if;
 select id into person_id from auth.users where lower(btrim(email))=${literal(email.trim().toLowerCase())};
 if person_id is null then raise exception 'Create or invite this email in Authentication > Users first. No account access was changed.'; end if;
 if exists(select 1 from public.member_access where user_id=person_id and is_admin) then raise exception 'This account is an owner and cannot be converted here.'; end if;
 if (select count(*) from public.member_access a join public.team_members m using(user_id) where a.is_admin)<>1 then
  raise exception 'Choose one existing Quest owner for the private conversation before running this setup.';
 end if;
 select a.user_id,m.display_name into owner_id,owner_name from public.member_access a join public.team_members m using(user_id) where a.is_admin;
 if (select count(*) from public.projects where lower(btrim(name))='fragile')<>1 then raise exception 'Exactly one Fragile project is required. No access was changed.'; end if;
 select id into fragile_id from public.projects where lower(btrim(name))='fragile';
 insert into public.team_members(user_id,display_name) values(person_id,${literal(name.trim())})
 on conflict(user_id) do update set display_name=excluded.display_name;
 insert into public.member_access(user_id,is_admin,personal_only,personal_workspace_enabled,role_label,
   project_mode,shared_access,editable_project_ids,directory_hidden)
 values(person_id,false,false,true,${literal(role)},'all',true,null,false)
 on conflict(user_id) do update set personal_only=false,personal_workspace_enabled=true,role_label=excluded.role_label,
   project_mode='all',shared_access=true,editable_project_ids=null,directory_hidden=false,
   studio_only_project_id=null,studio_display_name=null,private_fragile_owner_id=null,private_fragile_can_edit=false;
 -- 'all' covers shared projects, including future shared projects. Private project
 -- exceptions still require an owner assignment; Fragile is explicitly included.
 ${includeStudios?'-- Adding private workstations retains this member\'s existing project overrides.':'delete from public.project_member_access where user_id=person_id;'}
 insert into public.project_member_access(user_id,project_id,allowed) values(person_id,fragile_id,true)
 on conflict(user_id,project_id) do update set allowed=true;
 insert into public.personal_profiles(user_id,preferred_name,business_name,welcome_note,theme,time_zone,setup_complete)
 values(person_id,${literal(name.trim())},${literal(business.trim())},'Your work, ideas and plans, together.','cyberpunk','Africa/Johannesburg',true)
 on conflict(user_id) do update set preferred_name=excluded.preferred_name,
   business_name=case when btrim(public.personal_profiles.business_name)='' then excluded.business_name else public.personal_profiles.business_name end;
 insert into public.notification_preferences(user_id) values(person_id) on conflict do nothing;
 select id into chat_id from public.private_chat_rooms where room_key='personal-owner-'||person_id::text;
 if chat_id is not null and not exists(select 1 from public.private_chat_rooms where id=chat_id
   and room_kind='personal' and personal_owner_id=person_id and created_by=owner_id) then
  raise exception 'The private room key belongs to a different conversation.';
 end if;
 if chat_id is null then
  insert into public.private_chat_rooms(room_key,name,project_id,room_kind,personal_owner_id,created_by)
   values('personal-owner-'||person_id::text,left(owner_name||' & '||${literal(name.trim())},100),null,'personal',person_id,owner_id) returning id into chat_id;
 end if;
 delete from public.private_chat_members where room_id=chat_id and user_id not in(person_id,owner_id);
 insert into public.private_chat_members(room_id,user_id) values(chat_id,person_id),(chat_id,owner_id) on conflict do nothing;
end $team_workspace$;
${studios}
notify pgrst,'reload schema';
commit;
select 'Quest team business workspace ready' as result,m.display_name,a.role_label,a.is_admin,a.personal_only,a.personal_workspace_enabled,a.project_mode,a.shared_access,
 ${includeStudios?"'cryptink + groundxero: owner and this member only' as workstations,":''}
 'Only this account can read its saved notes, appointments and documents.' as private_data
from public.team_members m join public.member_access a using(user_id) join auth.users u on u.id=m.user_id
where lower(btrim(u.email))=${literal(email.trim().toLowerCase())};
-- END QUEST TEAM BUSINESS WORKSPACE SETUP
`;
 if(destination){await mkdir(path.dirname(destination),{recursive:true});await writeFile(destination,sql);}
 return sql;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [email,name,destination]=process.argv.slice(2);
 if(!destination)throw Error('Usage: node scripts/prepare-team-workspace.mjs EMAIL NAME OUTPUT.sql');
 await prepareTeamWorkspace({email,name},destination);console.log('Prepared the complete team and private business workspace setup.');
}
