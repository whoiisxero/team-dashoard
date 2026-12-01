// Transport fixtures only. They do not contact OpenAI or a live Supabase project.
db.auth={getSession:async()=>({data:{session:{access_token:'fixture-pulse-session-'+user.id}}})};
accessTest.profiles.tertius.editable_project_ids=['fragile'];
for(const [id,flags] of Object.entries({viewer:{editable_project_ids:[]},cas:{personal_only:true},guest:{private_fragile_owner_id:'quan'},studio:{studio_only_project_id:'fragile'}})){
 accessTest.records.team_members.push({user_id:id,display_name:id});accessTest.profiles[id]={ready:true,is_admin:false,project_mode:'selected',shared_access:false,...flags};accessTest.rules[id]=['fragile'];
}
accessTest.records.tasks=[{id:'fragile-task',project_id:'fragile',title:'Prepare <img src=x onerror=alert(1)> samples',status:'To do',created_by:'tertius'},{id:'dusted-task',project_id:'dusted',title:'Private Dusted launch',status:'In progress',created_by:'josh'}];
accessTest.pulseChannels=[];const oldChannel=db.channel;
db.channel=name=>{const c=oldChannel(name);if(name.startsWith('quest-event-pulse:')){accessTest.pulseChannels.push(name);const on=c.on;c.on=(type,filter,callback)=>{accessTest.pulseChannels.push(filter);return on(type,filter,callback);};}return c;};
window.pulseReady=true;
