import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareTeamWorkspace} from '../scripts/prepare-team-workspace.mjs';
process.on('uncaughtException',e=>{console.error(e.message,e.where||'',e.position||'');process.exit(1);});
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite(),id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const [owner,ako,other,fragile,oldPrivate]=[1,2,3,10,11].map(id);
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create publication supabase_realtime;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to authenticated,anon;grant select,insert,update,delete on storage.objects to authenticated;`);
const sql=async file=>readFile(new URL('../supabase/'+file,import.meta.url),'utf8');
await db.exec((await sql('schema.sql')).replaceAll('\r\n','\n').replaceAll('do $\n','do $$$$\n').replaceAll('end $;','end $$$$;'));
for(const file of ['project-workspaces.sql','fragile-studio.sql','notifications.sql','member-access.sql','private-chats.sql'])await db.exec(await sql(file));
await db.exec(`insert into auth.users values('${owner}','owner@example.test'),('${ako}','ako@example.test'),('${other}','other@example.test');
insert into team_members(user_id,display_name) values('${owner}','Quan'),('${other}','Other');
insert into member_access(user_id,is_admin,project_mode,shared_access) values('${owner}',true,'all',true),('${other}',false,'all',true);
insert into projects(id,name,access_restricted) values('${fragile}','Fragile',false),('${oldPrivate}','Existing private project',true);
insert into project_member_access(user_id,project_id,allowed) values('${other}','${oldPrivate}',true);`);
const script=await prepareTeamWorkspace({email:'ako@example.test',name:'Ako',includeStudios:true});
assert.equal((script.match(/^commit;$/gm)||[]).length,1);assert.equal((script.match(/^begin;$/gm)||[]).length,1);
await db.exec(script);
const rows=async(q,args=[])=>(await db.query(q,args)).rows;
const actor=async uid=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);if(uid)await db.exec('set role authenticated');};
const projects=await rows("select id,name,access_restricted from projects where name in ('cryptink','groundxero') order by name");assert.equal(projects.length,2);assert(projects.every(p=>p.access_restricted));
await db.exec(script);assert.deepEqual(await rows("select id,name,access_restricted from projects where name in ('cryptink','groundxero') order by name"),projects);
for(const uid of [owner,ako]){
 await actor(uid);
 for(const p of projects){assert((await rows('select id from projects where id=$1',[p.id])).length===1);assert.equal((await rows('select can_edit_project($1) yes',[p.id]))[0].yes,true);assert.deepEqual(new Set((await rows('select * from quest_private_studio_members($1)',[p.id])).map(r=>r.user_id)),new Set([owner,ako]));}
}
await actor(other);for(const p of projects){assert.equal((await rows('select id from projects where id=$1',[p.id])).length,0);assert.equal((await rows('select * from quest_private_studio_members($1)',[p.id])).length,0);assert.equal((await rows('select can_edit_project($1) yes',[p.id]))[0].yes,false);}
assert.equal((await rows('select id from projects where id=$1',[oldPrivate])).length,1);
await actor(null);await db.query('insert into project_member_access(user_id,project_id,allowed) values($1,$2,true)',[other,projects[0].id]);await db.exec(script);
assert.equal((await rows('select * from project_member_access where user_id=$1 and project_id=$2',[other,projects[0].id])).length,0);assert.equal((await rows('select * from project_member_access where user_id=$1 and project_id=$2',[other,oldPrivate])).length,1);
// Adding the studios must also retain the target member's existing private-project grants.
await db.query('insert into project_member_access(user_id,project_id,allowed) values($1,$2,true)',[ako,oldPrivate]);await db.exec(script);
assert.equal((await rows('select * from project_member_access where user_id=$1 and project_id=$2',[ako,oldPrivate])).length,1);
await actor(ako);assert.equal((await rows('select my_dashboard_access() p'))[0].p.is_admin,false);assert.equal((await rows('select my_fragile_workspace_owner() x'))[0].x,null);
await actor(null);await db.exec('set role anon');await assert.rejects(db.query('select * from quest_private_studio_members($1)',[projects[0].id]),/permission denied/);
await db.exec('reset role');await db.close();console.log('PASS private workstations: complete base-schema setup, stable repeated project IDs, owner/Ako-only project access and editing, scoped participants, other-member/anonymous denial and unrelated grants preserved. Local Postgres only.');
