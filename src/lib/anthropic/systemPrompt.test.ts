import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { construirSystemPrompt } from "./systemPrompt";
import type { CustomerContext, VehicleContext } from "@/ai/context/customerContext";
const customer: CustomerContext = { profile: null, company: null, role: null, preferences: null, memories: [], activeRadars: [] };
const vehicle: VehicleContext = { vehicle: null, costProfile: null, tireProfiles: [], insuranceExpiryDate: null, licensingExpiryDate: null };
describe("estilo conversacional isolado para WhatsApp V1", () => {
  it("usa apresentação curta no WhatsApp sem ordem contraditória de copiar catálogo", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-09-28T12:00:00Z"), false, true);
    expect(prompt).toContain("EXPERIÊNCIA WHATSAPP V1");
    expect(prompt).not.toContain("COLE O TEXTO");
    expect(prompt).toContain("combustível, manutenção, pneus e fretes");
  });
  it("preserva comportamento do painel quando a flag não é enviada", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-09-28T12:00:00Z"));
    expect(prompt).not.toContain("EXPERIÊNCIA WHATSAPP V1");
    expect(prompt).toContain("COLE O TEXTO");
  });
});

it("injeta identidade pessoal e campos estruturados do veículo",()=>{
 const c={...customer,profile:{full_name:"Rafael"}} as CustomerContext;
 const v={...vehicle,vehicle:{name:"Scania P310",brand:"Scania",model:"P310",plate:"ABC0125",vehicle_type:"truck"}} as VehicleContext;
 const p=construirSystemPrompt(c,v,new Date(),false,true);
 expect(p).toContain("Nome da pessoa/motorista: Rafael");expect(p).toContain("marca do caminhão: Scania");expect(p).toContain("modelo do caminhão: P310");expect(p).toContain("Não liste campos vazios");expect(p).toContain("Quer analisar um frete ou calcular uma rota?");
});

describe("bloco GESTOR OPERACIONAL (revisão 12/2026) — aditivo, só no ramo Individual/WhatsApp/operacional", () => {
  it("entra só quando conversaOperacionalIndividualWhatsapp=true", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, true);
    expect(prompt).toContain("GESTOR OPERACIONAL");
    expect(prompt).toContain("PROTOCOLO DE CONFIRMAÇÃO");
    expect(prompt).toContain("aguardando_confirmacao");
  });

  it("NÃO entra no WhatsApp normal sem o novo flag (comportamento anterior preservado)", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true);
    expect(prompt).not.toContain("GESTOR OPERACIONAL");
  });

  it("NÃO entra em modo demo, mesmo que o flag seja passado por engano", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), true, true, false, true);
    expect(prompt).not.toContain("GESTOR OPERACIONAL");
  });

  it("nunca remove nem substitui a regra de assinatura de persona já existente", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, true);
    expect(prompt).toContain("IDENTIDADE DA EQUIPE (personas)");
    expect(prompt).toContain("⛽ Pistão");
  });

  it("inclui o papel de gestor operacional (incorporado do Prompt Operacional aprovado)", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, true);
    expect(prompt).toContain("gestor operacional do caminhoneiro autônomo");
    expect(prompt).toContain("A decisão final é sempre do motorista");
  });

  it("inclui os 4 exemplos literais de formato do Prompt Operacional aprovado", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, true);
    expect(prompt).toContain("Quantos litros você abasteceu?");
    expect(prompt).toContain("Posso registrar?");
    expect(prompt).toContain("Registrei o abastecimento: 300 L de diesel por R$ 2.100.");
    expect(prompt).toContain("Não consegui confirmar o registro do abastecimento.");
  });

  it("cobre 'registra pra mim' na mensagem inicial, estado incerto antes de tentar de novo e Agendei como palavra de sucesso válida", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, true);
    expect(prompt).toContain("registra pra mim");
    expect(prompt).toContain("confira o estado real (LISTAR/CONSULTAR) antes de tentar de novo");
    expect(prompt).toContain("'Agendei'");
  });

  it("CORRIGE a contradição do confirmacao:true: a regra global antiga continua intacta, mas o bloco novo esclarece que a flag sozinha não autoriza nada neste ramo", () => {
    const prompt = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, true);
    // Regra global antiga (Regras invioláveis) — preservada, nunca editada:
    expect(prompt).toContain("só exclua depois de confirmação explícita do cliente (confirmacao:true)");
    expect(prompt).toContain("só exclua depois de confirmação explícita (confirmacao:true) — mesma régua de registrar_despesa");
    // Esclarecimento novo, só neste ramo — resolve a leitura contraditória:
    expect(prompt).toContain("essa flag sozinha NUNCA dispensa a confirmação do motorista");
  });

  it("prompt montado nos DOIS ramos: a regra antiga de confirmacao:true aparece em ambos, mas o esclarecimento novo só aparece no ramo operacional do Individual", () => {
    const promptOperacionalIndividual = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, true);
    const promptPainelOuEssencialPro = construirSystemPrompt(customer, vehicle, new Date("2026-12-20T12:00:00Z"), false, true, false, false);

    for (const prompt of [promptOperacionalIndividual, promptPainelOuEssencialPro]) {
      expect(prompt).toContain("só exclua depois de confirmação explícita do cliente (confirmacao:true)");
    }
    expect(promptOperacionalIndividual).toContain("essa flag sozinha NUNCA dispensa a confirmação do motorista");
    expect(promptPainelOuEssencialPro).not.toContain("essa flag sozinha NUNCA dispensa a confirmação do motorista");
    expect(promptPainelOuEssencialPro).not.toContain("GESTOR OPERACIONAL");
  });
});

