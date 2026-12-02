import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareTeamWorkspace} from '../scripts/prepare-team-workspace.mjs';
process.on('uncaughtException',e=>{console.error(e.message,e.where||'',e.position||'');process.exit(1);});
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite(),id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const [owner,ako,carol,other,fragile,shared,secret]=[1,2,3,4,10,11,12].map(id);
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create publication supabase_realtime;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,unique(bucket_id,name));
alter table storage.objects enable row level security;grant usage on schema storage to authenticated,anon;grant select,insert,update,delete on storage.objects to authenticated;`);
const sql=async file=>readFile(new URL('../supabase/'+file,import.meta.url),'utf8');
await db.exec((await sql('schema.sql')).replaceAll('\r\n','\n').replaceAll('do $\n','do $$$$\n').replaceAll('end $;','end $$$$;'));
for(const file of ['project-workspaces.sql','fragile-studio.sql','notifications.sql','member-access.sql','private-chats.sql',
 'migrations/20261021_daily_workflow.sql','migrations/20261026_project_edit_access.sql','migrations/20261028_personal_workspaces.sql',
 'migrations/20261028_personal_calendar.sql','migrations/20261030_private_quotes.sql','migrations/20261105_direct_chats.sql',
 'migrations/20261106_studio_only_members.sql','migrations/20261112_private_fragile_sharing.sql','migrations/20261201_google_bookings.sql'])await db.exec(await sql(file));
await db.exec(`insert into auth.users values('${owner}','owner@example.test'),('${ako}','ako@example.test'),('${carol}','carol@example.test'),('${other}','other@example.test');
insert into team_members(user_id,display_name) values('${owner}','Quan'),('${carol}','Carol'),('${other}','Other');
insert into member_access(user_id,is_admin,project_mode,shared_access,personal_only) values
 ('${owner}',true,'all',true,false),('${carol}',false,'selected',false,true),('${other}',false,'selected',false,false);
insert into projects(id,name,access_restricted) values('${fragile}','Fragile',false),('${shared}','Shared project',false),('${secret}','Private project',true);
insert into personal_profiles(user_id,preferred_name,business_name) values('${owner}','Quan','Owner confidential business'),('${carol}','Carol','Ki Lifestyle');
insert into personal_notes(id,owner_id,kind,title,body,category) values('${id(30)}','${owner}','writing','Owner private note','Confidential owner body',''),('${id(31)}','${owner}','business','Owner My Fragile','Private studio plans','Fragile / Private'),('${id(32)}','${carol}','business','Carol private client','Private client records','');`);
const rows=async(q,args=[])=>(await db.query(q,args)).rows;
const sharedProjectIds=new Set((await rows('select id from projects where not access_restricted')).map(r=>r.id));
const actor=async uid=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);if(uid)await db.exec('set role authenticated');};
const script=await prepareTeamWorkspace({email:'ako@example.test',name:'Ako'});
await db.exec(script);await db.exec(script);
await actor(ako);
const p=(await rows('select my_dashboard_access() p'))[0].p;
assert.equal(p.is_admin,false);assert.equal(p.personal_only,false);assert.equal(p.personal_workspace_enabled,true);assert.equal(p.personal_calendar_ready,true);
assert.equal(p.role_label,'Manager & CEO');assert.equal(p.shared_access,true);assert.equal(p.project_mode,'all');
assert.deepEqual(new Set((await rows('select id from projects')).map(r=>r.id)),sharedProjectIds);
assert.equal((await rows('select * from personal_notes')).length,0);
assert.equal((await rows('select * from personal_profiles')).length,1);assert.equal((await rows('select * from personal_profiles'))[0].preferred_name,'Ako');
assert.equal((await rows('select my_fragile_workspace_owner() x'))[0].x,null);
await assert.rejects(db.exec('select list_member_access()'),/owner|Owner/);
await assert.rejects(db.exec('update member_access set is_admin=true where user_id=auth.uid()'),/permission denied/);
await db.query('select quest_save_personal_note($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id(40),'writing','Ako idea','Ako private writing','Ideas',false,'open',null,null,'Africa/Johannesburg',null]);
const payload={business:'Fragile',client:'Sample client',email:'sample@example.test',contact:'',notes:'Demo only',valid_until:'2030-04-05',status:'draft',items:[{description:'Sample service',quantity:2,unit_cents:12500}]};
const quote=(await rows('select quest_save_quote($1,$2::jsonb,null) q',[id(41),JSON.stringify(payload)]))[0].q;
const invoice=(await rows('select quest_save_quote($1,$2::jsonb,null) q',[id(42),JSON.stringify({...payload,kind:'invoice'})]))[0].q;
assert.equal(quote.owner_id,ako);assert.equal(quote.total_cents,25000);assert.match(invoice.reference,/^INV-/);
const event=(await rows('select quest_save_personal_event($1,$2,$3,$4,$5,$6,$7,$8,null) e',[id(43),'Ako appointment','Private details','Cape Town','2030-04-03','14:00','Africa/Johannesburg',null]))[0].e;
assert.equal(event.owner_id,ako);assert.equal(new Date(event.event_starts_at).toISOString(),'2030-04-03T12:00:00.000Z');
await rows('select quest_google_connection_store($1,$2)',['sealed-ako-credential-fixture','ako@example.test']);
await rows('select quest_google_oauth_start($1)',['a'.repeat(64)]);
assert.equal((await rows('select quest_google_connection_read() c'))[0].c.google_email,'ako@example.test');
assert.equal((await rows('select * from private_chat_rooms')).length,1);
for(const uid of [owner,carol,other]){
 await actor(uid);assert.equal((await rows('select * from personal_notes where owner_id=$1',[ako])).length,0);
 assert.equal((await rows('select * from personal_quotes where owner_id=$1',[ako])).length,0);
 assert.equal((await rows('select * from personal_calendar_events where owner_id=$1',[ako])).length,0);
 if(uid!==other){assert.equal((await rows('select quest_google_connection_read() c'))[0].c,null);}
}
await actor(carol);assert.equal((await rows('select my_dashboard_access() p'))[0].p.personal_only,true);
await rows('select quest_google_connection_store($1,$2)',['sealed-carol-credential-fixture','carol@example.test']);
await actor(ako);assert.equal((await rows('select quest_google_connection_read() c'))[0].c.google_email,'ako@example.test');
await actor(null);await db.query('update member_access set personal_workspace_enabled=false where user_id=$1',[ako]);await actor(ako);
assert.equal((await rows('select * from personal_quotes')).length,0);assert.equal((await rows('select * from personal_notes')).length,0);
await assert.rejects(db.exec('select quest_google_connection_read()'),/calendar access/);
assert.equal((await rows('select * from projects')).length,sharedProjectIds.size);
await actor(null);await db.exec(script);await actor(ako);assert.equal((await rows('select * from personal_quotes')).length,2);
await actor(null);
for(const bad of [{email:'missing@example.test',name:'Missing'},{email:'owner@example.test',name:'Owner'}]){
 await assert.rejects(db.exec(await prepareTeamWorkspace(bad)),/Authentication|owner/);await db.exec('rollback');
}
await actor(ako);assert.equal((await rows('select my_dashboard_access() p'))[0].p.is_admin,false);
await actor(null);await db.exec('set role anon');await assert.rejects(db.exec('select my_dashboard_access()'),/permission denied/);
await db.exec('reset role');await db.close();
console.log('PASS team business workspace: repeatable existing-Auth enrollment, shared projects + Fragile, private-project exclusion, CEO title without owner powers, separate notes/calendar/quotes/invoices/Google credentials, owner and Carol isolation, revocation and missing-user rollback. Local Postgres only.');
