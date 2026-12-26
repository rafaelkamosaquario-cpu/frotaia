'use client';
import {useState} from 'react';
import {condicoes,medidasComuns,vidas,recapado,type DetalhePneu} from '@/lib/pneuIa/cadastro';
import {AvisoSimulacao,FotoSimulada} from './FotoSimulada';

const field='w-full rounded-lg border border-border bg-background p-2 text-foreground';
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
export type NovoPneu={marca:string;modelo:string;medida:string;data:string;sulco:number;pneus:{fire:string;dot:string;serial:string}[];detalhe:DetalhePneu};
type Campos={marca:string;modelo:string;desenho:string;medida:string;medidaOutra:string;condicao:string;vida:string;data:string;sulco:string;bandaMarca:string;bandaDesenho:string;sulcoBanda:string};
const inicial=():Campos=>({marca:'',modelo:'',desenho:'',medida:medidasComuns[0],medidaOutra:'',condicao:'Novo',vida:vidas[0],data:today(),sulco:'',bandaMarca:'',bandaDesenho:'',sulcoBanda:''});
/** Perguntas que a IA faz, uma por vez, depois da foto (o que a foto não conseguiu ler). */
const perguntas:{campo:keyof Campos;texto:string;tipo:'texto'|'numero'|'condicao'|'vida'}[]=[
 {campo:'desenho',texto:'Qual o desenho do pneu? (ex.: liso, borrachudo)',tipo:'texto'},
 {campo:'condicao',texto:'Qual a condição do pneu?',tipo:'condicao'},
 {campo:'vida',texto:'Qual a vida do pneu?',tipo:'vida'},
 {campo:'sulco',texto:'Qual a altura do sulco, em mm?',tipo:'numero'},
];

/** Cadastro de pneus do Pneu IA. Digitado ou por foto (leitura simulada na prévia, com perguntas uma a uma). */
export function PneuForm({onSave}:{onSave:(p:NovoPneu)=>boolean}){
 const [v,setV]=useState<Campos>(inicial),[quantidade,setQuantidade]=useState(1);
 const vazio={fire:'',dot:'',serial:''};
 const [feitos,setFeitos]=useState<{fire:string;dot:string;serial:string}[]>([]),[cur,setCur]=useState(vazio),[erro,setErro]=useState('');
 const [guia,setGuia]=useState<number|null>(null),[lidoPorFoto,setLidoPorFoto]=useState(''),[foto,setFoto]=useState('');
 const set=(k:keyof Campos,x:string)=>setV(o=>{const n={...o,[k]:x};if(k==='condicao'&&x.startsWith('Recapado')&&n.vida===vidas[0])n.vida=vidas[1];if(k==='condicao'&&!x.startsWith('Recapado')&&recapado(n.vida))n.vida=vidas[0];return n;});
 const atual=feitos.length+1,rec=recapado(v.vida)||v.condicao.startsWith('Recapado');
 function limpar(){setV(inicial());setQuantidade(1);setFeitos([]);setCur(vazio);setGuia(null);setLidoPorFoto('');setFoto('');}
 const p=guia!==null?perguntas[guia]:null;
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(guia!==null)return;
  const item={fire:cur.fire.trim(),dot:cur.dot.trim(),serial:cur.serial.trim()};const chave=(t:typeof item)=>(t.dot+'|'+t.serial).toUpperCase();
  if(feitos.some(t=>chave(t)===chave(item))){setErro(`DOT ${item.dot} com série ${item.serial} já foi informado neste lote.`);return;}setErro('');
  const lista=[...feitos,item];if(lista.length<quantidade){setFeitos(lista);setCur(vazio);return;}
  const detalhe:DetalhePneu={condicao:(condicoes as readonly string[]).includes(v.condicao)?v.condicao as DetalhePneu['condicao']:'Novo',vida:v.vida,desenho:v.desenho.trim(),...(foto?{fotoPneu:foto}:{}),...(rec?{bandaMarca:v.bandaMarca.trim(),bandaDesenho:v.bandaDesenho.trim(),sulcoBanda:v.sulcoBanda===''?null:Number(v.sulcoBanda)}:{})};
  if(onSave({marca:v.marca.trim(),modelo:v.modelo.trim(),medida:v.medida==='outra'?v.medidaOutra.trim():v.medida,data:v.data,sulco:Number(v.sulco),pneus:lista,detalhe}))limpar();}}>
  <div className="flex flex-wrap items-center gap-3"><FotoSimulada label="Cadastrar por foto do pneu" onLido={nome=>{setV(o=>({...o,marca:'Michelin',modelo:'X Multi Z',medida:'295/80 R22,5',desenho:'',sulco:''}));setLidoPorFoto(nome);setFoto(nome);setGuia(0);}}/><span className="text-xs text-muted-foreground">Ou preencha os campos abaixo.</span></div>
  {lidoPorFoto&&<><AvisoSimulacao texto="a foto “leu” marca Michelin, modelo X Multi Z e medida 295/80 R22,5 (dados de exemplo)."/><p className="text-xs text-muted-foreground">A foto do pneu fica registrada junto com o pneu ({foto}).</p></>}
  {p&&<div className="space-y-2 rounded-lg border-2 border-[#176fa6] p-3"><p className="text-sm font-semibold">Pneu IA pergunta ({guia!+1} de {perguntas.length}): {p.texto}</p>
   {p.tipo==='condicao'?<select className={field} value={v.condicao} onChange={e=>set('condicao',e.target.value)}>{condicoes.map(x=><option key={x}>{x}</option>)}</select>
   :p.tipo==='vida'?<select className={field} value={v.vida} onChange={e=>set('vida',e.target.value)}>{vidas.map(x=><option key={x}>{x}</option>)}</select>
   :<input className={field} type={p.tipo==='numero'?'number':'text'} step="0.1" value={v[p.campo]} onChange={e=>set(p.campo,e.target.value)} autoFocus/>}
   <div className="flex gap-2"><button type="button" className="rounded-lg bg-[#176fa6] px-3 py-2 text-sm text-white" onClick={()=>setGuia(guia!+1<perguntas.length?guia!+1:null)}>{guia!+1<perguntas.length?'Próxima pergunta':'Terminar e conferir'}</button><button type="button" className="rounded-lg border border-border px-3 py-2 text-sm" onClick={()=>setGuia(null)}>Preencher direto no formulário</button></div>
  </div>}
  <div className="grid gap-3 md:grid-cols-3">
   <label className="block text-sm">Marca<input className={field} required maxLength={60} value={v.marca} onChange={e=>set('marca',e.target.value)}/></label>
   <label className="block text-sm">Modelo<input className={field} required maxLength={80} value={v.modelo} onChange={e=>set('modelo',e.target.value)}/></label>
   <label className="block text-sm">Desenho<input className={field} maxLength={80} value={v.desenho} onChange={e=>set('desenho',e.target.value)}/></label>
   <label className="block text-sm">Medida<select className={field} value={v.medida} onChange={e=>set('medida',e.target.value)}>{medidasComuns.map(x=><option key={x}>{x}</option>)}<option value="outra">Outra medida…</option></select></label>
   {v.medida==='outra'&&<label className="block text-sm">Qual medida?<input className={field} required maxLength={60} value={v.medidaOutra} onChange={e=>set('medidaOutra',e.target.value)}/></label>}
   <label className="block text-sm">Condição<select className={field} value={v.condicao} onChange={e=>set('condicao',e.target.value)}>{condicoes.map(x=><option key={x}>{x}</option>)}</select></label>
   <label className="block text-sm">Vida do pneu<select className={field} value={v.vida} onChange={e=>set('vida',e.target.value)}>{vidas.map(x=><option key={x}>{x}</option>)}</select></label>
   <label className="block text-sm">Data do registro<input className={field} type="date" required value={v.data} onChange={e=>set('data',e.target.value)}/></label>
   <label className="block text-sm">Altura do sulco (mm)<input className={field} type="number" step="0.1" min="0" max="50" required value={v.sulco} onChange={e=>set('sulco',e.target.value)}/></label>
   <label className="block text-sm">Quantidade de pneus iguais<select className={field} value={quantidade} onChange={e=>{setQuantidade(Number(e.target.value));setFeitos([]);setCur(vazio);}}>{Array.from({length:20},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?'pneu':'pneus'}</option>)}</select></label>
  </div>
  {rec&&<fieldset className="rounded-lg border border-border p-3"><legend className="px-1 text-sm font-semibold">Banda de rodagem (recapado)</legend><div className="grid gap-3 md:grid-cols-3">
   <label className="block text-sm">Banda (marca)<input className={field} required maxLength={60} value={v.bandaMarca} onChange={e=>set('bandaMarca',e.target.value)}/></label>
   <label className="block text-sm">Desenho da banda<input className={field} maxLength={80} value={v.bandaDesenho} onChange={e=>set('bandaDesenho',e.target.value)}/></label>
   <label className="block text-sm">Altura do sulco da banda (mm)<input className={field} type="number" step="0.1" min="0" max="50" value={v.sulcoBanda} onChange={e=>set('sulcoBanda',e.target.value)}/></label>
  </div></fieldset>}
  <div className="space-y-2 rounded-lg border border-border p-3"><p className="text-sm font-semibold">{quantidade>1?`Pneu ${atual} de ${quantidade}`:'Identificação do pneu'}</p><p className="text-xs text-muted-foreground">DOT e série são obrigatórios e não podem se repetir. Número de fogo é opcional.{quantidade>1?' Os outros dados acima valem para todos os pneus deste lote.':''}</p>
   <div className="grid gap-2 md:grid-cols-3"><label className="block text-sm">DOT<input className={field} required maxLength={30} value={cur.dot} onChange={e=>setCur({...cur,dot:e.target.value})}/></label><label className="block text-sm">Série<input className={field} required maxLength={80} value={cur.serial} onChange={e=>setCur({...cur,serial:e.target.value})}/></label><label className="block text-sm">Nº de fogo (opcional)<input className={field} maxLength={30} value={cur.fire} onChange={e=>setCur({...cur,fire:e.target.value})}/></label></div>
   {feitos.length>0&&<ul className="text-xs text-muted-foreground">{feitos.map((t,i)=><li key={i}>Pneu {i+1}: DOT {t.dot} · série {t.serial}{t.fire?` · fogo ${t.fire}`:''}</li>)}</ul>}
   {erro&&<p role="alert" className="text-sm text-red-600">{erro}</p>}
  </div>
  <button disabled={guia!==null} className="rounded-lg bg-[#176fa6] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{lidoPorFoto?'Confirmar e ':''}{atual<quantidade?`Salvar pneu ${atual} de ${quantidade} e seguir`:quantidade>1?`Cadastrar os ${quantidade} pneus`:'Cadastrar pneu'}</button>
 </form>;
}
