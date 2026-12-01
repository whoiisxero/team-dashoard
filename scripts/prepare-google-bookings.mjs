import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
export async function writeGoogleBookingsSetup(root,output){
 const sql='rollback;\nreset role;\n'+await readFile(path.join(root,'supabase/migrations/20261201_google_bookings.sql'),'utf8');
 const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const origin='https://team-dashoard-kvdd.vercel.app';
 const template=await readFile(path.join(root,'scripts/google-booking-setup.html'),'utf8');
 const html=template.replaceAll('__APP_ORIGIN__',origin).replaceAll('__GOOGLE_REDIRECT__',origin+'/google-booking-callback.html').replaceAll('__SQL_BYTES__',String(Buffer.byteLength(sql))).replace('__COMPLETE_SQL__',()=>escape(sql));
 await mkdir(path.join(output,'setup'),{recursive:true});await writeFile(path.join(output,'setup/google-bookings.sql'),sql);await writeFile(path.join(output,'setup/google-bookings.html'),html);return html;
}
