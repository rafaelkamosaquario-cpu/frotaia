'use client';
import {useState} from 'react';
import {medidasComuns,vidas,recapado,type DetalhePneu} from '@/lib/pneuIa/cadastro';

const field='w-full rounded-lg border border-border bg-background p-2 text-foreground';
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
export type NovoPneu={marca:string;modelo:string;medida:string;data:string;sulco:number;pneus:{fire:string;dot:string;serial:string}[];detalhe:DetalhePneu};

/** Cadastro de pneus do Pneu IA: marca, modelo, desenho, medida, condição, vida, data do registro e sulco. Banda só para recapado. */
export function PneuForm({onSave}:{onSave:(p:NovoPneu)=>boolean}){
 const [vida,setVida]=useState(vidas[0]),[medida,setMedida]=useState(medidasComuns[0]),[quantidade,setQuantidade]=useState(1);
 const vazio={fire:'',dot:'',serial:''};
 const [feitos,setFeitos]=useState<{fire:string;dot:string;serial:string}[]>([]),[cur,setCur]=useState(vazio),[erro,setErro]=useState('');
 const atual=feitos.length+1;
 const rec=recapado(vida);
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),str=(k:string)=>String(f.get(k)||'').trim();
  const item={fire:cur.fire.trim(),dot:cur.dot.trim(),serial:cur.serial.trim()};const chave=(t:typeof item)=>(t.dot+'|'+t.serial).toUpperCase();
  if(feitos.some(t=>chave(t)===chave(item))){setErro(`DOT ${item.dot} com série ${item.serial} já foi informado neste lote.`);return;}setErro('');
  const lista=[...feitos,item];if(lista.length<quantidade){setFeitos(lista);setCur(vazio);return;}
  const detalhe:DetalhePneu={condicao:str('condicao')==='Em uso'?'Em uso':'Novo',vida,desenho:str('desenho'),...(rec?{bandaMarca:str('bandaMarca'),bandaDesenho:str('bandaDesenho'),sulcoBanda:str('sulcoBanda')===''?null:Number(str('sulcoBanda'))}:{})};
  if(onSave({marca:str('marca'),modelo:str('modelo'),medida:medida==='outra'?str('medidaOutra'):medida,data:str('data'),sulco:Number(str('sulco')),pneus:lista,detalhe})){e.currentTarget.reset();setVida(vidas[0]);setMedida(medidasComuns[0]);setQuantidade(1);setFeitos([]);setCur(vazio);}}}>
  <div className="grid gap-3 md:grid-cols-3">
   <label className="block text-sm">Marca<input className={field} name="marca" required maxLength={60}/></label>
   <label className="block text-sm">Modelo<input className={field} name="modelo" required maxLength={80}/></label>
   <label className="block text-sm">Desenho<input className={field} name="desenho" maxLength={80}/></label>
   <label className="block text-sm">Medida<select className={field} value={medida} onChange={e=>setMedida(e.target.value)}>{medidasComuns.map(x=><option key={x}>{x}</option>)}<option value="outra">Outra medida…</option></select></label>
   {medida==='outra'&&<label className="block text-sm">Qual medida?<input className={field} name="medidaOutra" required maxLength={60}/></label>}
   <label className="block text-sm">Condição<select className={field} name="condicao"><option>Novo</option><option>Em uso</option></select></label>
   <label className="block text-sm">Vida do pneu<select className={field} value={vida} onChange={e=>setVida(e.target.value)}>{vidas.map(x=><option key={x}>{x}</option>)}</select></label>
   <label className="block text-sm">Data do registro<input className={field} name="data" type="date" required defaultValue={today()}/></label>
   <label className="block text-sm">Altura do sulco (mm)<input className={field} name="sulco" type="number" step="0.1" min="0" max="50" required/></label>
   <label className="block text-sm">Quantidade de pneus iguais<select className={field} value={quantidade} onChange={e=>{setQuantidade(Number(e.target.value));setFeitos([]);setCur(vazio);}}>{Array.from({length:20},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?"pneu":"pneus"}</option>)}</select></label>
  </div>
  <div className="space-y-2 rounded-lg border border-border p-3"><p className="text-sm font-semibold">{quantidade>1?`Pneu ${atual} de ${quantidade}`:'Identificação do pneu'}</p><p className="text-xs text-muted-foreground">DOT e série são obrigatórios e não podem se repetir. Número de fogo é opcional.{quantidade>1?' Os outros dados acima valem para todos os pneus deste lote.':''}</p>
   <div className="grid gap-2 md:grid-cols-3"><label className="block text-sm">DOT<input className={field} required maxLength={30} value={cur.dot} onChange={e=>setCur({...cur,dot:e.target.value})}/></label><label className="block text-sm">Série<input className={field} required maxLength={80} value={cur.serial} onChange={e=>setCur({...cur,serial:e.target.value})}/></label><label className="block text-sm">Nº de fogo (opcional)<input className={field} maxLength={30} value={cur.fire} onChange={e=>setCur({...cur,fire:e.target.value})}/></label></div>
   {feitos.length>0&&<ul className="text-xs text-muted-foreground">{feitos.map((t,i)=><li key={i}>Pneu {i+1}: DOT {t.dot} · série {t.serial}{t.fire?` · fogo ${t.fire}`:''}</li>)}</ul>}
   {erro&&<p role="alert" className="text-sm text-red-600">{erro}</p>}
  </div>
  {rec&&<fieldset className="rounded-lg border border-border p-3"><legend className="px-1 text-sm font-semibold">Banda de rodagem (recapado)</legend><div className="grid gap-3 md:grid-cols-3">
   <label className="block text-sm">Banda (marca)<input className={field} name="bandaMarca" required maxLength={60}/></label>
   <label className="block text-sm">Desenho da banda<input className={field} name="bandaDesenho" maxLength={80}/></label>
   <label className="block text-sm">Altura do sulco da banda (mm)<input className={field} name="sulcoBanda" type="number" step="0.1" min="0" max="50"/></label>
  </div></fieldset>}
  <button className="rounded-lg bg-[#176fa6] px-4 py-2 text-sm font-semibold text-white">{atual<quantidade?`Salvar pneu ${atual} de ${quantidade} e seguir`:quantidade>1?`Cadastrar os ${quantidade} pneus`:'Cadastrar pneu'}</button>
 </form>;
}
