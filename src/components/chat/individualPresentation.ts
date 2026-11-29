import type {OperationData} from '@/lib/individual/operation';
export type OperationRow={key:string;id:string;date:string;label:string;amount:number;status:string;type:'revenue'|'expense'|'fuel';liters?:number;km?:number|null};
export const money=(value:number)=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const displayDate=(value:string)=>new Date(value.length===10?`${value}T12:00:00-03:00`:value).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
export const settlementLabel=(status:string,income=false)=>status==='settled'?(income?'Recebida':'Paga'):status==='pending'?'Pendente':'Baixa não informada';
export function presentation(data:OperationData){
 const revenues:OperationRow[]=data.revenues.map(r=>({...r,key:`revenue:${r.id}`,type:'revenue'}));
 const expenses:OperationRow[]=data.expenses.map(r=>({...r,key:`expense:${r.id}`,type:'expense'}));
 const fuel:OperationRow[]=data.fuel.map(r=>({...r,key:`fuel:${r.id}`,type:'fuel',label:'Abastecimento registrado',status:'recorded'}));
 const rows=[...revenues,...expenses].sort((a,b)=>b.date.localeCompare(a.date));
 const complete=data.revenueCount===revenues.length&&data.expenseCount===expenses.length;
 const weeks=Array.from({length:4},(_,i)=>{const subset=rows.filter(r=>Math.min(3,Math.floor((Number(r.date.slice(8,10))-1)/7))===i);return {revenue:subset.filter(r=>r.type==='revenue').reduce((a,r)=>a+Math.round(r.amount*100),0)/100,expense:subset.filter(r=>r.type==='expense').reduce((a,r)=>a+Math.round(r.amount*100),0)/100}});
 return {revenues,expenses,fuel,rows,complete,weeks,liters:Math.round(fuel.reduce((a,r)=>a+(r.liters??0),0)*1000)/1000,fuelAmount:fuel.reduce((a,r)=>a+Math.round(r.amount*100),0)/100,fuelLimited:fuel.length>=100};
}
export function calendarDay(value:string){const parts=new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));return `${parts.find(p=>p.type==='year')?.value}-${parts.find(p=>p.type==='month')?.value}-${parts.find(p=>p.type==='day')?.value}`;}
