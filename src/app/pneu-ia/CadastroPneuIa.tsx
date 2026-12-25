'use client';
import {useState,type FormEvent} from 'react';
import {applyCommand,configurationOf,emptyInventory} from '@/lib/frota/tireInventory';
import {VehicleConfigurationForm} from '@/app/frota/pneus/mapeamento/VehicleConfigurationForm';
import {VehicleMap} from '@/app/frota/pneus/mapeamento/VehicleMap';
import {carregarCadastros,comEmpresa,etapaLiberada,etapas,novoCadastro,proximaEtapa,salvarCadastros,clienteSchema,situacoesPneu,marcasCaminhao,marcasImplemento,tiposImplemento,vidas,vidaInventario,type DetalhePneu,segmentos,medidasComuns,rebocado,engateAtivo,kmDoVeiculo,kmRodadoReboque,vincular,desvincular,atualizarKm,type Cadastro,type Etapa} from '@/lib/pneuIa/cadastro';

const box='rounded-xl border border-border bg-surface p-4 space-y-3';
const field='w-full rounded-lg border border-border bg-background p-2 text-foreground';
const button='rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-40';
const primary='rounded-lg bg-[#176fa6] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40';
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
const str=(f:FormData,k:string)=>String(f.get(k)||'').trim();
function Input({name,label,type='text',required=false,defaultValue='',step}:{name:string;label:string;type?:string;required?:boolean;defaultValue?:string;step?:string}){
 return <label className="block text-sm">{label}<input className={field} name={name} type={type} required={required} defaultValue={defaultValue} step={step}/></label>;
}

/** Usado só para mostrar os campos das etapas ainda não liberadas (modo prévia); nunca é salvo. */
const exemplo:Cadastro={id:'exemplo',cliente:{nome:'Cliente de exemplo',documento:'',whatsapp:'',email:''},empresa:{razaoSocial:'Empresa de exemplo',segmento:'Rodoviário',cnpj:'',endereco:'',cidade:'',uf:'',telefone:''},inventory:emptyInventory({name:'Empresa de exemplo',document:'',address:'',phone:''}),sulcos:{},createdAt:''};

/** Cadastro do Pneu IA. Prévia: grava só neste navegador, nada vai para o banco. Carregado só no navegador (ssr:false). */
export default function CadastroPneuIa(){
 const [list,setList]=useState<Cadastro[]>(()=>carregarCadastros(window.localStorage)),[id,setId]=useState(()=>list[0]?.id??''),[etapa,setEtapa]=useState<Etapa>(()=>proximaEtapa(list[0]??null));
 const [msg,setMsg]=useState(''),[medida,setMedida]=useState(''),[kmNovo,setKmNovo]=useState(''),[engate,setEngate]=useState<'chassi'|'quinta'|'reboque'>('quinta'),[reboqueSel,setReboqueSel]=useState(''),[quantity,setQuantity]=useState(1),[vehicleId,setVehicleId]=useState(''),[tireId,setTireId]=useState('');
 const atual=list.find(c=>c.id===id)??null,inv=atual?.inventory??null;
 const leitura=etapa!=='cliente'&&(!atual||!etapaLiberada(atual,etapa));
 const vw=leitura?exemplo:atual,vwInv=vw?.inventory??null;
 function gravar(next:Cadastro,okMsg:string,go?:Etapa){
  const l=[next,...list.filter(c=>c.id!==next.id)];setList(l);setId(next.id);salvarCadastros(window.localStorage,l);setMsg(okMsg);if(go)setEtapa(go);
 }
 function tentar(fn:()=>void){try{fn();}catch(e){const m=e instanceof Error?e.message:'Não foi possível salvar.';setMsg(m.startsWith('[')?'Confira os campos obrigatórios.':m);}}
 const form=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();return new FormData(e.currentTarget);};
 const veiculo=vwInv?.vehicles.find(v=>v.id===vehicleId);
 const estoque=vwInv?.tires.filter(t=>t.status==='estoque')??[];
 function montar(position:string){
  if(!atual||!inv||!veiculo)return;
  const t=inv.tires.find(t=>t.id===tireId);if(!t){setMsg('Escolha primeiro um pneu do estoque, depois clique na posição.');return;}
  tentar(()=>{const next=applyCommand(inv,{type:'move',tireId:t.id,date:today(),km:null,reason:'Montagem no cadastro inicial',destination:'montado',vehicleId:veiculo.id,position});gravar({...atual,inventory:next},`Pneu ${t.fire} montado em ${veiculo.plate} · ${position}.`);setTireId('');});
 }
 return <div className="space-y-4">
  <div className={box}>
   <div className="flex flex-wrap items-end gap-3">
    <label className="block min-w-64 flex-1 text-sm">Cadastro<select className={field} value={id} onChange={e=>{setId(e.target.value);const c=list.find(x=>x.id===e.target.value)??null;setEtapa(proximaEtapa(c));setMsg('');}}><option value="">Novo cliente…</option>{list.map(c=><option key={c.id} value={c.id}>{c.cliente.nome}{c.empresa?' · '+c.empresa.razaoSocial:''}</option>)}</select></label>
    <button className={button} onClick={()=>{setId('');setEtapa('cliente');setMsg('');}}>+ Novo cliente</button>
   </div>
   <p className="text-xs text-muted-foreground">Prévia: os dados ficam só neste navegador. Nada é gravado no banco.</p>
  </div>
  <nav className="flex flex-wrap gap-2" aria-label="Etapas do cadastro">{etapas.map(s=><button key={s.id} className={button+(etapa===s.id?' bg-[#176fa6] text-white':'')} title={etapaLiberada(atual,s.id)?undefined:'Modo prévia: só para ver os campos'} onClick={()=>{setEtapa(s.id);setMsg('');}}>{s.label}</button>)}</nav>
  {msg&&<p role="status" className="rounded-lg border border-border p-3 text-sm">{msg}</p>}

  {leitura&&<p className="rounded-lg border border-amber-500 bg-amber-100 p-3 text-sm text-amber-900">Modo prévia: aqui você só vê os campos desta etapa. Para salvar, cadastre as etapas anteriores.</p>}
  <fieldset disabled={leitura} className="contents">
  {etapa==='cliente'&&<form key={'c'+id} className={box} onSubmit={e=>{const f=form(e);tentar(()=>{const cliente={nome:str(f,'nome'),documento:str(f,'documento'),whatsapp:str(f,'whatsapp'),email:str(f,'email')};if(vw)gravar({...vw,cliente:clienteSchema.parse(cliente)},'Cliente atualizado.','empresa');else gravar(novoCadastro(cliente),'Cliente cadastrado. Agora os dados da empresa.','empresa');});}}>
   <h2 className="text-lg font-semibold">1. Dados do cliente</h2><p className="text-sm text-muted-foreground">Quem contrata o Pneu IA: o dono ou gestor da frota.</p>
   <div className="grid gap-3 md:grid-cols-2"><Input name="nome" label="Nome do responsável" required defaultValue={vw?.cliente.nome}/><Input name="documento" label="CPF / CNPJ" defaultValue={vw?.cliente.documento}/><Input name="whatsapp" label="WhatsApp com DDD" required defaultValue={vw?.cliente.whatsapp}/><Input name="email" label="E-mail" type="email" defaultValue={vw?.cliente.email}/></div>
   <button className={primary}>{vw?'Salvar e seguir':'Cadastrar cliente e seguir'}</button>
  </form>}

  {etapa==='empresa'&&vw&&<form key={'e'+id} className={box} onSubmit={e=>{const f=form(e);tentar(()=>gravar(comEmpresa(vw,{razaoSocial:str(f,'razaoSocial'),segmento:str(f,'segmento'),cnpj:str(f,'cnpj'),endereco:str(f,'endereco'),cidade:str(f,'cidade'),uf:str(f,'uf').toUpperCase(),telefone:str(f,'telefone')}),'Empresa salva. Agora os veículos.','veiculos'));}}>
   <h2 className="text-lg font-semibold">2. Dados da empresa</h2><p className="text-sm text-muted-foreground">Cliente: {vw.cliente.nome}</p>
   <div className="grid gap-3 md:grid-cols-2"><Input name="razaoSocial" label="Razão social / nome" required defaultValue={vw.empresa?.razaoSocial}/><label className="block text-sm">Segmento (escolha ou digite outro)<input className={field} name="segmento" list="pneu-ia-segmentos" required maxLength={160} defaultValue={vw.empresa?.segmento??''} placeholder="Rodoviário, urbano…"/><datalist id="pneu-ia-segmentos">{segmentos.map(x=><option key={x} value={x}/>)}</datalist></label><Input name="cnpj" label="CNPJ" defaultValue={vw.empresa?.cnpj}/><Input name="endereco" label="Endereço" defaultValue={vw.empresa?.endereco}/><Input name="cidade" label="Cidade" defaultValue={vw.empresa?.cidade}/><Input name="uf" label="UF" defaultValue={vw.empresa?.uf}/><Input name="telefone" label="Telefone" defaultValue={vw.empresa?.telefone}/></div>
   <button className={primary}>Salvar empresa e seguir</button>
  </form>}

  {etapa==='veiculos'&&vw&&vwInv&&<section className={box}>
   <h2 className="text-lg font-semibold">3. Veículos e implementos</h2><p className="text-sm text-muted-foreground">{vw.empresa?.razaoSocial}{vw.empresa?.segmento?` · ${vw.empresa.segmento}`:""} · {vwInv.vehicles.length} cadastrado(s). Mesma configuração por eixo do mapeamento RodoCore.</p>
   <div className="grid gap-3 md:grid-cols-2">
    <label className="block text-sm">Medida do pneu usada neste veículo<input className={field} value={medida} onChange={e=>setMedida(e.target.value)} maxLength={60} list="pneu-ia-medidas" placeholder="Escolha abaixo ou digite outra"/><datalist id="pneu-ia-medidas">{medidasComuns.map(x=><option key={x} value={x}/>)}</datalist></label>
   </div>
   <div className="flex flex-wrap gap-2">{medidasComuns.map(x=><button type="button" key={x} className={button+(medida===x?' bg-[#176fa6] text-white':'')} onClick={()=>setMedida(x)}>{x}</button>)}</div>
   <fieldset className="space-y-2"><legend className="text-sm font-semibold">Chassi ou quinta roda</legend><div className="flex flex-wrap gap-2">{([['chassi','Chassi · truck, não atrela'],['quinta','Quinta roda · cavalo mecânico, atrela'],['reboque','Semirreboque / implemento']] as const).map(([v,l])=><button type="button" key={v} className={button+(engate===v?' bg-[#176fa6] text-white':'')} onClick={()=>setEngate(v)}>{l}</button>)}</div><p className="text-xs text-muted-foreground">A configuração de eixos (4x2, 6x2…) é escolhida abaixo. Um 4x2 chassi é truck; um 4x2 quinta roda é cavalo mecânico. Semirreboque não tem KM: usa o KM do cavalo quando engatado.</p></fieldset>
   <VehicleConfigurationForm key={engate} busy={false} hideMap separateBrand initialPreset={engate==='reboque'?'semirreboque-3':engate==='chassi'?'caminhao-6x2':'cavalo-6x2'} brandOptions={engate==='reboque'?marcasImplemento:marcasCaminhao} modelOptions={engate==='reboque'?tiposImplemento:undefined} afterPlate={engate==='reboque'?null:<label>KM atual<input className="block w-full rounded border border-border bg-background p-2 text-foreground" type="number" min="0" max="10000000" value={kmNovo} onChange={e=>setKmNovo(e.target.value)}/></label>} onSave={async original=>{let ok=false;const cfg=original.configuration!;const vehicle={...original,configuration:{...cfg,kind:engate==='chassi'?'caminhao' as const:engate==='quinta'?'cavalo' as const:(['semirreboque','julieta','dolly'].includes(cfg.kind)?cfg.kind:'semirreboque' as const)}};if(!medida.trim()){setMsg('Informe a medida do pneu do veículo.');return false;}const trator=!rebocado(vehicle);if(trator&&kmNovo.trim()===''){setMsg('Informe o KM atual do caminhão.');return false;}tentar(()=>{const next=applyCommand(vwInv,{type:'vehicle',vehicle});let c:Cadastro={...vw,inventory:next,medidas:{...vw.medidas,[vehicle.id]:medida.trim()}};if(trator)c=atualizarKm(c,vehicle.id,Number(kmNovo));gravar(c,`${trator?'Veículo':'Semirreboque'} ${vehicle.plate} cadastrado. Cadastre outro ou siga para os pneus.`);setMedida('');setKmNovo('');ok=true;});return ok;}}/>
   {vwInv.vehicles.map(v=>{const k=kmDoVeiculo(vw,v),e=engateAtivo(vw,v.id),outro=e&&vwInv.vehicles.find(x=>x.id===(e.reboqueId===v.id?e.tratorId:e.reboqueId));return <details key={v.id} className={box}><summary className="cursor-pointer font-semibold">{v.plate} · {v.model} · {rebocado(v)?'semirreboque':configurationOf(v).kind==='cavalo'?'quinta roda':'chassi'} · pneu {vw.medidas?.[v.id]||'medida não informada'} · {k.km!==null?k.km.toLocaleString('pt-BR')+' km':rebocado(v)?'sem engate (sem KM)':'KM pendente'}{outro?` · engatado com ${outro.plate}`:''}</summary>
    {rebocado(v)?<p className="text-sm">{e?`Usa o KM do caminhão ${outro?.plate}.`:'Não está engatado.'} KM rodado em engates: {kmRodadoReboque(vw,v.id).toLocaleString('pt-BR')} km.</p>:<form className="flex flex-wrap items-end gap-2" onSubmit={ev=>{const f=form(ev);tentar(()=>gravar(atualizarKm(vw,v.id,Number(str(f,'km'))),`KM de ${v.plate} atualizado.`));}}><Input name="km" label="Atualizar KM atual" type="number" required/><button className={button}>Salvar KM</button></form>}</details>;})}
   {vwInv.vehicles.length>0&&<button className={primary} onClick={()=>setEtapa('pneus')}>Seguir para os pneus</button>}
  </section>}

  {etapa==='pneus'&&vw&&vwInv&&<>
   <details className={box} open={vwInv.tires.length===0}><summary className="cursor-pointer text-lg font-semibold">4. Cadastro de pneus (estoque)</summary>
    <form className="space-y-3" onSubmit={e=>{const f=form(e);tentar(()=>{const num=(k:string)=>str(f,k)===''?null:Number(str(f,k));const vida=str(f,'vida');const tires=Array.from({length:quantity},(_,i)=>({fire:str(f,'fire'+i),dot:str(f,'dot'+i),serial:str(f,'serial'+i),marked:false}));const before=new Set(vwInv.tires.map(t=>t.id));const next=applyCommand(vwInv,{type:'batch',date:str(f,'date'),product:{brand:str(f,'brand'),model:str(f,'model'),size:str(f,'size'),tread:[str(f,'bandaMarca'),str(f,'bandaModelo')].filter(Boolean).join(' '),life:vidaInventario(vida)}, tires});const novos=next.tires.filter(t=>!before.has(t.id));const sulcos={...vw.sulcos},detalhes={...vw.detalhes};const d:DetalhePneu={situacao:(situacoesPneu as readonly string[]).includes(str(f,'situacao'))?str(f,'situacao') as DetalhePneu['situacao']:undefined,condicao:str(f,'condicao')==='Recapado'?'Recapado':'Novo',vida,bandaMarca:str(f,'bandaMarca'),bandaModelo:str(f,'bandaModelo'),custo:num('custo'),kmEsperado:num('kmEsperado'),sulcoNovo:num('sulcoNovo'),sulcoRetirada:num('sulcoRetirada')};novos.forEach((t,i)=>{detalhes[t.id]=d;const v=Number(str(f,'sulco'+i));if(str(f,'sulco'+i)!==''&&Number.isFinite(v))sulcos[t.id]=v;});gravar({...vw,inventory:next,sulcos,detalhes},`${novos.length} pneu(s) cadastrados no estoque. Depois vincule no Mapeamento.`);setQuantity(1);});}}>
     <h3 className="font-semibold">Produto</h3>
     <div className="grid gap-3 md:grid-cols-3"><Input name="brand" label="Marca" required/><Input name="model" label="Modelo / desenho" required/><label className="block text-sm">Medida<input className={field} name="size" required list="pneu-ia-medidas" maxLength={60} placeholder="295/80 R22,5 ou outra"/><datalist id="pneu-ia-medidas">{medidasComuns.map(x=><option key={x} value={x}/>)}</datalist></label>
      <label className="block text-sm">Situação<select name="situacao" className={field}>{situacoesPneu.map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm">Condição<select name="condicao" className={field}><option>Novo</option><option>Recapado</option></select></label>
      <label className="block text-sm">Vida do pneu<select name="vida" className={field}>{vidas.map(x=><option key={x}>{x}</option>)}</select></label>
      <Input name="date" label="Data de entrada" type="date" required defaultValue={today()}/></div>
     <h3 className="font-semibold">Banda de rodagem (recapado)</h3>
     <div className="grid gap-3 md:grid-cols-3"><Input name="bandaMarca" label="Marca da banda"/><Input name="bandaModelo" label="Modelo / desenho da banda"/></div>
     <h3 className="font-semibold">Custo e vida útil</h3>
     <div className="grid gap-3 md:grid-cols-4"><Input name="custo" label="Custo por pneu (R$)" type="number" step="0.01"/><Input name="kmEsperado" label="KM esperado nesta vida" type="number"/><Input name="sulcoNovo" label="Sulco novo (mm)" type="number" step="0.1"/><Input name="sulcoRetirada" label="Sulco de retirada (mm)" type="number" step="0.1"/></div>
     <label className="block max-w-xs text-sm">Quantidade<input className={field} type="number" min={1} max={100} value={quantity} onChange={e=>setQuantity(Math.max(1,Math.min(100,Number(e.target.value)||1)))}/></label>
     <h3 className="font-semibold">Identificação de cada pneu</h3>
     <p className="text-sm text-muted-foreground">Fogo em branco gera a sequência automática. DOT, série e sulco vw podem ficar para depois.</p>
     {Array.from({length:quantity},(_,i)=><div className="grid gap-2 rounded-lg border border-border p-3 md:grid-cols-4" key={i}><Input name={'fire'+i} label={`Pneu ${i+1} · nº de fogo`}/><Input name={'dot'+i} label="DOT"/><Input name={'serial'+i} label="Série"/><Input name={'sulco'+i} label="Sulco vw (mm)" type="number" step="0.1"/></div>)}
     <button className={primary}>Cadastrar no estoque</button>
    </form>
   </details>
   <section className={box}><h2 className="text-lg font-semibold">Pneus cadastrados ({vwInv.tires.length})</h2>
    {vwInv.tires.length?<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Fogo</th><th className="p-2">Pneu</th><th className="p-2">DOT</th><th className="p-2">Série</th><th className="p-2">Situação</th><th className="p-2">Vida</th><th className="p-2">Banda</th><th className="p-2">Custo</th><th className="p-2">Sulco</th><th className="p-2">Situação</th></tr></thead><tbody>{vwInv.tires.map(t=><tr key={t.id} className="border-t border-border"><td className="p-2">{t.fire}</td><td className="p-2">{t.brand} {t.model} · {t.size} · {vw.detalhes?.[t.id]?.condicao??(t.life==='Novo'?'Novo':'Recapado')}</td><td className="p-2">{t.dot||'Pendente'}</td><td className="p-2">{t.serial||'Pendente'}</td><td className="p-2">{vw.detalhes?.[t.id]?.situacao??'—'}</td><td className="p-2">{vw.detalhes?.[t.id]?.vida??t.life}</td><td className="p-2">{t.tread||'—'}</td><td className="p-2">{vw.detalhes?.[t.id]?.custo!=null?vw.detalhes[t.id].custo!.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'—'}</td><td className="p-2">{vw.sulcos[t.id]!==undefined?vw.sulcos[t.id]+' mm':'—'}</td><td className="p-2">{t.status==='montado'?`${vwInv.vehicles.find(v=>v.id===t.vehicleId)?.plate} · ${t.position}`:t.status}</td></tr>)}</tbody></table></div>:<p className="text-sm">Nenhum pneu ainda. Cadastre o primeiro lote acima.</p>}
    {vwInv.tires.length>0&&<button className={primary} onClick={()=>setEtapa('mapeamento')}>Seguir para o mapeamento</button>}
   </section>
  </>}

  {etapa==='mapeamento'&&vw&&vwInv&&<>
   <section className={box}><h2 className="text-lg font-semibold">5. Mapeamento · vincular pneus a cada veículo</h2>
    <div className="grid gap-3 md:grid-cols-2"><label className="block text-sm">Veículo<select className={field} value={vehicleId} onChange={e=>setVehicleId(e.target.value)}><option value="">Selecionar…</option>{vwInv.vehicles.map(v=><option key={v.id} value={v.id}>{v.plate} · {v.model}{vw.medidas?.[v.id]?' · '+vw.medidas[v.id]:''}</option>)}</select></label>
    <label className="block text-sm">Pneu do estoque<select className={field} value={tireId} onChange={e=>setTireId(e.target.value)}><option value="">{estoque.length?'Selecionar…':'Nenhum pneu no estoque'}</option>{estoque.map(t=><option key={t.id} value={t.id}>Fogo {t.fire} · {t.brand} {t.model} · DOT {t.dot||'pendente'}</option>)}</select></label></div>
    <p className="text-sm text-muted-foreground">Escolha o pneu e clique na posição no mapa.</p>
    {veiculo?<VehicleMap vehicle={veiculo} tires={vwInv.tires} onPosition={p=>montar(p)}/>:<p className="text-sm">Selecione um veículo para ver o mapa.</p>}
   </section>
  </>}

  {etapa==='acoplamento'&&vw&&vwInv&&<section className={box}>
   <h2 className="text-lg font-semibold">6. Acoplamento · engates e desengates</h2>
   {(()=>{const vs=vwInv.vehicles,at=vs.filter(v=>engateAtivo(vw,v.id)),des=vs.filter(v=>!engateAtivo(vw,v.id)&&(rebocado(v)||configurationOf(v).kind==='cavalo'));return <div className="grid gap-3 md:grid-cols-3">{([['Veículos cadastrados',vs],['Veículos atrelados',at],['Veículos desengatados',des]] as const).map(([l,list])=><div key={l} className="rounded-lg border border-border p-3"><div className="text-sm">{l}</div><strong className="text-2xl">{list.length}</strong><p className="text-xs text-muted-foreground">{list.map(v=>v.plate).join(', ')||'—'}</p></div>)}</div>;})()}
   <p className="text-sm text-muted-foreground">Arraste o semirreboque até o cavalo mecânico para atrelar. Enquanto atrelado, os pneus do semirreboque usam o KM do cavalo. Só quinta roda aceita conjunto.</p>
   <div className="grid gap-4 md:grid-cols-2">
    <div className="space-y-2"><h3 className="font-semibold">Semirreboques livres</h3>
     {vwInv.vehicles.filter(v=>rebocado(v)&&!engateAtivo(vw,v.id)).map(v=><div key={v.id} draggable onDragStart={e=>e.dataTransfer.setData('text/plain',v.id)} onClick={()=>setReboqueSel(reboqueSel===v.id?'':v.id)} className={'cursor-grab rounded-lg border p-3 text-sm '+(reboqueSel===v.id?'border-[#176fa6] bg-[#176fa6]/10':'border-border')}><b>{v.plate}</b> · {v.model}<br/>{vwInv.tires.filter(t=>t.vehicleId===v.id&&t.status==='montado').length} pneu(s) mapeado(s)</div>)}
     {!vwInv.vehicles.some(v=>rebocado(v)&&!engateAtivo(vw,v.id))&&<p className="text-sm">Nenhum semirreboque livre.</p>}
    </div>
    <div className="space-y-2"><h3 className="font-semibold">Cavalos mecânicos (quinta roda)</h3>
     {vwInv.vehicles.filter(v=>configurationOf(v).kind==='cavalo').map(t=>{const e=engateAtivo(vw,t.id),r=e&&vwInv.vehicles.find(v=>v.id===e.reboqueId);const atrelar=(rid:string)=>tentar(()=>{gravar(vincular(vw,rid,t.id,today()),'Conjunto atrelado. Os pneus dele já usam o KM do cavalo.');setReboqueSel('');});return <div key={t.id} onDragOver={ev=>{if(!e)ev.preventDefault();}} onDrop={ev=>{ev.preventDefault();const rid=ev.dataTransfer.getData('text/plain');if(rid&&!e)atrelar(rid);}} className="rounded-lg border-2 border-dashed border-border p-3 text-sm">
      <b>{t.plate}</b> · {t.model} · {kmDoVeiculo(vw,t).km?.toLocaleString('pt-BR')??'KM pendente'} km
      {e&&r?<div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded bg-surface p-2"><span>Atrelado: <b>{r.plate}</b> desde {e.inicio.split('-').reverse().join('/')} · {e.kmInicio.toLocaleString('pt-BR')} km · rodou {kmRodadoReboque(vw,r.id).toLocaleString('pt-BR')} km</span><button className={button} onClick={()=>tentar(()=>gravar(desvincular(vw,r.id,today()),`Conjunto ${r.plate} desatrelado.`))}>Desatrelar</button></div>:<div className="mt-2 flex items-center justify-between gap-2"><span className="text-muted-foreground">Solte um semirreboque aqui</span>{reboqueSel&&<button className={button} onClick={()=>atrelar(reboqueSel)}>Atrelar aqui</button>}</div>}
     </div>;})}
     {!vwInv.vehicles.some(v=>configurationOf(v).kind==='cavalo')&&<p className="text-sm">Nenhum cavalo mecânico (quinta roda) cadastrado.</p>}
    </div>
   </div>
  </section>}
  </fieldset>
 </div>;
}
