/* Complete statements only. Each short setup part commits with RPCs closed until final activation. */
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));

function statements(text){
 const result=[];let start=0,quote=null,dollar=null,line=false,block=0;
 for(let i=0;i<text.length;i++){
  const c=text[i],next=text[i+1];
  if(line){if(c==='\n')line=false;continue;}
  if(block){if(c==='/'&&next==='*'){block++;i++;}else if(c==='*'&&next==='/'){block--;i++;}continue;}
  if(dollar){if(text.startsWith(dollar,i)){i+=dollar.length-1;dollar=null;}continue;}
  if(quote){if(c===quote){if(next===quote)i++;else quote=null;}continue;}
  if(c==='-'&&next==='-'){line=true;i++;continue;}if(c==='/'&&next==='*'){block++;i++;continue;}
  if(c==="'"||c==='"'){quote=c;continue;}
  if(c==='$'){const match=text.slice(i).match(/^\$(?:[a-z_][a-z0-9_]*)?\$/i);if(match){dollar=match[0];i+=dollar.length-1;continue;}}
  if(c===';'){result.push(text.slice(start,i+1).trim());start=i+1;}
 }
 if(quote||dollar||block||text.slice(start).replace(/--[^\n]*/g,'').trim())throw Error('Setup contains an incomplete SQL statement.');
 return result.filter(s=>!/^begin;$/i.test(s.replace(/--[^\n]*/g,'').trim()));
}
const safe=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function prepareEventPulseSteps(){
 const source=await readFile(path.join(root,'supabase/migrations/20261201_event_pulse.sql'),'utf8');
 const boundary=source.indexOf('-- Revoke implicit PUBLIC function execution.');if(boundary<0)throw Error('Activation boundary missing.');
 const groups=[];let current='';
 for(const statement of statements(source.slice(0,boundary))){
  if(current&&(current.length+statement.length>3900||current.split('\n').length+statement.split('\n').length>57)){groups.push(current);current='';}
  current+=(current?'\n':'')+statement;
 }
 if(current)groups.push(current);
 const digest=createHash('sha256').update(source).digest('hex').slice(0,12),prefix=`20261201_event_pulse_steps_${digest}_part_`,total=groups.length+1;
 const tracker="create table if not exists public.quest_schema_migrations(version text primary key,applied_at timestamptz not null default now());\nrevoke all on public.quest_schema_migrations from public,anon,authenticated;\nalter table public.quest_schema_migrations enable row level security;";
 const close="do $guard$ declare fn record; tab record; begin\n for fn in select p.oid::regprocedure signature from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'quest_pulse_%' loop\n  execute format('revoke all on function %s from public,anon,authenticated',fn.signature);\n end loop;\n for tab in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('quest_pulse_events','quest_pulse_reviews','quest_pulse_proposals') loop\n  execute format('alter table public.%I enable row level security',tab.relname);\n  execute format('revoke all on public.%I from public,anon,authenticated',tab.relname);\n end loop;\nend $guard$;";
 const parts=groups.map((body,i)=>{
  const n=String(i+1).padStart(2,'0');return `-- EVENT PULSE PART ${n} OF ${total}. Run ALL of this part as postgres.\nrollback;\nreset role;\nbegin;\n${tracker}\n${body}\n${close}\ninsert into public.quest_schema_migrations(version) values('${prefix}${n}') on conflict do nothing;\ncommit;\nselect 'Event Pulse part ${n} of ${total} saved. Continue to the next part.' as result;\n-- END EVENT PULSE PART ${n} OF ${total}\n`;
 });
 const guard=`do $complete$ begin\n if (select count(*) from public.quest_schema_migrations where version in (${groups.map((_,i)=>`'${prefix}${String(i+1).padStart(2,'0')}'`).join(',')}))<>${groups.length} then\n  raise exception 'Run every preceding Event Pulse part before this final part.';\n end if;\nend $complete$;`;
 // The original activation, grants, version record and COMMIT stay together.
 const tableGrants=statements(source.slice(0,boundary)).filter(s=>/^grant select\b/i.test(s)).join('\n');
 if(!tableGrants.includes('on public.quest_pulse_reviews to authenticated'))throw Error('Safe table activation grants missing.');
 const final=source.slice(boundary).replace('-- END QUEST EVENT PULSE SETUP','');
 parts.push(`-- EVENT PULSE FINAL PART ${total} OF ${total}. Run ALL of this part as postgres.\nrollback;\nreset role;\nbegin;\n${guard}\n${tableGrants}\n${final}\n-- END EVENT PULSE PART ${total} OF ${total}\n`);
 if(parts.some(s=>s.split('\n').length>90||s.length>6500))throw Error('A setup part is too large for the short-copy flow.');
 return parts;
}

export async function writeEventPulseSteps(output){
 const parts=await prepareEventPulseSteps();await mkdir(output,{recursive:true});
 for(let i=0;i<parts.length;i++)await writeFile(path.join(output,`Part-${String(i+1).padStart(2,'0')}.sql`),parts[i]);
 const sections=parts.map((sql,i)=>`<section><h2>Part ${i+1} of ${parts.length}${i===parts.length-1?' · Activate':''}</h2><p>Copy this whole block into a new Supabase SQL query as <b>postgres</b>. Run parts in order.</p><button type="button">Copy complete part ${i+1}</button><p role="status"></p><textarea readonly aria-label="Complete SQL part ${i+1}">${safe(sql)}</textarea></section>`).join('\n');
 const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quest · Event Pulse setup</title><style>body{font:16px/1.6 system-ui;background:#0d1016;color:#ebe6f2;margin:0}main{max-width:900px;margin:auto;padding:28px 18px}section{border:1px solid #555066;border-radius:12px;padding:20px;margin:24px 0}button{background:#ffac68;border:0;padding:13px 20px;border-radius:8px;font-weight:700;cursor:pointer}textarea{box-sizing:border-box;width:100%;height:220px;background:#090c12;color:#efe9f5;padding:14px;font:12px/1.5 monospace;border:1px solid #555066}h1{line-height:1.2}p[role=status]{color:#ffd5a9}</style><main><h1>Quest · Event Pulse setup</h1><p>This contains ${parts.length} short, complete SQL parts. Open this downloaded page in Chrome or Edge. Each Copy button copies its entire part. In Supabase, use a new query, select <b>postgres</b>, paste, press <b>Ctrl+A inside the editor</b> and click <b>Run</b>.</p><p>Continue only when that part succeeds. The final part must return <b>Quest Event Pulse storage ready</b>. Earlier parts keep Event Pulse access closed until the final step. Existing saved work is preserved when a part is rerun. Copying a part does not install it.</p>${sections}</main><script>for(const section of document.querySelectorAll('section'))section.querySelector('button').onclick=async()=>{const field=section.querySelector('textarea'),status=section.querySelector('[role=status]');let copied=false;try{await navigator.clipboard.writeText(field.value);copied=true;}catch{}if(!copied){field.focus();field.select();try{copied=document.execCommand('copy');}catch{}}status.textContent=copied?'Complete part copied. Paste and run it in Supabase, then continue after success.':'Complete part selected. Press Ctrl+C to copy, then paste into Supabase.';};</script></html>`;
 await writeFile(path.join(output,'Start-Here.html'),html);
 await writeFile(path.join(output,'README.txt'),`Quest Event Pulse setup\n\nOpen Start-Here.html in a browser. Run all ${parts.length} numbered parts in order as postgres, using a new query for each part. The copy buttons include complete SQL function definitions and closing delimiters.\n\nIf a part fails, stop and resolve it before continuing. It is safe to rerun a part. The final part activates access only after every preceding part is recorded, and must return: Quest Event Pulse storage ready.\n\nNo project access grants are changed. This package has been tested locally; it does not confirm installation on the live project.\n`);
 return parts;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const output=path.resolve(process.argv[2]||path.join(root,'test-results/Event-Pulse-Short-Setup'));
 const parts=await writeEventPulseSteps(output);console.log(`Wrote ${parts.length} complete setup parts to ${output}. Largest: ${Math.max(...parts.map(s=>s.length))} characters / ${Math.max(...parts.map(s=>s.split('\n').length))} lines.`);
}
