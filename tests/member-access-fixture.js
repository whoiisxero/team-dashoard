// Match secure-context UUIDs even when a game test fixes Math.random for play.
if(!crypto.randomUUID)crypto.randomUUID=()=>{const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');};
const state=window.accessTest={failAccess:false,failPresence:false,writes:[],presenceReads:[],heartbeats:[],online:new Set(['tertius']),profiles:{
quan:{ready:true,is_admin:true,project_mode:'all',shared_access:true,can_create_projects:true},
tertius:{ready:true,is_admin:false,project_mode:'all',shared_access:true,can_create_projects:true},
josh:{ready:true,is_admin:false,project_mode:'selected',shared_access:false,can_create_projects:false}}};
const records={projects:[{id:'dusted',name:'Dusted.',access_restricted:true},{id:'fragile',name:'Fragile'},{id:'loden',name:'Loden'}],
team_members:['quan','tertius','josh'].map(id=>({user_id:id,display_name:id[0].toUpperCase()+id.slice(1)})),
team_settings:[{id:true,monthly_budget:700}],tasks:[],expenses:[],goals:[],discussion_messages:[{id:'teamchat',body:'Main team conversation',user_id:'tertius',created_at:'2026-10-20T10:00:00Z'}],
calendar_events:[{id:'event',title:'Dusted private meeting',event_date:'2026-10-20',project_id:'dusted',created_by:'quan'}],project_notes:[],
brand_messages:[{id:'d1',body:'Dusted owner and Josh only',project_id:'dusted',user_id:'quan',created_at:'2026-10-20T10:00:00Z'},{id:'f1',body:'Fragile private team',project_id:'fragile',user_id:'tertius',created_at:'2026-10-20T10:00:00Z'}],brand_moodboard_items:[],brand_message_likes:[],team_notifications:[]};
state.records=records;state.rules={tertius:['fragile','loden'],josh:['dusted']};
const accessible=id=>state.profiles[user.id].is_admin||state.rules[user.id]?.includes(id);
function query(table){let filters=[],single=false,limit=Infinity,head=false,inserting=null;
 const q={select:(fields,options={})=>{head=!!options.head;return q},eq:(key,value)=>{filters.push(row=>row[key]===value);return q},gte:()=>q,is:(key,value)=>{filters.push(row=>(row[key]??null)===value);return q},range:(a,b)=>{limit=b+1;return q},order:()=>q,limit:n=>{limit=n;return q},maybeSingle:()=>{single=true;return q},insert:values=>{inserting=values;return q},then:(resolve,reject)=>Promise.resolve().then(()=>{
 if(inserting){state.writes.push({table,values:inserting});records[table].push({...inserting,id:'posted',created_at:'2026-10-20T10:00:00Z'});return {error:null};}
 let data=(records[table]||[]).filter(row=>table==='projects'?accessible(row.id):table==='team_members'?!state.hideRoster&&!state.hiddenMembers?.includes(row.user_id):table==='team_notifications'?true:row.project_id?accessible(row.project_id):state.profiles[user.id].shared_access).filter(row=>filters.every(f=>f(row))).map(row=>({...row}));
 return {data:head?null:single?(data[0]||null):data.slice(0,limit),count:data.length,error:null};}).then(resolve,reject)};return q;
}
db={from:query,channel:()=>{const c={on:()=>c,subscribe:()=>c};return c},removeChannel:()=>{},rpc:async(name,args={})=>{
 if(name==='quest_thread_feed')return {data:records.brand_messages.filter(m=>m.project_id===args.target_project&&accessible(m.project_id)&&!m.parent_id).sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,args.page_limit)};
 if(name==='quest_thread_stats')return {data:args.message_ids.filter(id=>records.brand_messages.some(m=>m.id===id&&accessible(m.project_id))).map(id=>({message_id:id,like_count:0,reply_count:0,liked:false}))};
 if(name==='my_team_profile')return state.profileRpcMissing?{error:{code:'PGRST202'}}:{data:records.team_members.find(m=>m.user_id===user.id)||null};
 if(name==='my_dashboard_access')return state.failAccess?{error:{code:'PGRST202'}}:{data:{...state.profiles[user.id]}};
 if(name==='touch_member_presence'){state.heartbeats.push(user.id);if(state.failPresence)return {error:{message:'Offline'}};state.online.add(user.id);return {data:null};}
 if(name==='leave_member_presence'){state.online.delete(user.id);return {data:null};}
 if(name==='team_online_members'){state.presenceReads.push(user.id);return {data:state.profiles[user.id].is_admin?records.team_members.filter(m=>!state.hiddenMembers?.includes(m.user_id)).map(m=>({...m,online:state.online.has(m.user_id)})):[]};}
 if(name==='list_member_access')return {data:records.team_members.filter(m=>!state.hiddenMembers?.includes(m.user_id)).map(m=>({...m,...state.profiles[m.user_id],project_rules:(state.rules[m.user_id]||[]).map(id=>({project_id:id,allowed:true}))}))};
 if(name==='set_member_access'){state.writes.push({rpc:name,args});state.rules[args.target]=args.allowed_projects;Object.assign(state.profiles[args.target],{project_mode:args.mode,shared_access:args.shared});return {data:null};}
 return {error:{message:'Unknown RPC'}};
}};
// Workflow tests expand menus to reach their feature; the navigation suite tests compact defaults.
state.expandNavigation=()=>{for(const group of document.querySelectorAll('.sidebar-section,.sidebar-project-shortcuts'))group.open=true;};
state.switchUser=async id=>{await teamAccess.leave();showLogin();await enterApp({id});showView('overview');if(!window.questTestCompactNavigation)state.expandNavigation();};
state.refresh=()=>refreshAll();state.navigate=id=>showView(id);await state.switchUser('quan');window.ready=true;
