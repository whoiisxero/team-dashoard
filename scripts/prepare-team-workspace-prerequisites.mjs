import {readFile} from 'node:fs/promises';

// Install absent foundations before enrollment. Preserve installed services and
// restore the current studio/private-Fragile permission guards in that order.
const steps=[
 ['20261021_daily_workflow',"to_regclass('public.quest_schema_migrations') is null or to_regclass('public.notification_preferences') is null or to_regprocedure('public.quest_valid_timezone(text)') is null"],
 ['20261026_project_edit_access',"to_regprocedure('public.can_edit_project(uuid)') is null or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='member_access' and column_name='editable_project_ids')"],
 ['20261028_personal_workspaces',"to_regclass('public.personal_profiles') is null or to_regclass('public.personal_notes') is null or to_regprocedure('public.has_personal_workspace()') is null or to_regprocedure('public.quest_make_personal_workspace(uuid)') is null or to_regprocedure('public.quest_save_personal_note(uuid,text,text,text,text,boolean,text,timestamp without time zone,timestamp without time zone,text,integer)') is null"],
 // Restore calendar reminder policies after any private-workspace repair.
 ['20261028_personal_calendar',null],
 ['20261030_private_quotes',"to_regclass('public.personal_quotes') is null or to_regprocedure('public.quest_save_quote(uuid,jsonb,integer)') is null"],
 ['20261105_direct_chats',null],
 ['20261106_studio_only_members',null],
 ['20261112_private_fragile_sharing',null],
 ['20261201_google_bookings',"to_regclass('public.personal_google_connections') is null or to_regclass('public.personal_booking_requests') is null or to_regprocedure('public.quest_booking_access()') is null"]
];
export async function prepareTeamWorkspacePrerequisites(){
 const sources=await Promise.all(steps.map(async([version,condition])=>({version,condition,source:(await readFile(new URL('../supabase/migrations/'+version+'.sql',import.meta.url),'utf8')).replace(/^(?:begin;|commit;)\s*$/gm,'')})));
 return sources.map(({version,condition,source})=>{
  if(!condition)return '\n-- '+version+'\n'+source+'\n';
  const block='$ensure_'+version+'$',body='$migration_'+version+'$';
  if(source.includes(block)||source.includes(body))throw Error('Unexpected migration delimiter.');
  return `\n-- Install ${version} only when its required objects are absent.\ndo ${block}\nbegin\n if ${condition} then\n  execute ${body}\n${source}\n${body};\n end if;\nend ${block};\n`;
 }).join('');
}
