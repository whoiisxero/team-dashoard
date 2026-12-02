import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareTeamWorkspace} from '../scripts/prepare-team-workspace.mjs';
process.on('uncaughtException',e=>{console.error(e.message,e.where||'',e.position||'');process.exit(1);});
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const [owner,ako,carol,fragile,secret]=[1,2,3,10,11].map(id);
const source=async file=>readFile(new URL('../supabase/'+file,import.meta.url),'utf8');
const script=await prepareTeamWorkspace({email:'ako@example.test',name:'Ako'});
for(const mode of ['base-only','missing-sharing','missing-calendar','missing-quotes','missing-workspace-helper']){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create publication supabase_realtime;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,unique(bucket_id,name));
 alter table storage.objects enable row level security;grant usage on schema storage to authenticated,anon;grant select,insert,update,delete on storage.objects to authenticated;`);
 await db.exec((await source('schema.sql')).replaceAll('\r\n','\n').replaceAll('do $\n','do $$$$\n').replaceAll('end $;','end $$$$;'));
 for(const file of ['project-workspaces.sql','fragile-studio.sql','notifications.sql','member-access.sql','private-chats.sql'])await db.exec(await source(file));
 if(mode!=='base-only')for(const version of ['20261021_daily_workflow','20261026_project_edit_access','20261028_personal_workspaces','20261028_personal_calendar','20261030_private_quotes','20261105_direct_chats','20261106_studio_only_members','20261112_private_fragile_sharing','20261201_google_bookings']){
  if(mode==='missing-sharing'&&version==='20261112_private_fragile_sharing')continue;
  if(mode==='missing-calendar'&&['20261028_personal_calendar','20261201_google_bookings'].includes(version))continue;
  if(mode==='missing-quotes'&&version==='20261030_private_quotes')continue;
  await db.exec(await source('migrations/'+version+'.sql'));
 }
 if(mode==='missing-workspace-helper')await db.exec('drop function public.quest_make_personal_workspace(uuid)');
 await db.exec(`insert into auth.users values('${owner}','owner@example.test'),('${ako}','ako@example.test'),('${carol}','carol@example.test');
 insert into team_members(user_id,display_name) values('${owner}','Quan'),('${carol}','Carol');
 insert into member_access(user_id,is_admin,project_mode,shared_access) values('${owner}',true,'all',true),('${carol}',false,'selected',false);
 insert into projects(id,name,access_restricted) values('${fragile}','Fragile',false),('${secret}','Private exception',true);`);
 const rows=async(q,args=[])=>(await db.query(q,args)).rows;
 const actor=async uid=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);if(uid)await db.exec('set role authenticated');};
 if(mode!=='base-only'){
  await db.exec(`update member_access set personal_only=true where user_id='${carol}';
   insert into personal_profiles(user_id,preferred_name,business_name) values('${carol}','Carol','Ki Lifestyle');
   insert into personal_notes(id,owner_id,kind,title,body) values('${id(30)}','${carol}','business','Existing Carol note','Keep this private');
   insert into private_chat_rooms(id,room_key,name,room_kind,personal_owner_id,created_by,project_id)
    values('${id(31)}','existing-direct','Existing private conversation','direct','${carol}','${owner}',null);
   insert into private_chat_members(room_id,user_id) values('${id(31)}','${carol}'),('${id(31)}','${owner}');`);
  if(mode!=='missing-quotes')await db.exec(`insert into personal_quotes(id,owner_id,reference,content,total_cents) values('${id(32)}','${carol}','EXISTING-PRIVATE','{}',50000);`);
  if(mode!=='missing-calendar')await db.exec(`insert into personal_calendar_events(id,owner_id,title,event_date,time_zone) values('${id(33)}','${carol}','Existing private appointment','2030-04-03','Africa/Johannesburg');
   insert into team_notifications(recipient_id,actor_name,source_table,source_id,action,item_title,access_scope,personal_event_id)
    values('${carol}','Quest','personal_calendar_events','${id(33)}','UPDATE','Existing private calendar reminder','personal_event','${id(33)}');`);
 }
 await db.exec(script);await db.exec(script);
 await actor(ako);
 const p=(await rows('select my_dashboard_access() p'))[0].p;
 assert.equal(p.personal_workspace_enabled,true);assert.equal(p.is_admin,false);assert.equal(p.role_label,'Manager & CEO');
 assert((await rows('select id from projects')).some(r=>r.id===fragile));assert(!(await rows('select id from projects')).some(r=>r.id===secret));
 assert.equal((await rows('select * from personal_notes')).length,0);assert.equal((await rows('select * from personal_quotes')).length,0);
 assert.equal((await rows('select * from personal_calendar_events')).length,0);assert.equal((await rows('select * from private_chat_rooms')).length,1);
 assert.equal((await rows('select quest_google_connection_read() c'))[0].c,null);
 const payload={business:'Fragile',client:'Sample client',email:'',contact:'',notes:'',valid_until:'',status:'draft',items:[{description:'Demo',quantity:1,unit_cents:10000}]};
 assert.equal((await rows('select quest_save_quote($1,$2::jsonb,null) q',[id(40),JSON.stringify(payload)]))[0].q.owner_id,ako);
 assert.equal((await rows('select quest_save_personal_event($1,$2,$3,$4,$5,$6,$7,$8,null) e',[id(41),'Demo appointment','','','2030-04-03','14:00','Africa/Johannesburg',null]))[0].e.owner_id,ako);
 await actor(carol);
 if(mode!=='base-only'){
  assert.equal((await rows('select my_dashboard_access() p'))[0].p.personal_only,true);
  assert.equal((await rows('select * from personal_notes'))[0].title,'Existing Carol note');
  assert.equal((await rows('select * from personal_profiles'))[0].business_name,'Ki Lifestyle');
  if(mode!=='missing-quotes')assert.equal((await rows('select * from personal_quotes'))[0].reference,'EXISTING-PRIVATE');
  if(mode!=='missing-calendar'){
   assert.equal((await rows('select * from personal_calendar_events'))[0].title,'Existing private appointment');
   assert.equal((await rows("select * from team_notifications where access_scope='personal_event'"))[0].item_title,'Existing private calendar reminder');
  }
  assert.equal((await rows('select * from private_chat_rooms'))[0].name,'Existing private conversation');
 }
 await actor(owner);assert.equal((await rows('select my_dashboard_access() p'))[0].p.is_admin,true);
 await db.close();console.log('PASS prerequisite recovery: '+mode+' → complete repeatable enrollment; existing client data/private conversations preserved; owner powers and private-project boundaries retained.');
}
