'use client';
import {useState} from 'react';
import {AvisoFotoNaoGuardada,AvisoSimulacao,FotoSimulada} from './FotoSimulada';

const field='w-full rounded-lg border border-border bg-background p-2 text-foreground';
/** Motorista: nome e telefone; pela foto da CNH lê nome e validade (simulado). A CNH não traz telefone. A foto não é guardada. */
export function MotoristaForm({onSave,onAviso}:{onSave:(m:{nome:string;telefone:string;validadeCnh?:string})=>boolean;onAviso:(nome:string,validade:string)=>void}){
 const [d,setD]=useState({nome:'',telefone:'',validade:''}),[lido,setLido]=useState(false),[pergunta,setPergunta]=useState<{nome:string;validade:string}|null>(null);
 return <div className="space-y-3">
  {pergunta&&<div className="space-y-2 rounded-lg border-2 border-[#176fa6] p-3 text-sm"><p className="font-semibold">A CNH de {pergunta.nome} vence em {pergunta.validade.split('-').reverse().join('/')}. Deseja receber aviso antes do vencimento? O aviso vai para o motorista e para o gestor.</p><div className="flex gap-2"><button className="rounded-lg bg-[#176fa6] px-3 py-2 text-white" onClick={()=>{onAviso(pergunta.nome,pergunta.validade);setPergunta(null);}}>Sim, quero aviso</button><button className="rounded-lg border border-border px-3 py-2" onClick={()=>setPergunta(null)}>Não</button></div></div>}
  <div className="flex flex-wrap items-center gap-3"><FotoSimulada label="Ler nome e validade pela foto da CNH" onLido={()=>{setD(o=>({...o,nome:'Carlos Exemplo',validade:'2028-03-10'}));setLido(true);}}/><span className="text-xs text-muted-foreground">O telefone é sempre digitado (a CNH não tem telefone).</span></div>
  {lido&&<><AvisoSimulacao texto="a CNH “leu” o nome Carlos Exemplo e a validade 10/03/2028 (dados de exemplo)."/><AvisoFotoNaoGuardada/></>}
  <form className="grid gap-3 md:grid-cols-4" onSubmit={e=>{e.preventDefault();if(onSave({nome:d.nome.trim(),telefone:d.telefone.trim(),...(d.validade?{validadeCnh:d.validade}:{})})){if(d.validade)setPergunta({nome:d.nome.trim(),validade:d.validade});setD({nome:'',telefone:'',validade:''});setLido(false);}}}>
   <label className="block text-sm">Nome<input className={field} required minLength={2} value={d.nome} onChange={e=>setD({...d,nome:e.target.value})}/></label>
   <label className="block text-sm">Telefone com DDD<input className={field} required value={d.telefone} onChange={e=>setD({...d,telefone:e.target.value})}/></label>
   <label className="block text-sm">Validade da CNH (opcional)<input className={field} type="date" value={d.validade} onChange={e=>setD({...d,validade:e.target.value})}/></label>
   <button className="self-end rounded-lg border border-border px-3 py-2 text-sm">{lido?'Confirmar e cadastrar':'Cadastrar motorista'}</button>
  </form>
 </div>;
}
