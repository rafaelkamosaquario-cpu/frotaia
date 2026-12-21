import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const createAdminClient = vi.fn();
const getVehicle = vi.fn();
const getVehicleTire = vi.fn();
const listVehicleTires = vi.fn();
const createVehicleTire = vi.fn();
const updateVehicleTire = vi.fn();
const computeTireKm = vi.fn().mockReturnValue({ kmRodado: null, kmRestante: null });
const syncTireAlert = vi.fn();
const getTireProfile = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));
vi.mock("@/services/supabase/vehicleService", () => ({ getVehicle: (...a: unknown[]) => getVehicle(...a) }));
vi.mock("@/services/supabase/fleetAlertsService", () => ({ syncTireAlert: (...a: unknown[]) => syncTireAlert(...a), syncMaintenanceAlert: vi.fn() }));
vi.mock("@/services/supabase/vehicleTireProfileService", () => ({ getTireProfile: (...a: unknown[]) => getTireProfile(...a) }));
vi.mock("@/services/supabase/vehicleTireService", () => ({
  listVehicleTires: (...a: unknown[]) => listVehicleTires(...a),
  getVehicleTire: (...a: unknown[]) => getVehicleTire(...a),
  createVehicleTire: (...a: unknown[]) => createVehicleTire(...a),
  updateVehicleTire: (...a: unknown[]) => updateVehicleTire(...a),
  computeTireKm: (...a: unknown[]) => computeTireKm(...a),
}));

const COMPANY_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const VEICULO_ID = "33333333-3333-3333-3333-333333333333";
const TIRE_ID = "44444444-4444-4444-4444-444444444444";

/**
 * `__somenteValidar` (revisão "gestor operacional", 12/2026) — ver mesmo
 * campo em gerenciar-abastecimento.ts/gerenciar-manutencao.ts.
 */
describe("gerenciar_pneu_veiculo — __somenteValidar (validação sem gravar)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createAdminClient.mockReturnValue({});
    computeTireKm.mockReturnValue({ kmRodado: null, kmRestante: null });
  });

  it("CRIAR (montando num veículo) com __somenteValidar: valida mas NUNCA chama createVehicleTire/syncTireAlert", async () => {
    getVehicle.mockResolvedValue({ id: VEICULO_ID, company_id: COMPANY_ID });
    const { ferramentaGerenciarPneuVeiculo } = await import("./gerenciar-pneu-veiculo");

    const resultado = await ferramentaGerenciarPneuVeiculo.executar({
      modo: "CRIAR", userId: USER_ID, companyId: COMPANY_ID,
      veiculoId: VEICULO_ID, kmMontagem: 50000, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(createVehicleTire).not.toHaveBeenCalled();
    expect(syncTireAlert).not.toHaveBeenCalled();
  });

  it("CRIAR montando sem kmMontagem, mesmo com __somenteValidar: continua falhando", async () => {
    const { ferramentaGerenciarPneuVeiculo } = await import("./gerenciar-pneu-veiculo");

    const resultado = await ferramentaGerenciarPneuVeiculo.executar({
      modo: "CRIAR", userId: USER_ID, companyId: COMPANY_ID,
      veiculoId: VEICULO_ID, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(false);
    expect(resultado.dadosFaltantes).toContain("kmMontagem");
    expect(createVehicleTire).not.toHaveBeenCalled();
  });

  it("ATUALIZAR_KM com __somenteValidar: valida (pneu existe na empresa) sem chamar updateVehicleTire/syncTireAlert", async () => {
    getVehicleTire.mockResolvedValue({ id: TIRE_ID, company_id: COMPANY_ID });
    const { ferramentaGerenciarPneuVeiculo } = await import("./gerenciar-pneu-veiculo");

    const resultado = await ferramentaGerenciarPneuVeiculo.executar({
      modo: "ATUALIZAR_KM", userId: USER_ID, companyId: COMPANY_ID,
      tireId: TIRE_ID, kmAtual: 120000, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(updateVehicleTire).not.toHaveBeenCalled();
    expect(syncTireAlert).not.toHaveBeenCalled();
  });

  it("DESMONTAR com __somenteValidar: valida sem chamar updateVehicleTire, preservando a checagem de novoStatus='montado'", async () => {
    getVehicleTire.mockResolvedValue({ id: TIRE_ID, company_id: COMPANY_ID });
    const { ferramentaGerenciarPneuVeiculo } = await import("./gerenciar-pneu-veiculo");

    const invalido = await ferramentaGerenciarPneuVeiculo.executar({
      modo: "DESMONTAR", userId: USER_ID, companyId: COMPANY_ID,
      tireId: TIRE_ID, novoStatus: "montado", __somenteValidar: true,
    });
    expect(invalido.sucesso).toBe(false);
    expect(updateVehicleTire).not.toHaveBeenCalled();

    const valido = await ferramentaGerenciarPneuVeiculo.executar({
      modo: "DESMONTAR", userId: USER_ID, companyId: COMPANY_ID,
      tireId: TIRE_ID, novoStatus: "estoque", __somenteValidar: true,
    });
    expect(valido.sucesso).toBe(true);
    expect(updateVehicleTire).not.toHaveBeenCalled();
  });

  it("ATUALIZAR_KM de pneu de outra empresa, mesmo com __somenteValidar: continua falhando", async () => {
    getVehicleTire.mockResolvedValue({ id: TIRE_ID, company_id: "outra-empresa" });
    const { ferramentaGerenciarPneuVeiculo } = await import("./gerenciar-pneu-veiculo");

    const resultado = await ferramentaGerenciarPneuVeiculo.executar({
      modo: "ATUALIZAR_KM", userId: USER_ID, companyId: COMPANY_ID,
      tireId: TIRE_ID, kmAtual: 120000, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(false);
    expect(updateVehicleTire).not.toHaveBeenCalled();
  });
});
