'use client';
import {useState} from 'react';
import {configurationCatalog} from '@/lib/frota/vehicleConfigurations';
import type {Vehicle} from '@/lib/frota/tireInventory';
import {marcasCaminhao,marcasImplemento,medidasComuns,tiposImplemento} from '@/lib/pneuIa/cadastro';
import {AvisoFotoNaoGuardada,AvisoSimulacao,FotoSimulada} from './FotoSimulada';

const field='w-full rounded-lg border border-border bg-background p-2 text-foreground';
export type TipoVeiculo='cavalo'|'caminhao'|'semirreboque';
const tipos:{id:TipoVeiculo;label:string}[]=[{id:'cavalo',label:'Cavalo mecânico (quinta roda)'},{id:'caminhao',label:'Caminhão (chassi · truck, não atrela)'},{id:'semirreboque',label:'Semirreboque'}];
const configuracoes=(t:TipoVeiculo)=>Object.entries(configurationCatalog).filter(([id,c])=>t==='semirreboque'?c.kind==='semirreboque'||id.startsWith('semi-'):c.kind===t);

/** Cadastro de veículo: placa, KM atual, marca, modelo, tipo, configuração e medida. Pode começar pela foto do documento (leitura simulada; a foto não é guardada). */
export function VeiculoForm({onSave,onLembrete}:{onSave:(v:Vehicle,km:number|null,medida:string)=>boolean;onLembrete:(placa:string,vencimento:string)=>void}){
 const [tipo,setTipo]=useState<TipoVeiculo>('cavalo'),[config,setConfig]=useState('cavalo-6x2'),[medida,setMedida]=useState(medidasComuns[0]);
 const [d,setD]=useState({plate:'',brand:'',model:''}),[lido,setLido]=useState(false),[pergunta,setPergunta]=useState<{placa:string;vencimento:string}|null>(null);
 const opcoes=configuracoes(tipo);
 return <div className="space-y-3">
  {pergunta&&<div className="space-y-2 rounded-lg border-2 border-[#176fa6] p-3 text-sm"><p className="font-semibold">Deseja receber lembrete quando vencer o documento do {pergunta.placa}? (vence em {pergunta.vencimento.split('-').reverse().join('/')})</p><div className="flex gap-2"><button className="rounded-lg bg-[#176fa6] px-3 py-2 text-white" onClick={()=>{onLembrete(pergunta.placa,pergunta.vencimento);setPergunta(null);}}>Sim, quero lembrete</button><button className="rounded-lg border border-border px-3 py-2" onClick={()=>setPergunta(null)}>Não</button></div></div>}
  <div className="flex flex-wrap items-center gap-3"><FotoSimulada label="Cadastrar por foto do documento" onLido={()=>{setD({plate:'ABC1D23',brand:'Volvo',model:'FH 540'});setLido(true);}}/><span className="text-xs text-muted-foreground">Ou preencha os campos abaixo.</span></div>
  {lido&&<><AvisoSimulacao texto="o documento “leu” placa ABC1D23, marca Volvo e modelo FH 540 (dados de exemplo)."/><AvisoFotoNaoGuardada/></>}
  <form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),str=(k:string)=>String(f.get(k)||'').trim();const c=configurationCatalog[config];if(!c)return;const vehicle:Vehicle={id:crypto.randomUUID(),plate:d.plate.trim(),model:[d.brand.trim(),d.model.trim()].filter(Boolean).join(' · '),layout:'personalizado',configuration:structuredClone(c),spares:null};const m=medida==='outra'?str('medidaOutra'):medida;if(onSave(vehicle,tipo==='semirreboque'?null:Number(str('km')),m)){if(lido)setPergunta({placa:vehicle.plate.toUpperCase(),vencimento:`${new Date().getFullYear()+1}-09-30`});e.currentTarget.reset();setD({plate:'',brand:'',model:''});setLido(false);}}}>
   <div className="grid gap-3 md:grid-cols-2">
    <label className="block text-sm">Placa<input className={field} required minLength={7} maxLength={12} value={d.plate} onChange={e=>setD({...d,plate:e.target.value})}/></label>
    {tipo!=='semirreboque'?<label className="block text-sm">KM atual<input className={field} name="km" type="number" min="0" max="10000000" required/></label>:<p className="self-end text-sm text-muted-foreground">Semirreboque não tem KM: usa o do cavalo quando atrelado.</p>}
    <label className="block text-sm">Marca<input className={field} required maxLength={60} list="pneu-ia-marcas" placeholder="Escolha ou digite outra" value={d.brand} onChange={e=>setD({...d,brand:e.target.value})}/><datalist id="pneu-ia-marcas">{(tipo==='semirreboque'?marcasImplemento:marcasCaminhao).map(x=><option key={x} value={x}/>)}</datalist></label>
    <label className="block text-sm">Modelo<input className={field} required maxLength={90} list={tipo==='semirreboque'?'pneu-ia-modelos':undefined} placeholder={tipo==='semirreboque'?'Carreta LS, rodotrem… ou digite outro':'Ex.: FH 540'} value={d.model} onChange={e=>setD({...d,model:e.target.value})}/>{tipo==='semirreboque'&&<datalist id="pneu-ia-modelos">{tiposImplemento.map(x=><option key={x} value={x}/>)}</datalist>}</label>
    <label className="block text-sm">Tipo de veículo<select className={field} value={tipo} onChange={e=>{const t=e.target.value as TipoVeiculo;setTipo(t);setConfig(configuracoes(t)[0][0]);}}>{tipos.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
    <label className="block text-sm">Configuração<select className={field} value={config} onChange={e=>setConfig(e.target.value)}>{opcoes.map(([id,c])=><option key={id} value={id}>{c.label.replace(/^[^·]+· /,'')}</option>)}</select></label>
    <label className="block text-sm">Medida do pneu<select className={field} value={medida} onChange={e=>setMedida(e.target.value)}>{medidasComuns.map(x=><option key={x}>{x}</option>)}<option value="outra">Outra medida…</option></select></label>
    {medida==='outra'&&<label className="block text-sm">Qual medida?<input className={field} name="medidaOutra" required maxLength={60}/></label>}
   </div>
   <button className="rounded-lg bg-[#176fa6] px-4 py-2 text-sm font-semibold text-white">{lido?'Confirmar e cadastrar veículo':'Cadastrar veículo'}</button>
  </form>
 </div>;
}
