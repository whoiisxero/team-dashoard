import webpush from 'web-push';
import {timingSafeEqual,createECDH} from 'node:crypto';
import {authenticateMember} from './member-session.mjs';
export const PUSH_ORIGIN='https://team-dashoard-kvdd.vercel.app';
const result=(status,body)=>({status,headers:{'Cache-Control':'no-store, max-age=0','Content-Type':'application/json'},body});
const equal=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&timingSafeEqual(x,y);};
export function validPushEndpoint(endpoint){
 try{const u=new URL(endpoint);return endpoint.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname.length>1&&
 /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(u.hostname);}catch{return false;}
}
export function validPushSubscription(s){
 if(!s||!validPushEndpoint(s.endpoint))return false;
 try{return /^[\w-]{87}$/.test(s.keys?.p256dh)&&/^[\w-]{22}$/.test(s.keys?.auth)&&Buffer.from(s.keys.p256dh,'base64url').length===65&&Buffer.from(s.keys.p256dh,'base64url')[0]===4&&Buffer.from(s.keys.auth,'base64url').length===16;}catch{return false;}
}
export function pushPayload(context,test=false){return JSON.stringify({v:1,binding:context.binding,tag:test?'quest-test':'quest-'+context.notification_id,test});}
export function createPushService({getConfig,env=process.env,fetchImpl=globalThis.fetch,send=webpush.sendNotification.bind(webpush)}){
 return async({method,authorization,origin,body={}})=>{
  try{
   const names=['WEB_PUSH_PUBLIC_KEY','WEB_PUSH_PRIVATE_KEY','QUEST_PUSH_DISPATCH_SECRET','SUPABASE_SERVICE_ROLE_KEY'];
   const [publicKey,privateKey,secret,serviceKey]=names.map(name=>String(env[name]||'').trim());
   const missing=names.filter((_,i)=>![publicKey,privateKey,secret,serviceKey][i]);
   const invalid=[];
   if(publicKey&&!/^[\w-]{87}$/.test(publicKey))invalid.push(names[0]);
   if(privateKey&&!/^[\w-]{43}$/.test(privateKey))invalid.push(names[1]);
   if(secret&&!/^[a-f0-9]{64}$/.test(secret))invalid.push(names[2]);
   let pairValid=false;if(publicKey&&privateKey&&!invalid.length)try{const curve=createECDH('prime256v1');curve.setPrivateKey(Buffer.from(privateKey,'base64url'));pairValid=equal(curve.getPublicKey().toString('base64url'),publicKey);}catch{}
   const configured=!missing.length&&!invalid.length&&pairValid;
   if(method!=='POST')return result(405,{message:'Use a signed-in push action.'});
   if(!body||typeof body!=='object'||Array.isArray(body))return result(400,{message:'Choose a device push action.'});
   const options={TTL:3600,timeout:5000,urgency:'normal',vapidDetails:{subject:PUSH_ORIGIN,publicKey,privateKey}};
   async function rpc(config,headers,name,args){
    let r,data;try{r=await fetchImpl(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),cache:'no-store',signal:AbortSignal.timeout(6500)});data=await r.json();}catch{throw {status:503,message:'Push setup or delivery could not be checked. Retry when connected.'};}
    if(!r.ok)throw {status:data?.code==='54000'?429:503,code:data?.code,message:['PGRST202','42P01','42883'].includes(data?.code)?'Device push needs the owner’s database setup.':data?.code==='54000'?'Wait a minute before sending another test.':'Push changes were not confirmed. Refresh your sign-in and retry.'};return data;
   }
   // The private wake token cannot be used for member/device operations.
   if(body.action==='dispatch'){
    if(!configured||!equal(authorization,'Bearer '+secret))return result(401,{message:'Push dispatch is unavailable.'});
    const config=await getConfig(),headers={apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'};
    const jobs=await rpc(config,headers,'quest_push_claim',{batch_size:10});let accepted=0;
    // Five bounded workers finish before Vercel's function timeout; leases cover overlap.
    let cursor=0;await Promise.all(Array.from({length:5},async()=>{while(cursor<jobs.length){const job=jobs[cursor++];
     const context=await rpc(config,headers,'quest_push_context',{delivery:job.id,claim_token:job.lease});if(!context)continue;
     let outcome='sent';if(!validPushSubscription(context))outcome='rejected';else try{await send({endpoint:context.endpoint,keys:context.keys},pushPayload(context),options);accepted++;}catch(e){outcome=[404,410].includes(e.statusCode)?'expired':!e.statusCode||e.statusCode===429||e.statusCode>=500?'retry':'rejected';}
     await rpc(config,headers,'quest_push_finish',{delivery:job.id,claim_token:job.lease,result:outcome});
    }}));return result(200,{processed:jobs.length,accepted});
   }
   const auth=await authenticateMember({authorization,getConfig,fetchImpl});if(auth.response)return auth.response;
   if(origin&&origin!==PUSH_ORIGIN)return result(403,{message:'Open push settings from Quest.'});
   if(body.action==='config'){
    const owner=auth.policy.is_admin===true;
    const blocked=(code,message)=>result(200,{configured:false,public_key:null,setup_code:code,message:owner?message:'Device push needs owner activation. Ask your workspace owner to check push setup; in-app notifications still work.'});
    if(missing.length)return blocked('hosting_missing','This Vercel deployment is missing: '+missing.join(', ')+'. Link the variables to Quest Production, then redeploy.');
    if(invalid.length)return blocked('hosting_invalid','Check the saved value format for '+invalid.join(', ')+'. Use the generated values, then redeploy Quest.');
    if(!pairValid)return blocked('keys_mismatch','WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY do not form a matching push key pair. Save both values from the same generated pair, then redeploy.');
    try{
     const ready=await rpc(auth.config,auth.headers,'quest_push_ready',{});
     if(!ready)return blocked('background_inactive','Supabase background push is not active. Run the complete activation SQL with your existing dispatch secret until it returns “Quest push dispatch active”.');
     // A nonexistent delivery checks the private server credential without claiming or sending work.
     try{const probe='00000000-0000-4000-8000-000000000000';await rpc(auth.config,{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'},'quest_push_context',{delivery:probe,claim_token:probe});}
     catch(error){if(['PGRST202','42P01','42883'].includes(error.code))return blocked('database_missing','Supabase push delivery functions are missing. Run the complete activation SQL from the owner activation guide.');return blocked('server_access_unavailable','Quest could not verify server delivery access. Check SUPABASE_SERVICE_ROLE_KEY is the private legacy service_role key from this same Supabase project, then redeploy.');}
     return result(200,{configured:true,public_key:publicKey,setup_code:'ready'});
    }catch(error){
     if(['PGRST202','42P01','42883'].includes(error.code))return blocked('database_missing','Supabase push storage is missing. Run the complete activation SQL from the owner activation guide.');
     return blocked('database_unavailable','Quest could not verify Supabase push scheduling. Refresh your sign-in and retry; check that the activation query completed successfully.');
    }
   }
   if(!configured)return result(503,{message:'Device push needs the owner’s hosting setup.'});
   if(!validPushEndpoint(body.endpoint||body.subscription?.endpoint||''))return result(400,{message:'This browser returned an unsupported push service.'});
   if(body.action==='test'){
    const context=await rpc(auth.config,auth.headers,'quest_push_test',{device_endpoint:body.endpoint});
    if(!validPushSubscription(context))return result(400,{message:'Enable this device again before testing.'});
    try{await send({endpoint:context.endpoint,keys:context.keys},pushPayload(context,true),options);}catch(e){if([404,410].includes(e.statusCode))await rpc(auth.config,auth.headers,'quest_push_device',{device_endpoint:body.endpoint,operation:'remove'});return result(503,{message:'The test was not confirmed. Check device notification settings, then retry.'});}
    return result(200,{accepted:true,message:'The push service accepted the test. Check this device for its notification.'});
   }
   if(!['status','save','remove'].includes(body.action))return result(400,{message:'Choose a device push action.'});
   if(body.action==='save'&&(!validPushSubscription(body.subscription)||!['messages','work','reminders'].every(k=>typeof body[k]==='boolean')))return result(400,{message:'Choose valid device push preferences.'});
   const s=body.subscription;
   return result(200,await rpc(auth.config,auth.headers,'quest_push_device',{device_endpoint:s?.endpoint||body.endpoint,operation:body.action,
    ...(s?{device_key:s.keys.p256dh,device_auth:s.keys.auth,want_messages:body.messages,want_work:body.work,want_reminders:body.reminders}:{})}));
  }catch(error){return result(error.status||503,{message:error.message&&error.status?error.message:'Push notifications could not be checked. Please retry.'});}
 };
}
