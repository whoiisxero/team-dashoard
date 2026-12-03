import {createPushService} from '../server/push-core.mjs';
import {readAssistantConfig} from '../server/assistant-config.mjs';
const service=createPushService({getConfig:readAssistantConfig});
export default async function handler(req,res){
 const response=await service({method:req.method,authorization:req.headers.authorization,origin:req.headers.origin,body:req.body});
 for(const [key,value] of Object.entries(response.headers))res.setHeader(key,value);res.statusCode=response.status;res.end(JSON.stringify(response.body));
}
