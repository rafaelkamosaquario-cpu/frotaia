'use client';
import {useState} from 'react';

/**
 * Telas de discussão dos módulos depois do cadastro. Só interface: dados de exemplo,
 * nada é enviado (Z-API/n8n ainda não ligados) e nada é gravado.
 */
const box='rounded-xl border border-border bg-surface p-4 space-y-3';
const field='w-full rounded-lg border border-border bg-background p-2 text-foreground';
const button='rounded-lg border border-border px-3 py-2 text-sm';
const th='p-2 text-left font-semibold';
function Exemplo(){return <p className="rounded-lg border border-amber-500 bg-amber-100 p-2 text-sm text-amber-900">Tela para discussão: dados de EXEMPLO, nenhuma mensagem é enviada e nada é gravado.</p>;}

type Regra={id:number;veiculo:string;tipo:string;frequencia:string;dia:string;hora:string;motorista:string;confirmacao:string;ativa:boolean};
export function Rotinas(){
 const [regras,setRegras]=useState<Regra[]>([
  {id:1,veiculo:'ABC1D23 + CAR4E56',tipo:'Calibragem · checklist',frequencia:'Semanal',dia:'Segunda',hora:'08:00',motorista:'Carlos (exemplo)',confirmacao:'A definir',ativa:true},
  {id:2,veiculo:'DEF7G89',tipo:'Alinhamento',frequencia:'A cada 20.000 km',dia:'—',hora:'—',motorista:'João (exemplo)',confirmacao:'A definir',ativa:true},
 ]);
 return <div className="space-y-4"><Exemplo/>
  <section className={box}><h2 className="text-lg font-semibold">Rotinas</h2><p className="text-sm text-muted-foreground">Regra por veículo. O motorista vem do Acoplamento. No horário marcado, o n8n dispara pela Z-API a mensagem com o checklist para o motorista. Se ele não confirmar no prazo, vira ocorrência para o dono.</p>
   <form className="grid gap-3 md:grid-cols-4" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),g=(k:string)=>String(f.get(k)||'');setRegras(r=>[...r,{id:Date.now(),veiculo:g('veiculo')||'Veículo (exemplo)',tipo:g('tipo'),frequencia:g('frequencia'),dia:g('dia'),hora:g('hora'),motorista:'Motorista do acoplamento',confirmacao:g('confirmacao'),ativa:true}]);e.currentTarget.reset();}}>
    <label className="block text-sm">Veículo<input className={field} name="veiculo" placeholder="Placa"/></label>
    <label className="block text-sm">Tipo<select className={field} name="tipo">{['Calibragem · checklist','Alinhamento','Balanceamento','Rodízio','Outra preventiva'].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="block text-sm">Frequência<select className={field} name="frequencia">{['Semanal','Quinzenal','Mensal','A cada X km'].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="block text-sm">Dia<select className={field} name="dia">{['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="block text-sm">Horário<input className={field} name="hora" type="time" defaultValue="08:00"/></label>
    <label className="block text-sm">Confirmação do motorista<select className={field} name="confirmacao">{['A definir','Só mensagem','Foto da nota','Foto do pneu e do KM'].map(x=><option key={x}>{x}</option>)}</select></label>
    <button className={button+' self-end'}>Criar regra (exemplo)</button>
   </form>
   <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Veículo</th><th className={th}>Tipo</th><th className={th}>Quando</th><th className={th}>Motorista</th><th className={th}>Confirmação</th><th className={th}>Situação</th></tr></thead><tbody>{regras.map(r=><tr key={r.id} className="border-t border-border"><td className="p-2">{r.veiculo}</td><td className="p-2">{r.tipo}</td><td className="p-2">{r.frequencia}{r.dia!=='—'?` · ${r.dia} ${r.hora}`:''}</td><td className="p-2">{r.motorista}</td><td className="p-2">{r.confirmacao}</td><td className="p-2"><button className={button} onClick={()=>setRegras(rs=>rs.map(x=>x.id===r.id?{...x,ativa:!x.ativa}:x))}>{r.ativa?'Ativa · pausar':'Pausada · ativar'}</button></td></tr>)}</tbody></table></div>
  </section>
 </div>;
}

const ocorrencias=[
 {data:'23/12/2026',tipo:'Pneu estourado',veiculo:'ABC1D23',pneu:'DOT 2624 · série X81 · fogo 0007 · E2-P1',km:'412.350',origem:'Motorista pelo WhatsApp (foto do pneu, DOT, série, placa e KM)',situacao:'Pneu enviado para sucata'},
 {data:'22/12/2026',tipo:'Rotina não confirmada',veiculo:'DEF7G89',pneu:'—',km:'—',origem:'Automática: motorista não respondeu a calibragem de segunda 08:00',situacao:'Aguardando o dono'},
 {data:'20/12/2026',tipo:'Divergência de KM',veiculo:'CAR4E56 (semirreboque)',pneu:'—',km:'398.900 informado · 401.200 esperado',origem:'Automática',situacao:'Aguardando o dono'},
];
export function Ocorrencias(){
 const [filtro,setFiltro]=useState('Todas');
 const lista=ocorrencias.filter(o=>filtro==='Todas'||o.tipo===filtro);
 return <div className="space-y-4"><Exemplo/>
  <section className={box}><h2 className="text-lg font-semibold">Ocorrências</h2><p className="text-sm text-muted-foreground">Imprevistos enviados pelo motorista (foto do pneu, DOT, série, placa e KM) e avisos automáticos, como rotina não confirmada ou divergência de KM. A IA registra no caminhão, na data e no pneu certos, para o dono dar uma olhada.</p>
   <label className="block max-w-xs text-sm">Tipo<select className={field} value={filtro} onChange={e=>setFiltro(e.target.value)}>{['Todas',...new Set(ocorrencias.map(o=>o.tipo))].map(x=><option key={x}>{x}</option>)}</select></label>
   <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Data</th><th className={th}>Tipo</th><th className={th}>Veículo</th><th className={th}>Pneu</th><th className={th}>KM</th><th className={th}>Origem</th><th className={th}>Situação</th></tr></thead><tbody>{lista.map((o,i)=><tr key={i} className="border-t border-border"><td className="p-2">{o.data}</td><td className="p-2">{o.tipo}</td><td className="p-2">{o.veiculo}</td><td className="p-2">{o.pneu}</td><td className="p-2">{o.km}</td><td className="p-2">{o.origem}</td><td className="p-2">{o.situacao}</td></tr>)}</tbody></table></div>
  </section>
 </div>;
}

const grupos:{titulo:string;cor:string;pneus:string[]}[]=[
 {titulo:'Em uso',cor:'border-green-600',pneus:['DOT 2624 · série A12 · ABC1D23 E1-P1','DOT 2624 · série A13 · ABC1D23 E1-P2','DOT 1825 · série B07 · CAR4E56 E2-P3']},
 {titulo:'Em estoque',cor:'border-sky-600',pneus:['DOT 3025 · série C01 · 295/80 R22,5 · novo','DOT 3025 · série C02 · 295/80 R22,5 · novo']},
 {titulo:'Na recapadora',cor:'border-amber-500',pneus:['DOT 4523 · série D44 · enviado em 18/12/2026']},
 {titulo:'Sucata',cor:'border-red-600',pneus:['DOT 2624 · série X81 · estourou em 23/12/2026']},
];
export function Estoque(){
 return <div className="space-y-4"><Exemplo/>
  <section className={box}><h2 className="text-lg font-semibold">Estoque de pneus</h2><p className="text-sm text-muted-foreground">Cada pneu fica num destes grupos. Quando estoura, sai de Em uso e vai para Sucata; quando vai recapar, fica Na recapadora até voltar.</p>
   <div className="grid gap-3 md:grid-cols-4">{grupos.map(g=><div key={g.titulo} className={'rounded-lg border-2 p-3 '+g.cor}><h3 className="font-semibold">{g.titulo} <span className="text-muted-foreground">({g.pneus.length})</span></h3><ul className="mt-2 space-y-1 text-xs">{g.pneus.map(p=><li key={p} className="rounded bg-background p-2">{p}</li>)}</ul></div>)}</div>
  </section>
 </div>;
}

type Troca={data:string;placa:string;posicao:string;sai:string;entra:string;km:string;motivo:string;destino:string};
export function TrocaPneu(){
 const [trocas,setTrocas]=useState<Troca[]>([{data:'23/12/2026',placa:'ABC1D23',posicao:'E2-P1',sai:'DOT 2624 · série X81',entra:'DOT 3025 · série C03',km:'412.350',motivo:'Pneu estourado',destino:'Sucata'}]);
 return <div className="space-y-4"><Exemplo/>
  <section className={box}><h2 className="text-lg font-semibold">Troca de pneu</h2><p className="text-sm text-muted-foreground">Registra o pneu que sai de uma posição e o que entra, com placa, KM, motivo e para onde foi o que saiu. Depois o motorista poderá mandar isso por foto (série e DOT).</p>
   <form className="grid gap-3 md:grid-cols-4" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),g=(k:string)=>String(f.get(k)||'');setTrocas(t=>[{data:new Date().toLocaleDateString('pt-BR'),placa:g('placa'),posicao:g('posicao'),sai:g('sai'),entra:g('entra'),km:g('km'),motivo:g('motivo'),destino:g('destino')},...t]);e.currentTarget.reset();}}>
    <label className="block text-sm">Placa<input className={field} name="placa" required/></label>
    <label className="block text-sm">Posição<input className={field} name="posicao" placeholder="E2-P1" required/></label>
    <label className="block text-sm">Pneu que sai (DOT/série)<input className={field} name="sai" required/></label>
    <label className="block text-sm">Pneu que entra (DOT/série)<input className={field} name="entra" required/></label>
    <label className="block text-sm">KM<input className={field} name="km" type="number" required/></label>
    <label className="block text-sm">Motivo<select className={field} name="motivo">{['Desgaste','Pneu estourado','Rodízio','Avaria','Outro'].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="block text-sm">Destino do que saiu<select className={field} name="destino">{['Estoque','Recapadora','Sucata'].map(x=><option key={x}>{x}</option>)}</select></label>
    <button className={button+' self-end'}>Registrar troca (exemplo)</button>
   </form>
   <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Data</th><th className={th}>Placa</th><th className={th}>Posição</th><th className={th}>Saiu</th><th className={th}>Entrou</th><th className={th}>KM</th><th className={th}>Motivo</th><th className={th}>Destino</th></tr></thead><tbody>{trocas.map((t,i)=><tr key={i} className="border-t border-border"><td className="p-2">{t.data}</td><td className="p-2">{t.placa}</td><td className="p-2">{t.posicao}</td><td className="p-2">{t.sai}</td><td className="p-2">{t.entra}</td><td className="p-2">{t.km}</td><td className="p-2">{t.motivo}</td><td className="p-2">{t.destino}</td></tr>)}</tbody></table></div>
  </section>
 </div>;
}

const sucata=[
 {pneu:'DOT 2624 · série X81 · fogo 0007',veiculo:'ABC1D23 · E2-P1',causa:'Pressão baixa por tempo longo (rodou vazio)',precaucao:'Calibragem semanal confirmada com foto',perda:'R$ 1.320,00'},
 {pneu:'DOT 1924 · série B22',veiculo:'CAR4E56 · E1-P4',causa:'Desgaste irregular por desalinhamento',precaucao:'Alinhamento a cada 20.000 km',perda:'R$ 780,00'},
];
export function Sucata({children}:{children?:React.ReactNode}){
 return <div className="space-y-4"><Exemplo/>
  <section className={box}><h2 className="text-lg font-semibold">Análise de sucata · dezembro/2026 (esboço)</h2><p className="text-sm text-muted-foreground">Uma vez por mês, com as fotos dos pneus que foram para sucata. Cada pneu já vem ligado pelo DOT e pela série, com a causa provável, a precaução e quanto se perdeu.</p>
   <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Pneu</th><th className={th}>Veículo e posição</th><th className={th}>Causa provável</th><th className={th}>Precaução</th><th className={th}>Perda estimada</th></tr></thead><tbody>{sucata.map((s,i)=><tr key={i} className="border-t border-border"><td className="p-2">{s.pneu}</td><td className="p-2">{s.veiculo}</td><td className="p-2">{s.causa}</td><td className="p-2">{s.precaucao}</td><td className="p-2">{s.perda}</td></tr>)}</tbody></table></div>
   <p className="text-sm"><b>Total perdido no mês (exemplo):</b> R$ 2.100,00</p>
   {children}
  </section>
 </div>;
}
