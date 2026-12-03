import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {createPushService,validPushEndpoint,validPushSubscription,PUSH_ORIGIN} from '../server/push-core.mjs';
import webpush from 'web-push';
const keys=webpush.generateVAPIDKeys(),env={WEB_PUSH_PUBLIC_KEY:keys.publicKey,WEB_PUSH_PRIVATE_KEY:keys.privateKey,QUEST_PUSH_DISPATCH_SECRET:randomBytes(32).toString('hex'),SUPABASE_SERVICE_ROLE_KEY:'private-server-key'};
const uid='00000000-0000-4000-8000-000000000001',token='member-session-fixture-token',config={url:'https://project.supabase.co',key:'public-anon-key'};
const curve=createECDH('prime256v1');curve.generateKeys();const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/fixture-endpoint',keys:{p256dh:curve.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
const calls=[],sends=[],jobs=[{id:'1',lease:'lease1'},{id:'2',lease:'lease2'},{id:'3',lease:'lease3'},{id:'4',lease:'lease4'}];let status=200,testError=null,isOwner=false,backgroundReady=true,setupError=null;
const fetchImpl=async(url,opts={})=>{calls.push({url,...opts});const body=opts.body?JSON.parse(opts.body):null;let data;
 if(url.endsWith('/auth/v1/user')){if(opts.headers.Authorization!=='Bearer '+token)return new Response('{}',{status:401});data={id:uid};}
 else if(url.endsWith('/rpc/my_team_profile'))data={user_id:uid};else if(url.endsWith('/rpc/my_dashboard_access'))data={ready:true,personal_only:true,is_admin:isOwner};
 else if(url.endsWith('/rpc/quest_push_ready')){if(setupError)return Response.json({code:setupError},{status:503});data=backgroundReady;}
 else if(url.endsWith('/rpc/quest_push_claim')){assert.equal(opts.headers.Authorization,'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY);data=jobs;}
 else if(url.endsWith('/rpc/quest_push_context')){if(opts.headers.apikey!==env.SUPABASE_SERVICE_ROLE_KEY)return Response.json({code:'PGRST301'},{status:401});assert.equal(opts.headers.apikey,env.SUPABASE_SERVICE_ROLE_KEY);data=body.delivery==='2'||body.delivery==='00000000-0000-4000-8000-000000000000'?null:{...subscription,binding:'opaque-device-binding',notification_id:body.delivery};}
 else if(url.endsWith('/rpc/quest_push_finish'))data=null;
 else if(url.endsWith('/rpc/quest_push_test')){assert.equal(opts.headers.Authorization,'Bearer '+token);if(testError)return Response.json({code:testError},{status:400});data={...subscription,binding:'test-binding'};}
 else if(url.endsWith('/rpc/quest_push_device')){assert.equal(opts.headers.Authorization,'Bearer '+token);assert(!('owner_id' in body));data={enabled:body.operation!=='remove',binding:'own-binding'};}
 else throw Error('Unexpected request '+url);
 return Response.json(data,{status:200});};
const service=createPushService({getConfig:async()=>config,env,fetchImpl,send:async(s,payload,options)=>{sends.push({s,payload:JSON.parse(payload),options});assert.equal(options.vapidDetails.privateKey,env.WEB_PUSH_PRIVATE_KEY);if(JSON.parse(payload).tag==='quest-3')throw {statusCode:410};if(JSON.parse(payload).tag==='quest-4')throw {statusCode:503};if(status!==200)throw {statusCode:status};}});
const call=(body,authorization='Bearer '+token,origin=PUSH_ORIGIN)=>service({method:'POST',body,authorization,origin});
assert.equal((await call({action:'config'},null)).status,401);assert.equal((await call({action:'config'})).body.configured,true);
assert.equal((await call({action:'config'},'Bearer '+token,'https://elsewhere.test')).status,403);
const saved=await call({action:'save',subscription,messages:true,work:true,reminders:true,owner_id:'other-member'});assert(saved.body.enabled);assert(!JSON.stringify(saved).includes(env.SUPABASE_SERVICE_ROLE_KEY));
for(const endpoint of ['http://fcm.googleapis.com/private','https://127.0.0.1/','https://fcm.googleapis.com.evil.test/a','https://user@fcm.googleapis.com/a','https://fcm.googleapis.com:8443/a','https://example.test/ssrf','https://web.push.apple.com/a#fragment'])assert.equal(validPushEndpoint(endpoint),false,endpoint);
for(const endpoint of ['https://updates.push.services.mozilla.com/wpush/v2/opaque','https://web.push.apple.com/opaque','https://wns2-bn1p.notify.windows.com/w/?token=x'])assert.equal(validPushEndpoint(endpoint),true);
assert(validPushSubscription(subscription));assert(!validPushSubscription({...subscription,keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}}));
assert.equal((await call({action:'save',subscription:{...subscription,endpoint:'https://localhost/internal'},messages:true,work:true,reminders:true})).status,400);
assert.equal((await call({action:'save',subscription,messages:'yes',work:true,reminders:true})).status,400);
assert.equal((await call({action:'dispatch'})).status,401);const before=sends.length;
const dispatched=await call({action:'dispatch'},'Bearer '+env.QUEST_PUSH_DISPATCH_SECRET);assert.equal(dispatched.body.processed,4);assert.equal(sends.length-before,3,'Revoked recipient has no provider call');
assert.deepEqual(calls.filter(c=>c.url.endsWith('quest_push_finish')).map(c=>JSON.parse(c.body).result).sort(),['expired','retry','sent']);
for(const s of sends){assert.deepEqual(Object.keys(s.payload).sort(),['binding','tag','test','v']);assert(!JSON.stringify(s.payload).includes('private'));assert.equal(s.options.TTL,3600);}
await call({action:'test',endpoint:subscription.endpoint});assert(sends.at(-1).payload.test);assert.equal(sends.at(-1).payload.binding,'test-binding');
testError='54000';assert.equal((await call({action:'test',endpoint:subscription.endpoint})).status,429);testError=null;
status=410;assert.equal((await call({action:'test',endpoint:subscription.endpoint})).status,503);assert.equal(JSON.parse(calls.at(-1).body).operation,'remove');
const missing=createPushService({getConfig:async()=>config,env:{},fetchImpl});assert.equal((await missing({method:'POST',authorization:'Bearer '+token,body:{action:'config'}})).body.configured,false);
const missingResult=await missing({method:'POST',authorization:'Bearer '+token,body:{action:'save',subscription}});assert.equal(missingResult.status,503);
const check=env=>createPushService({getConfig:async()=>config,env,fetchImpl})({method:'POST',authorization:'Bearer '+token,body:{action:'config'}});
let diagnostics=await check({});assert.equal(diagnostics.body.setup_code,'hosting_missing');assert(!diagnostics.body.message.includes('SUPABASE_SERVICE_ROLE_KEY'),'Ordinary members receive no hosting details');
isOwner=true;diagnostics=await check({...env,SUPABASE_SERVICE_ROLE_KEY:''});assert.equal(diagnostics.body.setup_code,'hosting_missing');assert(diagnostics.body.message.includes('SUPABASE_SERVICE_ROLE_KEY'));
diagnostics=await check({...env,WEB_PUSH_PUBLIC_KEY:'incorrect'});assert.equal(diagnostics.body.setup_code,'hosting_invalid');assert(!JSON.stringify(diagnostics).includes(env.WEB_PUSH_PRIVATE_KEY));
diagnostics=await check({...env,WEB_PUSH_PRIVATE_KEY:webpush.generateVAPIDKeys().privateKey});assert.equal(diagnostics.body.setup_code,'keys_mismatch');
diagnostics=await check({...env,SUPABASE_SERVICE_ROLE_KEY:'wrong-project-key'});assert.equal(diagnostics.body.setup_code,'server_access_unavailable');assert(diagnostics.body.message.includes('SUPABASE_SERVICE_ROLE_KEY'));assert(!JSON.stringify(diagnostics).includes('wrong-project-key'));
diagnostics=await check(Object.fromEntries(Object.entries(env).map(([k,v])=>[k,' '+v+'\n'])));assert(diagnostics.body.configured,'Copied whitespace is trimmed safely');
backgroundReady=false;diagnostics=await check(env);assert.equal(diagnostics.body.setup_code,'background_inactive');assert(diagnostics.body.message.includes('complete activation SQL'));
setupError='PGRST202';diagnostics=await check(env);assert.equal(diagnostics.body.setup_code,'database_missing');setupError='PGRST301';diagnostics=await check(env);assert.equal(diagnostics.body.setup_code,'database_unavailable');setupError=null;backgroundReady=true;
console.log('PASS push API: all-member authentication, own JWT device settings and tests, no owner impersonation, private wake gate, permission recheck before dispatch, SSRF endpoint/key guards, generic encrypted payload, bounded delivery/expiry/retry handling and configuration states. Provider calls mocked.');
