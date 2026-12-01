import {createCalendarBookingsService} from '../server/calendar-bookings-core.mjs';
import {readAssistantConfig} from '../server/assistant-config.mjs';
const service=createCalendarBookingsService({getConfig:readAssistantConfig});
export default async function handler(req,res){
 let result;try{result=await service({method:req.method,authorization:req.headers.authorization,origin:req.headers.origin,query:req.query||{},body:req.body||{}});}catch{result={status:503,headers:{'Cache-Control':'no-store','Content-Type':'application/json'},body:{message:'Calendar bookings are unavailable. Please retry.'}};}
 for(const [key,value] of Object.entries(result.headers))res.setHeader(key,value);res.statusCode=result.status;res.end(JSON.stringify(result.body));
}
