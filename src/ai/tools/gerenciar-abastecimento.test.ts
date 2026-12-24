import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const createAdminClient = vi.fn();
const getVehicle = vi.fn();
const getDriver = vi.fn();
const getVendor = vi.fn();
const getFuelFillup = vi.fn();
const listFuelFillups = vi.fn();
const createFuelFillup = vi.fn();
const updateFuelFillup = vi.fn();
const deleteFuelFillup = vi.fn();
const computeAverageFuelConsumption = vi.fn();
const syncFuelExpense = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));
vi.mock("@/services/supabase/vehicleService", () => ({ getVehicle: (...a: unknown[]) => getVehicle(...a) }));
vi.mock("@/services/supabase/driverService", () => ({ getDriver: (...a: unknown[]) => getDriver(...a) }));
vi.mock("@/services/supabase/vendorService", () => ({ getVendor: (...a: unknown[]) => getVendor(...a) }));
vi.mock("@/services/supabase/expenseService", () => ({ syncFuelExpense: (...a: unknown[]) => syncFuelExpense(...a) }));
vi.mock("@/services/supabase/fuelFillupService", () => ({
  getFuelFillup: (...a: unknown[]) => getFuelFillup(...a),
  listFuelFillups: (...a: unknown[]) => listFuelFillups(...a),
  createFuelFillup: (...a: unknown[]) => createFuelFillup(...a),
  updateFuelFillup: (...a: unknown[]) => updateFuelFillup(...a),
  deleteFuelFillup: (...a: unknown[]) => deleteFuelFillup(...a),
  computeAverageFuelConsumption: (...a: unknown[]) => computeAverageFuelConsumption(...a),
}));

const COMPANY_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const VEICULO_UUID = "33333333-3333-3333-3333-333333333333";
const FILLUP_UUID = "44444444-4444-4444-4444-444444444444";

/**
 * Regressão (auditoria 12/2026): veiculoId que não é um uuid (ex.: o modelo
 * manda a placa "ABC0125" em vez do id) fazia getVehicle() estourar o erro
 * Postgres 22P02, caindo no catch genérico da ferramenta — mensagem vaga em
 * vez de dizer que o veículo não foi identificado. Evidência real em
 * produção: tool_executions ids 4a8b29c2.../90755552..., 2026-11-30.
 */
describe("gerenciar_abastecimento — veiculoId malformado (não uuid)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createAdminClient.mockReturnValue({});
  });

  it("CRIAR com veiculoId que não é uuid (placa) devolve mensagem clara, sem chamar getVehicle", async () => {
    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");
    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "CRIAR",
      userId: USER_ID,
      companyId: COMPANY_ID,
      veiculoId: "ABC0125",
      data: "2026-12-04",
      litros: 100,
      valorTotal: 700,
    });

    expect(resultado.sucesso).toBe(false);
    expect(resultado.dadosFaltantes).toContain("veiculoId");
    expect(resultado.mensagemResumo).toMatch(/não consegui identificar esse veículo/i);
    expect(resultado.mensagemResumo).not.toMatch(/não foi possível concluir a ação de abastecimento agora/i);
    expect(getVehicle).not.toHaveBeenCalled();
    expect(createFuelFillup).not.toHaveBeenCalled();
  });

  it("CRIAR com um uuid válido segue o fluxo normal (a checagem não bloqueia o caso correto)", async () => {
    getVehicle.mockResolvedValue({ id: VEICULO_UUID, company_id: COMPANY_ID });
    createFuelFillup.mockResolvedValue({
      id: "fillup-1",
      vehicle_id: VEICULO_UUID,
      driver_id: null,
      vendor_id: null,
      fillup_date: "2026-12-04",
      liters: 100,
      price_per_liter: 7,
      total_amount: 700,
      odometer_km: null,
      fuel_type: "diesel_s10",
      notes: null,
    });
    syncFuelExpense.mockResolvedValue(undefined);

    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");
    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "CRIAR",
      userId: USER_ID,
      companyId: COMPANY_ID,
      veiculoId: VEICULO_UUID,
      data: "2026-12-04",
      litros: 100,
      valorTotal: 700,
    });

    expect(resultado.sucesso).toBe(true);
    expect(getVehicle).toHaveBeenCalledWith(expect.anything(), VEICULO_UUID);
  });

  it("CONSULTAR_CONSUMO_MEDIO com veiculoId que não é uuid devolve mensagem clara, sem chamar getVehicle", async () => {
    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");
    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "CONSULTAR_CONSUMO_MEDIO",
      userId: USER_ID,
      companyId: COMPANY_ID,
      veiculoId: "caminhao do João",
    });

    expect(resultado.sucesso).toBe(false);
    expect(resultado.dadosFaltantes).toContain("veiculoId");
    expect(resultado.mensagemResumo).toMatch(/não consegui identificar esse veículo/i);
    expect(getVehicle).not.toHaveBeenCalled();
  });

  it("ATUALIZAR trocando o veículo com um valor que não é uuid devolve mensagem clara, sem chamar getVehicle", async () => {
    getFuelFillup.mockResolvedValue({ id: FILLUP_UUID, company_id: COMPANY_ID });

    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");
    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "ATUALIZAR",
      userId: USER_ID,
      companyId: COMPANY_ID,
      fillupId: FILLUP_UUID,
      veiculoId: "ABC0125",
    });

    expect(resultado.sucesso).toBe(false);
    expect(resultado.dadosFaltantes).toContain("veiculoId");
    expect(resultado.mensagemResumo).toMatch(/não consegui identificar esse veículo/i);
    expect(getVehicle).not.toHaveBeenCalled();
    expect(updateFuelFillup).not.toHaveBeenCalled();
  });
});

/**
 * `__somenteValidar` (revisão "gestor operacional", 12/2026) — usado pelo
 * gate de confirmação operacional (operationalConfirmationGate.ts) pra
 * validar uma chamada ANTES de criar uma pendência de confirmação, sem
 * duplicar essas regras de validação fora da ferramenta. Nunca deve gravar
 * nada real nem exigir `confirmacao` em EXCLUIR.
 */
describe("gerenciar_abastecimento — __somenteValidar (validação sem gravar)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createAdminClient.mockReturnValue({});
  });

  it("CRIAR com dados completos e __somenteValidar: valida com sucesso mas NUNCA chama createFuelFillup/syncFuelExpense", async () => {
    getVehicle.mockResolvedValue({ id: VEICULO_UUID, company_id: COMPANY_ID });
    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");

    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "CRIAR", userId: USER_ID, companyId: COMPANY_ID,
      veiculoId: VEICULO_UUID, data: "2026-12-20", litros: 300, valorTotal: 2100,
      __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(createFuelFillup).not.toHaveBeenCalled();
    expect(syncFuelExpense).not.toHaveBeenCalled();
  });

  it("CRIAR com litros faltando e __somenteValidar: continua falhando (validação é a mesma, só a gravação é pulada)", async () => {
    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");

    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "CRIAR", userId: USER_ID, companyId: COMPANY_ID,
      veiculoId: VEICULO_UUID, data: "2026-12-20", valorTotal: 2100,
      __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(false);
    expect(resultado.dadosFaltantes).toContain("litros");
    expect(createFuelFillup).not.toHaveBeenCalled();
  });

  it("EXCLUIR com __somenteValidar: valida (abastecimento existe na empresa) sem exigir confirmacao e sem chamar deleteFuelFillup", async () => {
    getFuelFillup.mockResolvedValue({ id: FILLUP_UUID, company_id: COMPANY_ID });
    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");

    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "EXCLUIR", userId: USER_ID, companyId: COMPANY_ID,
      fillupId: FILLUP_UUID, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(deleteFuelFillup).not.toHaveBeenCalled();
  });

  it("EXCLUIR de abastecimento inexistente/de outra empresa, mesmo com __somenteValidar: continua falhando", async () => {
    getFuelFillup.mockResolvedValue(null);
    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");

    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "EXCLUIR", userId: USER_ID, companyId: COMPANY_ID,
      fillupId: FILLUP_UUID, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(false);
    expect(deleteFuelFillup).not.toHaveBeenCalled();
  });

  it("CRIAR detecta possível duplicata (registro real igual criado há pouco) e devolve o alerta, sem bloquear o registro", async () => {
    getVehicle.mockResolvedValue({ id: VEICULO_UUID, company_id: COMPANY_ID });
    const gte = vi.fn().mockResolvedValue({ count: 1, error: null });
    const match = vi.fn().mockReturnValue({ gte });
    const select = vi.fn().mockReturnValue({ match });
    const from = vi.fn().mockReturnValue({ select });
    createAdminClient.mockReturnValue({ from });

    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");
    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "CRIAR", userId: USER_ID, companyId: COMPANY_ID,
      veiculoId: VEICULO_UUID, data: "2026-12-20", litros: 300, valorTotal: 2100,
      __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true); // nunca bloqueia, só avisa
    expect(resultado.alertas.some(a => a.toLowerCase().includes("parecido"))).toBe(true);
    expect(from).toHaveBeenCalledWith("fuel_fillups");
  });

  it("ATUALIZAR com __somenteValidar: valida sem chamar updateFuelFillup/syncFuelExpense", async () => {
    getFuelFillup.mockResolvedValue({ id: FILLUP_UUID, company_id: COMPANY_ID });
    const { ferramentaGerenciarAbastecimento } = await import("./gerenciar-abastecimento");

    const resultado = await ferramentaGerenciarAbastecimento.executar({
      modo: "ATUALIZAR", userId: USER_ID, companyId: COMPANY_ID,
      fillupId: FILLUP_UUID, litros: 280, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(updateFuelFillup).not.toHaveBeenCalled();
    expect(syncFuelExpense).not.toHaveBeenCalled();
  });
});
