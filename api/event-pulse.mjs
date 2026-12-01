import {createEventPulseService} from '../server/event-pulse-core.mjs';
import {readAssistantConfig} from '../server/assistant-config.mjs';
const service=createEventPulseService({getConfig:readAssistantConfig});
export default async function handler(req,res){
 let result;try{result=await service({method:req.method,authorization:req.headers.authorization,query:req.query||{},body:req.body||{}});}
 catch{result={status:503,headers:{'Cache-Control':'no-store','Content-Type':'application/json'},body:{code:'event_pulse_unavailable',message:'Event Pulse is unavailable. Please retry.'}};}
 for(const [key,value] of Object.entries(result.headers))res.setHeader(key,value);
 res.statusCode=result.status;res.end(JSON.stringify(result.body));
}
