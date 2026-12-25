'use client';
import {useState} from 'react';
import {configurationCatalog} from '@/lib/frota/vehicleConfigurations';
import type {Vehicle} from '@/lib/frota/tireInventory';
import {marcasCaminhao,marcasImplemento,medidasComuns,tiposImplemento} from '@/lib/pneuIa/cadastro';

const field='w-full rounded-lg border border-border bg-background p-2 text-foreground';
export type TipoVeiculo='cavalo'|'caminhao'|'semirreboque';
const tipos:{id:TipoVeiculo;label:string}[]=[{id:'cavalo',label:'Cavalo mecânico (quinta roda)'},{id:'caminhao',label:'Caminhão (chassi · truck, não atrela)'},{id:'semirreboque',label:'Semirreboque'}];
const configuracoes=(t:TipoVeiculo)=>Object.entries(configurationCatalog).filter(([id,c])=>t==='semirreboque'?c.kind==='semirreboque'||id.startsWith('semi-'):c.kind===t);

/** Cadastro de veículo do Pneu IA: placa, KM atual, marca, modelo, tipo de veículo, configuração e medida do pneu. Eixos e posições ficam no Mapeamento. */
export function VeiculoForm({onSave}:{onSave:(v:Vehicle,km:number|null,medida:string)=>boolean}){
 const [tipo,setTipo]=useState<TipoVeiculo>('cavalo'),[config,setConfig]=useState('cavalo-6x2'),[medida,setMedida]=useState(medidasComuns[0]);
 const opcoes=configuracoes(tipo);
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),str=(k:string)=>String(f.get(k)||'').trim();const c=configurationCatalog[config];if(!c)return;const vehicle:Vehicle={id:crypto.randomUUID(),plate:str('plate'),model:[str('brand'),str('model')].filter(Boolean).join(' · '),layout:'personalizado',configuration:structuredClone(c),spares:null};const m=medida==='outra'?str('medidaOutra'):medida;if(onSave(vehicle,tipo==='semirreboque'?null:Number(str('km')),m))e.currentTarget.reset();}}>
  <div className="grid gap-3 md:grid-cols-2">
   <label className="block text-sm">Placa<input className={field} name="plate" required minLength={7} maxLength={12}/></label>
   {tipo!=='semirreboque'?<label className="block text-sm">KM atual<input className={field} name="km" type="number" min="0" max="10000000" required/></label>:<p className="self-end text-sm text-muted-foreground">Semirreboque não tem KM: usa o do cavalo quando atrelado.</p>}
   <label className="block text-sm">Marca<input className={field} name="brand" required maxLength={60} list="pneu-ia-marcas" placeholder="Escolha ou digite outra"/><datalist id="pneu-ia-marcas">{(tipo==='semirreboque'?marcasImplemento:marcasCaminhao).map(x=><option key={x} value={x}/>)}</datalist></label>
   <label className="block text-sm">Modelo<input className={field} name="model" required maxLength={90} list={tipo==='semirreboque'?'pneu-ia-modelos':undefined} placeholder={tipo==='semirreboque'?'Carreta LS, rodotrem… ou digite outro':'Ex.: FH 540'}/>{tipo==='semirreboque'&&<datalist id="pneu-ia-modelos">{tiposImplemento.map(x=><option key={x} value={x}/>)}</datalist>}</label>
   <label className="block text-sm">Tipo de veículo<select className={field} value={tipo} onChange={e=>{const t=e.target.value as TipoVeiculo;setTipo(t);setConfig(configuracoes(t)[0][0]);}}>{tipos.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
   <label className="block text-sm">Configuração<select className={field} value={config} onChange={e=>setConfig(e.target.value)}>{opcoes.map(([id,c])=><option key={id} value={id}>{c.label.replace(/^[^·]+· /,'')}</option>)}</select></label>
   <label className="block text-sm">Medida do pneu<select className={field} value={medida} onChange={e=>setMedida(e.target.value)}>{medidasComuns.map(x=><option key={x}>{x}</option>)}<option value="outra">Outra medida…</option></select></label>
   {medida==='outra'&&<label className="block text-sm">Qual medida?<input className={field} name="medidaOutra" required maxLength={60}/></label>}
  </div>
  <button className="rounded-lg bg-[#176fa6] px-4 py-2 text-sm font-semibold text-white">Cadastrar veículo</button>
 </form>;
}
