import {NextResponse} from 'next/server';
import {z} from 'zod';
import {tireCaseAccess} from '@/services/supabase/tireCaseAccess';
import {createAdminClient} from '@/lib/supabase/admin';
import {sameOrigin} from '@/lib/frota/consultancy';
import {applyMonitorAction,monitorActionSchema} from '@/lib/frota/tireMonitoring';
import {caseMonitor,inventoryMonitor,putMonitoring} from '@/lib/frota/tireMonitoringRecords';
import type {TireCaseRow} from '@/lib/frota/tireCases';
import type {InventoryRow} from '@/lib/frota/tireInventory';
export const dynamic='force-dynamic';
const schema=z.object({kind:z.enum(['case','inventory']),id:z.string().uuid(),vehicleId:z.string().uuid().optional(),version:z.number().int().positive(),action:monitorActionSchema}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(!sameOrigin(request))return reply({error:'Origem inválida.'},403);
 const access=await tireCaseAccess();if(!access)return reply({error:'Área privada.'},403);
 const raw=await request.text();if(raw.length>100000)return reply({error:'Registro muito grande.'},413);
 let b;try{b=schema.parse(JSON.parse(raw));}catch{return reply({error:'Confira os campos informados.'},400);}
 const table=b.kind==='case'?'consultant_tire_cases':'consultant_tire_inventory';const db=createAdminClient();
 const {data,error}=await db.from(table).select('*').eq('id',b.id).eq('company_id',access.company.id).eq('actor_id',access.userId).maybeSingle();
 if(error)return reply({error:'Consulta indisponível.'},503);if(!data)return reply({error:'Registro não encontrado.'},404);if(data.version!==b.version)return reply({error:'Registro alterado em outra aba. Atualize a lista antes de salvar.'},409);
 let next;try{const vehicle=b.kind==='case'?caseMonitor(data as TireCaseRow):inventoryMonitor(data as InventoryRow,b.vehicleId??'');const m=applyMonitorAction(vehicle,b.action);const photos=b.action.type==='event'?b.action.event.photos:b.action.type==='installation'?b.action.installation.photos:[];
 // Every submitted photo must exist inside this exact private record's prefix.
 const prefix=`${access.company.id}/${access.userId}/${b.kind==='case'?b.id:'inventory/'+b.id+'/'+b.vehicleId}`;
 for(const photo of photos){const {data:files,error:photoError}=await db.storage.from('consultant-tire-evidence').list(prefix,{search:photo.id,limit:2});if(photoError||!files?.some(f=>f.name===photo.id))return reply({error:'Foto não pertence a este veículo ou não foi salva.'},400);}
 next=putMonitoring(data as TireCaseRow|InventoryRow,b.vehicleId,m);
 }catch(e){return reply({error:e instanceof Error?e.message:'Dados inválidos.'},400);}
 const meta={version:b.version+1,updated_at:new Date().toISOString()};
 const write=b.kind==='case'?db.from('consultant_tire_cases').update({...meta,data:(next as TireCaseRow).data}):db.from('consultant_tire_inventory').update({...meta,data:(next as InventoryRow).data});
 const {data:saved,error:writeError}=await write.eq('id',b.id).eq('company_id',access.company.id).eq('actor_id',access.userId).eq('version',b.version).select().maybeSingle();
 if(writeError)return reply({error:'Não foi possível salvar.'},503);if(!saved)return reply({error:'Outra aba salvou este cadastro. Atualize antes de continuar.'},409);return reply({row:saved});
}
