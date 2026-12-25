import {describe,expect,it} from "vitest";
import {applyCommand} from "@/lib/frota/tireInventory";
import {comEmpresa,etapaLiberada,novoCadastro,proximaEtapa,carregarCadastros} from "./cadastro";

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
