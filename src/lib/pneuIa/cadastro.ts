import {z} from "zod";
import {configurationOf,emptyInventory,type Inventory,type Vehicle} from "@/lib/frota/tireInventory";

/**
 * Cadastro próprio do Pneu IA, na mesma ordem do módulo de pneus da RodoCore:
 * cliente → empresa → veículos → pneus. Nesta prévia fica só no navegador
 * (localStorage); as tabelas definitivas estão em
 * supabase/migrations/20261225120000_pneu_ia_cadastro.sql, ainda não aplicadas.
 */
const text=z.string().trim().max(160);
export const clienteSchema=z.object({nome:text.min(2),documento:text,whatsapp:text.min(8),email:z.union([z.literal(""),z.string().trim().email().max(254)])}).strict();
export const empresaSchema=z.object({razaoSocial:text.min(2),segmento:text.min(2),cnpj:text,endereco:z.string().trim().max(500),cidade:text,uf:z.string().regex(/^([A-Z]{2})?$/),telefone:text}).strict();
export type Cliente=z.infer<typeof clienteSchema>;
export type Empresa=z.infer<typeof empresaSchema>;
/** medidas: medida do pneu por veículo (ex.: 295/80 R22,5), guardada à parte para não mudar o formato do inventário RodoCore. */
/** Engate de semirreboque: enquanto aberto, o semirreboque usa o KM do caminhão. */
export type Engate={id:string;reboqueId:string;tratorId:string;inicio:string;kmInicio:number;fim?:string;kmFim?:number};
/** Campos do pneu que o módulo da RodoCore usa além do inventário (tireCases): condição, vida, banda, custo, meta de KM e sulcos. */
/** Dados do pneu além do inventário RodoCore. Banda só quando recapado (2ª vida em diante). emEstoque é marcado no Mapeamento. */
export const condicoes=["Novo","Em uso","Recapado","Recapado em uso"] as const;
export type DetalhePneu={condicao:(typeof condicoes)[number];vida:string;desenho:string;bandaMarca?:string;bandaDesenho?:string;sulcoBanda?:number|null;emEstoque?:boolean;fotoPneu?:string};
export const vidas=["1ª vida · novo","2ª vida · recapado","3ª vida · recapado","4ª vida · recapado","5ª vida · recapado"];
export const recapado=(vida:string)=>vida!==vidas[0];
/** O inventário RodoCore aceita só Novo, 1ª e 2ª recapagem ou Outra. */
export function vidaInventario(vida:string):"Novo"|"1ª recapagem"|"2ª recapagem"|"Outra"{return vida===vidas[0]?"Novo":vida===vidas[1]?"1ª recapagem":vida===vidas[2]?"2ª recapagem":"Outra";}
export type Motorista={id:string;nome:string;telefone:string;validadeCnh?:string};
/** Regra: foto de documento do veículo e de CNH NÃO é guardada, só os dados lidos e confirmados. Foto de pneu fica registrada (fotoPneu). */
/** Lembrete só existe quando o cliente responde sim à pergunta (documento do veículo ou CNH). */
export type Lembrete={id:string;tipo:"Documento do veículo"|"CNH";ref:string;vencimento:string;avisar:string};
export type Cadastro={id:string;cliente:Cliente;empresa:Empresa|null;inventory:Inventory|null;sulcos:Record<string,number>;medidas?:Record<string,string>;kms?:Record<string,number>;engates?:Engate[];detalhes?:Record<string,DetalhePneu>;motoristas?:Motorista[];motoristaDoVeiculo?:Record<string,string>;lembretes?:Lembrete[];createdAt:string};
/** Sugestões; o cliente pode digitar outro valor. */
export const segmentos=["Rodoviário","Urbano","Fora de estrada / mineração","Agrícola","Florestal","Distribuição / entregas"];
export const medidasComuns=["295/80 R22,5","275/80 R22,5","315/80 R22,5","385/65 R22,5","275/70 R22,5","215/75 R17,5","235/75 R17,5","1000 R20","1100 R22"];
/** Sugestões para o cadastro de veículos; sempre dá para digitar outro valor. */
export const marcasCaminhao=["Volvo","Scania","Mercedes-Benz","DAF","Iveco","Volkswagen","Ford","International"];
export const marcasImplemento=["Randon","Librelato","Facchini","Guerra","Noma","Rodofort","Pastre","Rossetti","Recrusul","Truckvan"];
export const tiposImplemento=["Carreta LS","Bitrem","Rodotrem","Vanderleia","Sider","Graneleira","Baú","Baú frigorífico","Tanque","Basculante","Porta-contêiner","Prancha","Florestal","Canavieira","Cegonheira"];
export type Etapa="cliente"|"empresa"|"veiculos"|"motoristas"|"pneus"|"mapeamento"|"acoplamento";
export const etapas:{id:Etapa;label:string}[]=[{id:"cliente",label:"1. Cliente"},{id:"empresa",label:"2. Empresa"},{id:"veiculos",label:"3. Veículos"},{id:"motoristas",label:"4. Motoristas"},{id:"pneus",label:"5. Pneus"},{id:"mapeamento",label:"6. Mapeamento"},{id:"acoplamento",label:"7. Acoplamento"}];

export function novoCadastro(cliente:Cliente,now=new Date().toISOString()):Cadastro{
 return {id:crypto.randomUUID(),cliente:clienteSchema.parse(cliente),empresa:null,inventory:null,sulcos:{},medidas:{},createdAt:now};
}
export function comEmpresa(c:Cadastro,empresa:Empresa):Cadastro{
 const e=empresaSchema.parse(empresa);
 const customer={name:e.razaoSocial,document:e.cnpj,address:[e.endereco,e.cidade,e.uf].filter(Boolean).join(" · "),phone:e.telefone};
 return {...c,empresa:e,inventory:c.inventory?{...c.inventory,customer}:emptyInventory(customer)};
}
/** Próxima etapa liberada: não deixa cadastrar pneu antes de ter veículo, por exemplo. */
export function etapaLiberada(c:Cadastro|null,etapa:Etapa){
 if(etapa==="cliente")return true;
 if(!c)return false;
 if(etapa==="empresa")return true;
 if(!c.empresa||!c.inventory)return false;
 if(etapa==="veiculos")return true;
 if(etapa==="pneus"||etapa==="motoristas")return c.inventory.vehicles.length>0;
 return c.inventory.vehicles.length>0&&c.inventory.tires.length>0;
}
export function proximaEtapa(c:Cadastro|null):Etapa{
 if(!c)return "cliente";
 if(!c.empresa)return "empresa";
 if(!c.inventory?.vehicles.length)return "veiculos";
 if(!c.inventory.tires.length)return "pneus";
 return "mapeamento";
}
const storageKey="pneu-ia:cadastros:v1";
export function carregarCadastros(storage:Pick<Storage,"getItem">):Cadastro[]{
 try{const v=JSON.parse(storage.getItem(storageKey)??"[]");return Array.isArray(v)?v:[];}catch{return [];}
}
export function salvarCadastros(storage:Pick<Storage,"setItem">,list:Cadastro[]){storage.setItem(storageKey,JSON.stringify(list));}

/** Semirreboque, reboque e dolly não têm KM próprio. */
export function rebocado(v:Vehicle){return ["semirreboque","julieta","dolly"].includes(configurationOf(v).kind);}
export function engateAtivo(c:Cadastro,veiculoId:string){return (c.engates??[]).find(e=>!e.fim&&(e.reboqueId===veiculoId||e.tratorId===veiculoId));}
/** KM do veículo: o do próprio caminhão, ou o do caminhão ao qual o semirreboque está engatado. */
export function kmDoVeiculo(c:Cadastro,v:Vehicle):{km:number|null;origem:string|null}{
 if(!rebocado(v))return {km:c.kms?.[v.id]??null,origem:null};
 const e=engateAtivo(c,v.id);if(!e)return {km:null,origem:null};
 return {km:c.kms?.[e.tratorId]??null,origem:e.tratorId};
}
/** KM rodado pelo semirreboque em todos os engates (fechados e o atual). */
export function kmRodadoReboque(c:Cadastro,reboqueId:string){
 return (c.engates??[]).filter(e=>e.reboqueId===reboqueId).reduce((t,e)=>t+Math.max(0,(e.fim?e.kmFim??e.kmInicio:c.kms?.[e.tratorId]??e.kmInicio)-e.kmInicio),0);
}
export function vincular(c:Cadastro,reboqueId:string,tratorId:string,data:string):Cadastro{
 const vs=c.inventory?.vehicles??[],r=vs.find(v=>v.id===reboqueId),t=vs.find(v=>v.id===tratorId);
 if(!r||!t)throw Error("Veículo não encontrado.");
 if(!rebocado(r))throw Error("Escolha um semirreboque, reboque ou dolly para engatar.");
 if(configurationOf(t).kind!=="cavalo")throw Error("Só veículo quinta roda (cavalo mecânico) pode atrelar semirreboque. Chassi não atrela.");
 if(engateAtivo(c,reboqueId))throw Error("Este semirreboque já está engatado. Desvincule antes.");
 const km=c.kms?.[tratorId];if(km===undefined)throw Error("Informe o KM atual do caminhão antes de engatar.");
 return {...c,engates:[...(c.engates??[]),{id:crypto.randomUUID(),reboqueId,tratorId,inicio:data,kmInicio:km}]};
}
export function desvincular(c:Cadastro,reboqueId:string,data:string):Cadastro{
 const e=(c.engates??[]).find(x=>x.reboqueId===reboqueId&&!x.fim);if(!e)throw Error("Este semirreboque não está engatado.");
 const km=c.kms?.[e.tratorId]??e.kmInicio;
 return {...c,engates:(c.engates??[]).map(x=>x.id===e.id?{...x,fim:data,kmFim:km}:x)};
}
export function atualizarKm(c:Cadastro,veiculoId:string,km:number):Cadastro{
 if(!Number.isFinite(km)||km<0||km>10000000)throw Error("KM inválido.");
 const atual=c.kms?.[veiculoId];if(atual!==undefined&&km<atual)throw Error("O KM não pode ser menor que o último informado.");
 return {...c,kms:{...c.kms,[veiculoId]:km}};
}

/** DOT + série identificam o pneu: não podem se repetir no cadastro nem no mesmo lote. */
export function dotSerieRepetido(existentes:{dot:string;serial:string}[],novos:{dot:string;serial:string}[]):string|null{
 const chave=(t:{dot:string;serial:string})=>`${t.dot.trim().toUpperCase()}|${t.serial.trim().toUpperCase()}`;
 const vistos=new Set(existentes.filter(t=>t.dot&&t.serial).map(chave));
 for(const t of novos){const k=chave(t);if(vistos.has(k))return `DOT ${t.dot} com série ${t.serial} já está cadastrado.`;vistos.add(k);}
 return null;
}
