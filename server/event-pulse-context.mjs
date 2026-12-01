/* Small, current-project-permission summary for Q; no queue leases or private chats. */
export async function eventPulseContext({message,policy,read}){
 if(!/\bevent\s*pulse\b|\boutbox\b/i.test(message)||policy.personal_only||policy.studio_only_project_id||policy.private_fragile_owner_id)return null;
 try{
  const snapshot=await read('/rest/v1/rpc/quest_pulse_snapshot',{method:'POST',body:JSON.stringify({target_project:null})});
  return {available:true,as_of:snapshot.server_time,metrics:snapshot.metrics,
   reviews:(snapshot.reviews||[]).slice(0,6).map(r=>({id:r.id,project_id:r.project_id,role:r.role,state:r.state,summary:String(r.summary||'').slice(0,1200),created_at:r.created_at})),
   pending_drafts:(snapshot.proposals||[]).filter(p=>p.state==='pending').slice(0,12).map(p=>({id:p.id,project_id:p.project_id,kind:p.kind,title:String(p.payload?.title||'').slice(0,160)})),
   actions:'Open Event Pulse to run a project review or review and save an internal draft. This chat does not run or apply Event Pulse actions.'};
 }catch{return {available:false,message:'Event Pulse data could not be read. The database setup or connection may need attention.'};}
}
