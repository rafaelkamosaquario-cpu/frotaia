'use client';
import {useState,type FormEvent} from 'react';
import {applyCommand,configurationOf,emptyInventory} from '@/lib/frota/tireInventory';
import {VeiculoForm} from './VeiculoForm';
import {PneuForm} from './PneuForm';
import {MotoristaForm} from './MotoristaForm';
import {VehicleMap} from '@/app/frota/pneus/mapeamento/VehicleMap';
import {carregarCadastros,comEmpresa,etapaLiberada,etapas,novoCadastro,proximaEtapa,salvarCadastros,clienteSchema,vidaInventario,dotSerieRepetido,segmentos,rebocado,engateAtivo,kmDoVeiculo,kmRodadoReboque,vincular,desvincular,atualizarKm,type Cadastro,type Etapa} from '@/lib/pneuIa/cadastro';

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
 const [msg,setMsg]=useState(''),[reboqueSel,setReboqueSel]=useState(''),[vehicleId,setVehicleId]=useState(''),[tireId,setTireId]=useState('');
 const atual=list.find(c=>c.id===id)??null,inv=atual?.inventory??null;
 const leitura=etapa!=='cliente'&&(!atual||!etapaLiberada(atual,etapa));
 const vw=leitura?exemplo:atual,vwInv=vw?.inventory??null;
 function gravar(next:Cadastro,okMsg:string,go?:Etapa){
  if(leitura){setMsg('Modo prévia: para salvar, cadastre as etapas anteriores primeiro.');return;}
  const l=[next,...list.filter(c=>c.id!==next.id)];setList(l);setId(next.id);salvarCadastros(window.localStorage,l);setMsg(okMsg);if(go)setEtapa(go);
 }
 function tentar(fn:()=>void){try{fn();}catch(e){const m=e instanceof Error?e.message:'Não foi possível salvar.';setMsg(m.startsWith('[')?'Confira os campos obrigatórios.':m);}}
 const form=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();return new FormData(e.currentTarget);};
 const veiculo=vwInv?.vehicles.find(v=>v.id===vehicleId);
 const estoque=vwInv?.tires.filter(t=>t.status==='estoque')??[]; // pneus ainda não montados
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

  {leitura&&<p className="rounded-lg border border-amber-500 bg-amber-100 p-3 text-sm text-amber-900">Modo prévia: você pode ver e testar os campos desta etapa, mas para salvar precisa cadastrar as etapas anteriores.</p>}
  <fieldset className="contents">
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
   <VeiculoForm onLembrete={(placa,venc)=>gravar({...vw,lembretes:[...(vw.lembretes??[]),{id:crypto.randomUUID(),tipo:'Documento do veículo',ref:placa,vencimento:venc,avisar:'Gestor'}]},`Lembrete do documento do ${placa} criado.`)} onSave={(vehicle,km,medida)=>{let ok=false;tentar(()=>{const next=applyCommand(vwInv,{type:'vehicle',vehicle});let c:Cadastro={...vw,inventory:next,medidas:{...vw.medidas,[vehicle.id]:medida}};if(km!==null)c=atualizarKm(c,vehicle.id,km);gravar(c,`${km===null?'Semirreboque':'Veículo'} ${vehicle.plate} cadastrado. Cadastre outro ou siga para os pneus.`);ok=true;});return ok;}}/>
   {vwInv.vehicles.map(v=>{const k=kmDoVeiculo(vw,v),e=engateAtivo(vw,v.id),outro=e&&vwInv.vehicles.find(x=>x.id===(e.reboqueId===v.id?e.tratorId:e.reboqueId));return <details key={v.id} className={box}><summary className="cursor-pointer font-semibold">{v.plate} · {v.model} · {vw.medidas?.[v.id]?vw.medidas[v.id]+' · ':''}{rebocado(v)?'semirreboque':configurationOf(v).kind==='cavalo'?'quinta roda':'chassi'} · {k.km!==null?k.km.toLocaleString('pt-BR')+' km':rebocado(v)?'sem engate (sem KM)':'KM pendente'}{outro?` · engatado com ${outro.plate}`:''}</summary>
    {rebocado(v)?<p className="text-sm">{e?`Usa o KM do caminhão ${outro?.plate}.`:'Não está engatado.'} KM rodado em engates: {kmRodadoReboque(vw,v.id).toLocaleString('pt-BR')} km.</p>:<form className="flex flex-wrap items-end gap-2" onSubmit={ev=>{const f=form(ev);tentar(()=>gravar(atualizarKm(vw,v.id,Number(str(f,'km'))),`KM de ${v.plate} atualizado.`));}}><Input name="km" label="Atualizar KM atual" type="number" required/><button className={button}>Salvar KM</button></form>}</details>;})}
   {vwInv.vehicles.length>0&&<button className={primary} onClick={()=>setEtapa('motoristas')}>Seguir para os motoristas</button>}
  </section>}

  {etapa==='motoristas'&&vw&&<>
   <section className={box}><h2 className="text-lg font-semibold">4. Motoristas</h2><p className="text-sm text-muted-foreground">Só nome e telefone. O motorista é vinculado ao veículo no Acoplamento.</p>
    <MotoristaForm onSave={m=>{if(m.nome.length<2||m.telefone.replace(/\D/g,'').length<10){setMsg('Informe nome e telefone com DDD.');return false;}if(leitura){setMsg('Modo prévia: para salvar, cadastre as etapas anteriores primeiro.');return false;}gravar({...vw,motoristas:[...(vw.motoristas??[]),{id:crypto.randomUUID(),...m}]},`Motorista ${m.nome} cadastrado.`);return true;}} onAviso={(nome,validade)=>gravar({...vw,lembretes:[...(vw.lembretes??[]),{id:crypto.randomUUID(),tipo:'CNH',ref:nome,vencimento:validade,avisar:'Motorista e gestor'}]},`Aviso da CNH de ${nome} criado.`)}/>
    {(vw.motoristas??[]).map(m=><div key={m.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm"><span>{m.nome} · {m.telefone}{m.validadeCnh?` · CNH vence ${m.validadeCnh.split('-').reverse().join('/')}`:''}</span><button className={button} onClick={()=>gravar({...vw,motoristas:(vw.motoristas??[]).filter(x=>x.id!==m.id)},`Motorista ${m.nome} removido.`)}>Remover</button></div>)}
   {(vw.lembretes??[]).length>0&&<div className="text-sm"><b>Lembretes ativos:</b><ul>{(vw.lembretes??[]).map(l=><li key={l.id}>{l.tipo} · {l.ref} · vence {l.vencimento.split('-').reverse().join('/')} · avisa {l.avisar}</li>)}</ul></div>}
   <button className={primary} onClick={()=>setEtapa('pneus')}>Seguir para os pneus</button>
   </section>
  </>}
  {etapa==='pneus'&&vw&&vwInv&&<>
   <section className={box}><h2 className="text-lg font-semibold">5. Cadastro de pneus</h2><p className="text-sm text-muted-foreground">Cadastre todos os pneus do cliente. Onde cada um vai (veículo ou estoque) se define no Mapeamento.</p>
    <PneuForm onSave={p=>{let ok=false;const rep=dotSerieRepetido(vwInv.tires,p.pneus);if(rep){setMsg(rep);return false;}tentar(()=>{const before=new Set(vwInv.tires.map(t=>t.id));const next=applyCommand(vwInv,{type:'batch',date:p.data,product:{brand:p.marca,model:p.modelo,size:p.medida,tread:[p.detalhe.desenho,p.detalhe.bandaMarca,p.detalhe.bandaDesenho].filter(Boolean).join(' · '),life:vidaInventario(p.detalhe.vida)},tires:p.pneus.map(x=>({...x,marked:!!x.fire}))});const novos=next.tires.filter(t=>!before.has(t.id));const sulcos={...vw.sulcos},detalhes={...vw.detalhes};novos.forEach(t=>{sulcos[t.id]=p.sulco;detalhes[t.id]=p.detalhe;});gravar({...vw,inventory:next,sulcos,detalhes},`${novos.length} pneu(s) cadastrado(s).`);ok=true;});return ok;}}/>
   </section>
   <section className={box}><h2 className="text-lg font-semibold">Pneus cadastrados ({vwInv.tires.length})</h2>
    {vwInv.tires.length?<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Fogo</th><th className="p-2">DOT</th><th className="p-2">Série</th><th className="p-2">Pneu</th><th className="p-2">Medida</th><th className="p-2">Condição</th><th className="p-2">Vida</th><th className="p-2">Banda</th><th className="p-2">Sulco</th><th className="p-2">Onde está</th></tr></thead><tbody>{vwInv.tires.map(t=>{const d=vw.detalhes?.[t.id];return <tr key={t.id} className="border-t border-border"><td className="p-2">{t.marked?t.fire:'—'}</td><td className="p-2">{t.dot}</td><td className="p-2">{t.serial}</td><td className="p-2">{t.brand} {t.model}{d?.desenho?` · ${d.desenho}`:''}</td><td className="p-2">{t.size}</td><td className="p-2">{d?.condicao??'—'}</td><td className="p-2">{d?.vida??t.life}</td><td className="p-2">{d?.bandaMarca?[d.bandaMarca,d.bandaDesenho,d.sulcoBanda!=null?d.sulcoBanda+' mm':''].filter(Boolean).join(' · '):'—'}</td><td className="p-2">{vw.sulcos[t.id]!==undefined?vw.sulcos[t.id]+' mm':'—'}</td><td className="p-2">{t.status==='montado'?`${vwInv.vehicles.find(v=>v.id===t.vehicleId)?.plate} · ${t.position}`:d?.emEstoque?'Estoque':'A definir no mapeamento'}</td></tr>;})}</tbody></table></div>:<p className="text-sm">Nenhum pneu ainda. Cadastre o primeiro lote acima.</p>}
    {vwInv.tires.length>0&&<button className={primary} onClick={()=>setEtapa('mapeamento')}>Seguir para o mapeamento</button>}
   </section>
  </>}

  {etapa==='mapeamento'&&vw&&vwInv&&<>
   <section className={box}><h2 className="text-lg font-semibold">6. Mapeamento · vincular pneus a cada veículo</h2>
    <div className="grid gap-3 md:grid-cols-2"><label className="block text-sm">Veículo<select className={field} value={vehicleId} onChange={e=>setVehicleId(e.target.value)}><option value="">Selecionar…</option>{vwInv.vehicles.map(v=><option key={v.id} value={v.id}>{v.plate} · {v.model}{vw.medidas?.[v.id]?' · '+vw.medidas[v.id]:''}</option>)}</select></label>
    <label className="block text-sm">Pneus cadastrados (não utilizados)<select className={field} value={tireId} onChange={e=>setTireId(e.target.value)}><option value="">{estoque.length?'Selecionar…':'Todos os pneus já estão nos veículos'}</option>{estoque.map(t=><option key={t.id} value={t.id}>Fogo {t.fire} · {t.brand} {t.model} · DOT {t.dot||'pendente'}</option>)}</select></label></div>
    <p className="text-sm text-muted-foreground">Escolha o pneu e clique na posição no mapa.</p>
    {veiculo?<VehicleMap vehicle={veiculo} tires={vwInv.tires} onPosition={p=>montar(p)}/>:<p className="text-sm">Selecione um veículo para ver o mapa.</p>}
   </section>
  </>}

  {etapa==='mapeamento'&&vw&&vwInv&&<section className={box}><h2 className="text-lg font-semibold">Pneus cadastrados</h2><p className="text-sm text-muted-foreground">Utilizado é o pneu colocado numa posição de veículo. Os não utilizados podem ser marcados como estoque, e esses formam o estoque de pneus do cliente.</p>
   {vwInv.tires.map(t=>{const d=vw.detalhes?.[t.id],usado=t.status==='montado',v=usado?vwInv.vehicles.find(x=>x.id===t.vehicleId):null;return <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm"><span>DOT {t.dot} · série {t.serial} · {t.brand} {t.model} · {t.size}</span><span className="flex flex-wrap items-center gap-2"><span className={'rounded-full px-2 py-0.5 text-xs '+(usado?'bg-green-700 text-white':'bg-slate-500 text-white')}>{usado?`Utilizado · ${v?.plate} ${t.position}`:'Não utilizado'}</span>{!usado&&<label className="flex items-center gap-1"><input type="checkbox" checked={!!d?.emEstoque} onChange={()=>gravar({...vw,detalhes:{...vw.detalhes,[t.id]:{...(d??{condicao:'Novo',vida:t.life,desenho:''}),emEstoque:!d?.emEstoque}}},d?.emEstoque?'Pneu tirado do estoque.':'Pneu marcado como estoque.')}/>Em estoque</label>}</span></div>;})}
   {!vwInv.tires.length&&<p className="text-sm">Nenhum pneu cadastrado ainda.</p>}
   <p className="text-sm"><b>Estoque do cliente:</b> {vwInv.tires.filter(t=>t.status!=='montado'&&vw.detalhes?.[t.id]?.emEstoque).length} pneu(s).</p>
  </section>}
  {etapa==='acoplamento'&&vw&&vwInv&&<section className={box}>
   <h2 className="text-lg font-semibold">7. Acoplamento · engates, desengates e motorista</h2>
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
   <div className="space-y-2"><h3 className="font-semibold">Motorista de cada veículo</h3>
    {vwInv.vehicles.filter(v=>!rebocado(v)).map(v=>{const e=engateAtivo(vw,v.id),r=e&&vwInv.vehicles.find(x=>x.id===e.reboqueId);return <label key={v.id} className="grid items-center gap-2 rounded-lg border border-border p-2 text-sm md:grid-cols-2"><span><b>{v.plate}</b>{r?` + ${r.plate}`:''} · {v.model}</span><select className={field} value={vw.motoristaDoVeiculo?.[v.id]??''} onChange={ev=>{const m={...vw.motoristaDoVeiculo};if(ev.target.value)m[v.id]=ev.target.value;else delete m[v.id];gravar({...vw,motoristaDoVeiculo:m},ev.target.value?'Motorista vinculado.':'Motorista desvinculado.');}}><option value="">Sem motorista</option>{(vw.motoristas??[]).map(m=><option key={m.id} value={m.id}>{m.nome} · {m.telefone}</option>)}</select></label>;})}
    {!(vw.motoristas??[]).length&&<p className="text-sm text-muted-foreground">Cadastre motoristas na etapa 4 para vincular aqui.</p>}
   </div>
  </section>}
  </fieldset>
 </div>;
}
