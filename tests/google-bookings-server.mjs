import assert from 'node:assert/strict';
import {createCalendarBookingsService} from '../server/calendar-bookings-core.mjs';
import {createGoogleBookingProvider,googleBookingConfig} from '../server/google-booking-provider.mjs';
const uid='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',bid='00000000-0000-4000-8000-000000000010';
const token='fixture-user-jwt-012345678901234567',url='https://fixture.supabase.co',env={GOOGLE_OAUTH_CLIENT_ID:'test-client',GOOGLE_OAUTH_CLIENT_SECRET:'private-client-secret',GOOGLE_BOOKING_ENCRYPTION_KEY:Buffer.alloc(32,4).toString('base64'),GOOGLE_BOOKING_REDIRECT_URI:'https://quest.example/google-booking-callback.html',OPENAI_API_KEY:'fixture-model-key'};
let clock=Date.parse('2026-12-01T10:00:00Z'),policy={ready:true,personal_only:true,personal_calendar_ready:true},connection=null,stateHash=null,bookings=[],saved=false,event=null,finishLost=false,badOutput=false,labelRemoved=false,refreshed=0;
const calls=[],json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
const text='Massage booking on 3 April 2030 at 09:00 Asia/Tokyo, 90 minutes.';
const fetchImpl=async(address,options={})=>{
 calls.push({address,options});
 if(address.startsWith(url)){
  assert.equal(options.headers.Authorization,'Bearer '+token);assert.equal(options.headers.apikey,'public-fixture-key');assert.equal(options.cache,'no-store');
  if(address.endsWith('/auth/v1/user'))return json({id:uid});if(address.endsWith('/my_team_profile'))return json({user_id:uid,display_name:'Carol'});if(address.endsWith('/my_dashboard_access'))return json(policy);
  if(address.includes('/personal_booking_requests?select=gmail_id'))return json(bookings.map(b=>({gmail_id:b.gmail_id})));
  if(address.includes('/personal_booking_requests?'))return json(bookings.map(b=>({...b,owner_id:uid})));
  const name=address.split('/').pop(),args=JSON.parse(options.body);
  if(name==='quest_google_connection_read')return json(connection);
  if(name==='quest_google_oauth_start'){stateHash=args.state_hash;return json(true);}
  if(name==='quest_google_oauth_take'){const valid=stateHash===args.state_hash;stateHash=null;return json(valid);}
  if(name==='quest_google_connection_store'){connection={owner_id:uid,google_email:args.email,sealed_token:args.sealed,label_id:connection?.label_id,label_name:'Bookings',time_zone:'Africa/Johannesburg',sync_since:'2026-12-01T00:00:00Z'};return json(true);}
  if(name==='quest_google_booking_settings'){assert.equal(args.label,'Label_bookings');assert.equal(args.since_day,'2026-12-01');connection.label_id=args.label;return json(true);}
  if(name==='quest_booking_sync_start')return json('sync-token');
  if(name==='quest_booking_sync_finish'){bookings.push(...args.bookings.map(b=>({...b,id:bid,revision:1})));return json(args.bookings.length);}
  if(name==='quest_booking_sync_fail')return json(true);
  if(name==='quest_booking_apply_start')return saved?json({done:true,booking:{id:bid,state:'imported'}}):json({token:'save-token',event_id:bid,details:args.details,start_at:'2030-04-03T00:00:00Z',end_at:'2030-04-03T01:30:00Z'});
  if(name==='quest_booking_apply_finish'){if(finishLost){finishLost=false;return json({message:'No acknowledgement'},500);}saved=true;return json({id:bid,state:'imported',google_url:args.google_link});}
  if(name==='quest_booking_apply_fail')return json(true);
  if(name==='quest_google_disconnect'){connection=null;return json(true);}
  if(name==='quest_booking_dismiss')return json(true);
  throw Error('Unexpected RPC '+name);
 }
 if(address==='https://oauth2.googleapis.com/token'){
  const data=new URLSearchParams(options.body);assert.equal(data.get('client_secret'),env.GOOGLE_OAUTH_CLIENT_SECRET);
  if(data.get('grant_type')==='refresh_token'){refreshed++;assert.equal(data.get('refresh_token'),'private-refresh-token');}
  return json({access_token:'private-access-token',refresh_token:'private-refresh-token',expires_in:3600,scope:'openid email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events.owned'});
 }
 if(address==='https://openidconnect.googleapis.com/v1/userinfo')return json({email:'carol@example.test',email_verified:true});
 if(address==='https://oauth2.googleapis.com/revoke')return json({});
 if(address.includes('gmail.googleapis.com')){
  assert.equal(options.headers.Authorization,'Bearer private-access-token');
  if(address.endsWith('/labels'))return json({labels:[{id:'INBOX',name:'Inbox',type:'system'},{id:'Label_bookings',name:'Bookings',type:'user'}]});
  if(address.includes('/messages?')){assert(address.includes('labelIds=Label_bookings'));assert(address.includes('includeSpamTrash=false'));return json({messages:[{id:'abc123'}]});}
  return json({id:'abc123',internalDate:String(clock),labelIds:labelRemoved?[]:['Label_bookings'],payload:{mimeType:'text/plain',headers:[{name:'Subject',value:'Appointment request'},{name:'From',value:'Sample client'}],body:{data:Buffer.from(text).toString('base64url')}}});
 }
 if(address==='https://api.openai.com/v1/responses'){
  const request=JSON.parse(options.body);assert.equal(request.store,false);assert(request.instructions.includes('untrusted data'));assert(request.instructions.includes('medical histories'));assert(!options.body.includes(token));assert(!options.body.includes('private-refresh-token'));assert(!options.body.includes('private-client-secret'));
  return json({output_text:JSON.stringify({bookings:[{source_id:'abc123',classification:'booking',title:'Sample massage appointment',date:'2030-04-03',time:'09:00',time_zone:'Asia/Tokyo',duration_minutes:90,location:'Studio',notes:'Booking logistics only',evidence:badOutput?'Invented evidence':text}]})});
 }
 if(address.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events')){
  if(options.method!=='POST')return event?json(event):json({},404);
  assert(address.endsWith('?sendUpdates=none'));const data=JSON.parse(options.body);assert.equal(data.visibility,'private');assert(!('attendees'in data));assert.equal(data.start.dateTime,'2030-04-03T00:00:00.000Z');assert.equal(data.end.dateTime,'2030-04-03T01:30:00.000Z');assert.deepEqual(data.reminders,{useDefault:false});
  event={...data,htmlLink:'https://www.google.com/calendar/event?eid=fixture'};return json(event);
 }
 throw Error('Unexpected provider URL');
};
const service=createCalendarBookingsService({getConfig:async()=>({url,key:'public-fixture-key'}),env,fetchImpl,now:()=>clock});
const req=(action,body={})=>({method:'POST',authorization:'Bearer '+token,origin:'https://quest.example',body:{action,...body}});
let r=await service({method:'GET'});assert.equal(r.status,401);assert.equal(calls.length,0);
const status=()=>service({method:'GET',authorization:'Bearer '+token});
r=await status();assert.equal(r.status,200);assert.equal(r.body.connection,null);assert.equal(r.body.sync_mode,'manual');
policy.personal_only=false;r=await service(req('connect'));assert.equal(r.status,403);
policy.personal_workspace_enabled=true;assert.equal((await status()).status,200);
policy.studio_only_project_id=bid;assert.equal((await status()).status,403);delete policy.studio_only_project_id;
policy.private_fragile_owner_id=other;assert.equal((await status()).status,403);delete policy.private_fragile_owner_id;
policy.personal_workspace_enabled=false;assert.equal((await status()).status,403);policy.personal_only=true;
r=await service(req('connect'));assert.equal(r.status,200);const flow=r.body,authorize=new URL(flow.url);assert.equal(authorize.origin,'https://accounts.google.com');assert.equal(authorize.searchParams.get('code_challenge_method'),'S256');assert(!flow.url.includes('private-client-secret'));
r=await service(req('complete',{...flow,code:'fixture-code'}));assert.equal(r.status,200);assert(r.body.connected);assert(!JSON.stringify(r.body).includes('private-access-token'));assert(!connection.sealed_token.includes('private-refresh-token'));
r=await service(req('complete',{...flow,code:'fixture-code'}));assert.equal(r.status,400);
const provider=createGoogleBookingProvider({config:googleBookingConfig(env),fetchImpl,now:()=>clock});
assert.throws(()=>provider.unseal(other,connection.sealed_token),/Reconnect/);assert.throws(()=>provider.checkState(other,flow.state,flow.verifier),/another account/);assert.throws(()=>provider.checkState(uid,flow.state+'x',flow.verifier),/expired/);
assert.deepEqual((await service(req('labels'))).body.labels,[{id:'Label_bookings',name:'Bookings'}]);
assert.equal((await service(req('settings',{label_id:'INBOX',since:'2026-12-01',time_zone:'Africa/Johannesburg'}))).status,400);
assert.equal((await service(req('settings',{label_id:'Label_bookings',since:'2026-12-01',time_zone:'Africa/Johannesburg'}))).status,200);
connection.label_id='INBOX';assert.equal((await service(req('sync'))).body.code,'invalid_booking_label');connection.label_id='Label_bookings';
r=await service(req('sync'));assert.equal(r.status,200);assert.equal(r.body.checked,1);assert.equal(bookings[0].proposal.time_zone,'Asia/Tokyo');assert.equal(bookings[0].state,'review');assert.equal(event,null,'Checking Gmail cannot create appointments');
let visible=await status();assert(!JSON.stringify(visible.body).includes('sealed_token'));assert(!JSON.stringify(visible.body).includes('private-access-token'));
const aiCalls=()=>calls.filter(c=>c.address==='https://api.openai.com/v1/responses').length;
await service(req('sync'));assert.equal(aiCalls(),1,'Known Gmail IDs are not reprocessed');
const details=bookings[0].proposal;finishLost=true;r=await service(req('apply',{id:bid,revision:1,details}));assert.equal(r.status,409);assert(event);assert(!saved);
r=await service(req('apply',{id:bid,revision:1,details}));assert.equal(r.status,200);assert(saved);assert.equal(calls.filter(c=>c.address.includes('/calendar/v3/')&&c.options.method==='POST').length,1,'Lost acknowledgement does not duplicate Google events');
await service(req('apply',{id:bid,revision:1,details}));assert.equal(calls.filter(c=>c.address.includes('/calendar/v3/')&&c.options.method==='POST').length,1);
bookings=[];badOutput=true;r=await service(req('sync'));assert.equal(r.body.code,'booking_output_invalid');assert.equal(bookings.length,0);badOutput=false;labelRemoved=true;const before=aiCalls();await service(req('sync'));assert.equal(aiCalls(),before);labelRemoved=false;
clock+=3600000;await service(req('labels'));assert.equal(refreshed,1);assert.throws(()=>provider.checkState(uid,flow.state,flow.verifier),/expired/);
await service(req('disconnect'));assert.equal(connection,null);
console.log('PASS Google booking API: member JWT, private-calendar gate, signed/expiring/one-use OAuth + PKCE, owner-bound encrypted refresh tokens, custom-label-only Gmail, grounded reviewed suggestions, no automatic client messages, exact calendar instants, deterministic external IDs/lost-save recovery, token refresh/disconnect and safe response fields. All providers mocked.');
