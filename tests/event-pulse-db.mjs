import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareEventPulseSteps} from '../scripts/prepare-event-pulse-steps.mjs';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite(),id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const [owner,josh,tertius,viewer,personal,studio,guest,fragile,dusted]=[1,2,3,4,5,6,7,10,11].map(id);
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create publication supabase_realtime;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,unique(bucket_id,name));
alter table storage.objects enable row level security;grant usage on schema storage to authenticated,anon;grant select,insert,update,delete on storage.objects to authenticated;`);
const sql=async file=>readFile(new URL('../supabase/'+file,import.meta.url),'utf8');
await db.exec((await sql('schema.sql')).replaceAll('\r\n','\n').replaceAll('do $\n','do $$$$\n').replaceAll('end $;','end $$$$;'));
for(const file of ['project-workspaces.sql','fragile-studio.sql','notifications.sql','member-access.sql','private-chats.sql','migrations/20261021_daily_workflow.sql','migrations/20261026_project_edit_access.sql'])await db.exec(await sql(file));
await db.exec(`alter table member_access add column personal_only boolean default false;
alter table member_access add column studio_only_project_id uuid;alter table member_access add column private_fragile_owner_id uuid;
insert into auth.users values ${[owner,josh,tertius,viewer,personal,studio,guest].map((u,i)=>`('${u}','member${i}@example.test')`).join(',')};
insert into team_members(user_id,display_name) values ${[owner,josh,tertius,viewer,personal,studio,guest].map((u,i)=>`('${u}','Member ${i}')`).join(',')};
insert into projects(id,name,access_restricted) values('${fragile}','Fragile',false),('${dusted}','Dusted private',true);
insert into member_access(user_id,is_admin,project_mode,shared_access) values('${owner}',true,'all',true),('${josh}',false,'selected',false),('${tertius}',false,'all',true),('${viewer}',false,'selected',false),('${personal}',false,'selected',false),('${studio}',false,'selected',false),('${guest}',false,'selected',false);
insert into project_member_access(user_id,project_id,allowed) values('${josh}','${dusted}',true),('${viewer}','${fragile}',true),('${personal}','${fragile}',true),('${studio}','${fragile}',true),('${guest}','${fragile}',true);
update member_access set editable_project_ids='{}' where user_id='${viewer}';update member_access set personal_only=true where user_id='${personal}';
update member_access set studio_only_project_id='${fragile}' where user_id='${studio}';update member_access set private_fragile_owner_id='${owner}' where user_id='${guest}';`);
const migration=await sql('migrations/20261201_event_pulse.sql');
const parts=process.env.EVENT_PULSE_STEPS==='1'?await prepareEventPulseSteps():null;
const install=async(initial=false)=>{
 if(!parts)return db.exec(migration);
 if(initial){await assert.rejects(db.exec(parts.at(-1)),/every preceding/);await db.exec('rollback');
  // Model Supabase's permissive default table ACLs; unfinished setup must still fail closed.
  await db.exec('alter default privileges in schema public grant all on tables to anon,authenticated;');}
 for(let i=0;i<parts.length;i++){
  await db.exec(parts[i]);
  if(i<parts.length-1){
   const grants=(await db.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'quest_pulse_%' and has_function_privilege('authenticated',p.oid,'execute')")).rows;
   assert.equal(grants.length,0,'Incomplete setup leaves all Pulse RPCs closed');
   const tables=(await db.query("select c.relname,c.relrowsecurity,has_table_privilege('anon',c.oid,'select') exposed from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('quest_pulse_events','quest_pulse_reviews','quest_pulse_proposals')")).rows;
   assert(tables.every(t=>t.relrowsecurity&&!t.exposed),'Each committed table already has RLS and no anonymous table grants');
   if(initial)assert.equal((await db.query("select count(*)::int n from quest_schema_migrations where version='20261201_event_pulse'")).rows[0].n,0);
  }
 }
};
await install(true);
const rows=async(q,args=[])=>(await db.query(q,args)).rows;
const actor=async uid=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);if(uid)await db.exec('set role authenticated');};
const snap=async project=>(await rows('select quest_pulse_snapshot($1) s',[project||null]))[0].s;
await actor(tertius);
await db.query('insert into tasks(id,title,project_id,created_by,assigned_to) values($1,$2,$3,$4,$4)',[id(20),'Prepare Fragile samples',fragile,tertius]);
let before=await snap(fragile);assert.equal(before.events.length,1);assert.equal(before.metrics.backlog,1);
assert(!JSON.stringify(before).includes('Prepare Fragile samples'),'Only source metadata is in the outbox');
await db.exec('begin');await db.query('insert into tasks(title,project_id,created_by) values($1,$2,$3)',['Rolled-back change',fragile,tertius]);await db.exec('rollback');
assert.equal((await snap(fragile)).events.length,1,'A business rollback also rolls back its event');
await actor(josh);await db.query('insert into tasks(id,title,project_id,created_by) values($1,$2,$3,$4)',[id(21),'PRIVATE DUSTED SENTINEL',dusted,josh]);
assert.equal((await snap(dusted)).events.length,1);await assert.rejects(db.query('select quest_pulse_snapshot($1)',[fragile]),/access/);
assert.equal((await snap()).events.length,1);assert(!JSON.stringify(await snap()).includes(fragile));
await assert.rejects(db.query('insert into quest_pulse_events(project_id,source_table,source_id,event_type) values($1,$2,$3,$4)',[dusted,'tasks',id(21),'forged']),/permission denied/);
await actor(viewer);assert.equal((await snap(fragile)).events.length,1);
await assert.rejects(db.query('select quest_pulse_process($1,20)',[fragile]),/editing/);
for(const uid of [personal,studio,guest]){await actor(uid);assert.equal((await snap()).events.length,0);await assert.rejects(db.query('select quest_pulse_snapshot($1)',[fragile]),/access/);}
await actor(tertius);assert.equal((await rows('select quest_pulse_process($1,20) n',[fragile]))[0].n,1);
assert.equal((await rows('select quest_pulse_process($1,20) n',[fragile]))[0].n,0,'Repeated drain does not process a finished event again');
assert.equal((await snap(fragile)).events[0].attempts,1);assert.equal((await snap(fragile)).metrics.backlog,0);
await assert.rejects(db.query('select quest_pulse_process($1,null)',[fragile]),/Invalid batch/);
const reviewId=id(30),claimSql='select quest_pulse_claim_review($1,$2,$3,$4) c';
const claim=(await rows(claimSql,[reviewId,fragile,'work',false]))[0].c;assert(claim.claimed);assert(claim.claim_token);
let repeated=(await rows(claimSql,[reviewId,fragile,'work',false]))[0].c;assert(!repeated.claimed);assert(!('claim_token'in repeated.review));assert.equal(repeated.review.attempts,1);
await assert.rejects(db.query('select claim_token from quest_pulse_reviews'),/permission denied/);
const payload=(title,extra={})=>({title,body:'Source-grounded preparation',due_date:null,event_date:null,event_time:null,time_zone:'Africa/Johannesburg',location:'',...extra});
const drafts=[{kind:'task',payload:payload('Prepare launch',{due_date:'2030-04-02'}),evidence_ids:['task:'+id(20)]},
 {kind:'note',payload:payload('Project brief'),evidence_ids:['project:'+fragile]},
 {kind:'event',payload:payload('Tokyo project call',{event_date:'2030-04-03',event_time:'09:00',time_zone:'Asia/Tokyo',location:'Online'}),evidence_ids:['project:'+fragile]}];
const finish='select quest_pulse_finish_review($1,$2,$3,$4,$5,$6,$7) r';
await assert.rejects(db.query(finish,[reviewId,claim.claim_token,'Review summary',JSON.stringify([...drafts,{kind:'send_sms',payload:payload('Unsupported action'),evidence_ids:[]}]),100,50,123]),/Invalid draft/);
assert.equal((await snap(fragile)).proposals.length,0,'Invalid output is atomic');
let completed=(await rows(finish,[reviewId,claim.claim_token,'Review summary',JSON.stringify(drafts),100,50,123]))[0].r;assert.equal(completed.state,'done');assert(!('claim_token'in completed));
before=await snap(fragile);assert.equal(before.proposals.length,3);assert.equal(before.metrics.pending_drafts,3);assert.equal(before.metrics.review_p95_ms,123);
await rows(finish,[reviewId,claim.claim_token,'Ignored duplicate',JSON.stringify(drafts),100,50,123]);assert.equal((await snap(fragile)).proposals.length,3);
const task=before.proposals.find(p=>p.kind==='task'),note=before.proposals.find(p=>p.kind==='note'),event=before.proposals.find(p=>p.kind==='event');
const decide='select quest_pulse_decide($1,$2,$3,$4) p';
await actor(viewer);await assert.rejects(db.query(decide,[task.id,'apply',task.payload,1]),/editing/);
await actor(josh);await assert.rejects(db.query(decide,[task.id,'apply',task.payload,1]),/editing/);
await actor(tertius);const applied=(await rows(decide,[task.id,'apply',task.payload,1]))[0].p;assert.equal(applied.state,'applied');assert.equal(applied.decided_by,tertius);
await rows(decide,[task.id,'apply',task.payload,1]);assert.equal((await rows('select * from tasks where id=$1',[task.id])).length,1,'A lost acknowledgement cannot duplicate an applied task');
assert.equal((await rows('select assigned_to from tasks where id=$1',[task.id]))[0].assigned_to,tertius);
await assert.rejects(db.query(decide,[task.id,'apply',{...task.payload,title:'Changed after save'},1]),/already decided/);
await rows(decide,[note.id,'reject',null,1]);assert.equal((await rows('select * from project_notes where id=$1',[note.id])).length,0);
await rows(decide,[event.id,'apply',event.payload,1]);const savedEvent=(await rows('select * from calendar_events where id=$1',[event.id]))[0];
assert.equal(new Date(savedEvent.event_starts_at).toISOString(),'2030-04-03T00:00:00.000Z');assert(savedEvent.detail.includes('Online'));
await assert.rejects(db.query(decide,[note.id,null,null,1]),/Choose apply/);

// A failed claim is not restarted by an ordinary retry of the original request.
const retryId=id(31);let retry=(await rows(claimSql,[retryId,fragile,'schedule',false]))[0].c;
await rows('select quest_pulse_fail_review($1,$2,$3)',[retryId,retry.claim_token,'secret-provider-detail']);
repeated=(await rows(claimSql,[retryId,fragile,'schedule',false]))[0].c;assert(!repeated.claimed);assert.equal(repeated.review.error_code,'ai_unavailable');
assert.equal((await rows(claimSql,[retryId,fragile,'schedule',null]))[0].c.claimed,false,'Null is not explicit retry consent');
for(let attempt=2;attempt<=3;attempt++){
 retry=(await rows(claimSql,[retryId,fragile,'schedule',true]))[0].c;assert.equal(retry.review.attempts,attempt);
 await rows('select quest_pulse_fail_review($1,$2,$3)',[retryId,retry.claim_token,'ai_timeout']);
}
await assert.rejects(db.query(claimSql,[retryId,fragile,'schedule',true]),/three-attempt/);
// Expired claims can be inspected without silently starting another model call.
const expiredId=id(33);await rows(claimSql,[expiredId,fragile,'work',false]);
await actor(null);await db.query("update quest_pulse_reviews set lease_until=now()-interval '1 second' where id=$1",[expiredId]);
await actor(tertius);const expired=(await rows(claimSql,[expiredId,fragile,'work',false]))[0].c;
assert.equal(expired.claimed,false);assert.equal(expired.review.state,'failed');assert.equal(expired.review.error_code,'review_interrupted');
assert.equal((await rows(claimSql,[expiredId,fragile,'work',true]))[0].c.review.attempts,2);
// Review count limits are per member, including different projects and roles.
await rows(claimSql,[id(34),fragile,'work',false]);await rows(claimSql,[id(35),fragile,'notes',false]);
await rows(claimSql,[id(36),fragile,'notes',false]);
await assert.rejects(db.query(claimSql,[id(37),fragile,'work',false]),/Six new reviews/);
// Use the owner for the remaining permission-revocation check (a separate quota).
await actor(owner);
const revokeId=id(32),revoked=(await rows(claimSql,[revokeId,fragile,'notes',false]))[0].c;
// Change creator to the member whose current project access is about to be removed.
await actor(null);await db.query('update quest_pulse_reviews set created_by=$1 where id=$2',[tertius,revokeId]);
await actor(null);await db.query('insert into project_member_access(user_id,project_id,allowed) values($1,$2,false)',[tertius,fragile]);
await actor(tertius);assert.equal((await snap()).reviews.length,0);await assert.rejects(db.query(finish,[revokeId,revoked.claim_token,'Must not be stored','[]',1,1,1]),/access/);
assert.equal((await rows('select quest_pulse_fail_review($1,$2,$3) ok',[revokeId,revoked.claim_token,'scope_changed']))[0].ok,true);
await actor(null);await install();assert.equal((await rows("select count(*)::int n from quest_schema_migrations where version='20261201_event_pulse'"))[0].n,1);
await actor(owner);assert.equal((await snap(fragile)).proposals.length,3,'Rerunning setup preserves recorded decisions');
assert(!JSON.stringify(await snap()).includes(claim.claim_token));
await actor(null);await db.exec('set role anon');await assert.rejects(db.query('select quest_pulse_snapshot(null)'),/permission denied/);await db.exec('reset role');
await db.query('delete from projects where id=$1',[dusted]);assert.equal((await rows('select * from quest_pulse_events where project_id=$1',[dusted])).length,0);
await db.close();console.log('PASS Event Pulse SQL: atomic outbox/rollback, project-scoped reads and metrics, viewer/guest/personal exclusion, bounded idempotent processing, immutable review claims and explicit retry, atomic validated output, current edit rights, idempotent draft application, real task/note/calendar integration, Tokyo timestamp, revocation, anonymous denial and repeatable migration. Local Postgres engine; no live project writes.');
