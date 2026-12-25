import {describe,expect,it} from "vitest";
import {applyCommand} from "@/lib/frota/tireInventory";
import {comEmpresa,etapaLiberada,novoCadastro,proximaEtapa,carregarCadastros,dotSerieRepetido,atualizarKm,vincular,desvincular,kmDoVeiculo,kmRodadoReboque} from "./cadastro";

const cliente={nome:"João Exemplo",documento:"",whatsapp:"41999990000",email:""};
const empresa={razaoSocial:"Transportes Exemplo",segmento:"Rodoviário",cnpj:"",endereco:"Rua A",cidade:"Araucária",uf:"PR",telefone:""};

describe("cadastro do Pneu IA",()=>{
 it("segue a ordem cliente, empresa, veículos, pneus",()=>{
  expect(proximaEtapa(null)).toBe("cliente");
  let c=novoCadastro(cliente);
  expect(proximaEtapa(c)).toBe("empresa");
  expect(etapaLiberada(c,"veiculos")).toBe(false);
  c=comEmpresa(c,empresa);
  expect(c.inventory?.customer.name).toBe("Transportes Exemplo");
  expect(proximaEtapa(c)).toBe("veiculos");
  expect(etapaLiberada(c,"pneus")).toBe(false);
  const inventory=applyCommand(c.inventory!,{type:"vehicle",vehicle:{id:crypto.randomUUID(),plate:"ABC1D23",model:"Volvo FH",layout:"cavalo6x2",spares:1}});
  c={...c,inventory};
  expect(proximaEtapa(c)).toBe("pneus");
  expect(etapaLiberada(c,"pneus")).toBe(true);
 });
 it("recusa cliente sem WhatsApp",()=>{expect(()=>novoCadastro({...cliente,whatsapp:""})).toThrow();});
 it("lê armazenamento vazio ou corrompido sem quebrar",()=>{
  expect(carregarCadastros({getItem:()=>null})).toEqual([]);
  expect(carregarCadastros({getItem:()=>"{x"})).toEqual([]);
 });
});

describe("semirreboque e KM",()=>{
 it("usa o KM do caminhão enquanto engatado e soma o rodado",()=>{
  let c=comEmpresa(novoCadastro(cliente),empresa);
  const cavalo={id:crypto.randomUUID(),plate:"CAV1A23",model:"Volvo",layout:"cavalo6x2" as const,spares:1};
  const carreta={id:crypto.randomUUID(),plate:"CAR1A23",model:"Tanque",layout:"tanque4" as const,spares:1};
  let inv=applyCommand(c.inventory!,{type:"vehicle",vehicle:cavalo});inv=applyCommand(inv,{type:"vehicle",vehicle:carreta});c={...c,inventory:inv};
  const r=inv.vehicles.find(v=>v.plate==="CAR1A23")!,t=inv.vehicles.find(v=>v.plate==="CAV1A23")!;
  expect(()=>vincular(c,r.id,t.id,"2026-12-25")).toThrow(/KM atual/);
  c=atualizarKm(c,t.id,100000);
  expect(()=>vincular(c,t.id,r.id,"2026-12-25")).toThrow();
  c=vincular(c,r.id,t.id,"2026-12-25");
  expect(()=>vincular(c,r.id,t.id,"2026-12-25")).toThrow(/Desvincule/);
  c=atualizarKm(c,t.id,101500);
  expect(kmDoVeiculo(c,r)).toEqual({km:101500,origem:t.id});
  expect(kmRodadoReboque(c,r.id)).toBe(1500);
  c=desvincular(c,r.id,"2026-12-26");c=atualizarKm(c,t.id,105000);
  expect(kmDoVeiculo(c,r).km).toBeNull();
  expect(kmRodadoReboque(c,r.id)).toBe(1500);
  expect(()=>atualizarKm(c,t.id,90000)).toThrow();
 });
});

describe("DOT e série",()=>{
 it("bloqueia DOT + série repetidos",()=>{
  expect(dotSerieRepetido([{dot:"2624",serial:"A1"}],[{dot:"2624",serial:"a1"}])).toMatch(/já está cadastrado/);
  expect(dotSerieRepetido([],[{dot:"2624",serial:"A1"},{dot:"2624",serial:"A1"}])).toMatch(/já está/);
  expect(dotSerieRepetido([{dot:"2624",serial:"A1"}],[{dot:"2624",serial:"A2"}])).toBeNull();
 });
});
