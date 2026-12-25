import {z} from "zod";
import {emptyInventory,type Inventory} from "@/lib/frota/tireInventory";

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
export type Cadastro={id:string;cliente:Cliente;empresa:Empresa|null;inventory:Inventory|null;sulcos:Record<string,number>;medidas?:Record<string,string>;createdAt:string};
/** Sugestões; o cliente pode digitar outro valor. */
export const segmentos=["Rodoviário","Urbano","Fora de estrada / mineração","Agrícola","Florestal","Distribuição / entregas"];
export const medidasComuns=["295/80 R22,5","275/80 R22,5","315/80 R22,5","385/65 R22,5","275/70 R22,5","215/75 R17,5","235/75 R17,5","1000 R20","1100 R22"];
export type Etapa="cliente"|"empresa"|"veiculos"|"pneus";
export const etapas:{id:Etapa;label:string}[]=[{id:"cliente",label:"1. Cliente"},{id:"empresa",label:"2. Empresa"},{id:"veiculos",label:"3. Veículos"},{id:"pneus",label:"4. Pneus"}];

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
 return c.inventory.vehicles.length>0;
}
export function proximaEtapa(c:Cadastro|null):Etapa{
 if(!c)return "cliente";
 if(!c.empresa)return "empresa";
 if(!c.inventory?.vehicles.length)return "veiculos";
 return "pneus";
}
const storageKey="pneu-ia:cadastros:v1";
export function carregarCadastros(storage:Pick<Storage,"getItem">):Cadastro[]{
 try{const v=JSON.parse(storage.getItem(storageKey)??"[]");return Array.isArray(v)?v:[];}catch{return [];}
}
export function salvarCadastros(storage:Pick<Storage,"setItem">,list:Cadastro[]){storage.setItem(storageKey,JSON.stringify(list));}
