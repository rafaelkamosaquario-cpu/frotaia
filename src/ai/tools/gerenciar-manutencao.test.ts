import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const createAdminClient = vi.fn();
const getVehicle = vi.fn();
const listMaintenanceSchedulesForPanel = vi.fn();
const createMaintenanceSchedule = vi.fn();
const updateMaintenanceSchedule = vi.fn();
const syncMaintenanceAlert = vi.fn();
const syncMaintenanceExpense = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));
vi.mock("@/services/supabase/vehicleService", () => ({ getVehicle: (...a: unknown[]) => getVehicle(...a) }));
vi.mock("@/services/supabase/fleetAlertsService", () => ({ syncMaintenanceAlert: (...a: unknown[]) => syncMaintenanceAlert(...a), syncTireAlert: vi.fn() }));
vi.mock("@/services/supabase/expenseService", () => ({ syncMaintenanceExpense: (...a: unknown[]) => syncMaintenanceExpense(...a), syncFuelExpense: vi.fn() }));
vi.mock("@/services/supabase/maintenanceScheduleService", () => ({
  listMaintenanceSchedulesForPanel: (...a: unknown[]) => listMaintenanceSchedulesForPanel(...a),
  createMaintenanceSchedule: (...a: unknown[]) => createMaintenanceSchedule(...a),
  updateMaintenanceSchedule: (...a: unknown[]) => updateMaintenanceSchedule(...a),
}));

const COMPANY_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const VEICULO_ID = "33333333-3333-3333-3333-333333333333";
const SCHEDULE_ID = "44444444-4444-4444-4444-444444444444";

/**
 * `__somenteValidar` (revisão "gestor operacional", 12/2026) — usado pelo
 * gate de confirmação operacional pra validar uma chamada ANTES de criar
 * uma pendência de confirmação, sem duplicar essas regras fora da
 * ferramenta. Nunca deve gravar nada real.
 */
describe("gerenciar_manutencao — __somenteValidar (validação sem gravar)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createAdminClient.mockReturnValue({});
  });

  it("CRIAR com dados completos e __somenteValidar: valida mas NUNCA chama createMaintenanceSchedule/syncMaintenanceAlert", async () => {
    getVehicle.mockResolvedValue({ id: VEICULO_ID, company_id: COMPANY_ID });
    const { ferramentaGerenciarManutencao } = await import("./gerenciar-manutencao");

    const resultado = await ferramentaGerenciarManutencao.executar({
      modo: "CRIAR", userId: USER_ID, companyId: COMPANY_ID,
      veiculoId: VEICULO_ID, tipo: "troca de óleo", dataPrevista: "2026-12-30",
      __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(createMaintenanceSchedule).not.toHaveBeenCalled();
    expect(syncMaintenanceAlert).not.toHaveBeenCalled();
  });

  it("CRIAR sem tipo e __somenteValidar: continua falhando (validação é a mesma, só a gravação é pulada)", async () => {
    const { ferramentaGerenciarManutencao } = await import("./gerenciar-manutencao");

    const resultado = await ferramentaGerenciarManutencao.executar({
      modo: "CRIAR", userId: USER_ID, companyId: COMPANY_ID,
      veiculoId: VEICULO_ID, dataPrevista: "2026-12-30",
      __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(false);
    expect(resultado.dadosFaltantes).toContain("tipo");
    expect(createMaintenanceSchedule).not.toHaveBeenCalled();
  });

  it("CONCLUIR com __somenteValidar: valida (manutenção/veículo existem) sem chamar updateMaintenanceSchedule/syncMaintenanceExpense", async () => {
    getVehicle.mockResolvedValue({ id: VEICULO_ID, company_id: COMPANY_ID });
    const { ferramentaGerenciarManutencao } = await import("./gerenciar-manutencao");

    const resultado = await ferramentaGerenciarManutencao.executar({
      modo: "CONCLUIR", userId: USER_ID, companyId: COMPANY_ID,
      scheduleId: SCHEDULE_ID, custo: 350, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(updateMaintenanceSchedule).not.toHaveBeenCalled();
    expect(syncMaintenanceExpense).not.toHaveBeenCalled();
  });

  it("CANCELAR com __somenteValidar: valida sem chamar updateMaintenanceSchedule (hoje é o único modo sem nenhuma trava própria)", async () => {
    const { ferramentaGerenciarManutencao } = await import("./gerenciar-manutencao");

    const resultado = await ferramentaGerenciarManutencao.executar({
      modo: "CANCELAR", userId: USER_ID, companyId: COMPANY_ID,
      scheduleId: SCHEDULE_ID, __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(true);
    expect(updateMaintenanceSchedule).not.toHaveBeenCalled();
  });

  it("ATUALIZAR sem scheduleId, mesmo com __somenteValidar: continua falhando", async () => {
    const { ferramentaGerenciarManutencao } = await import("./gerenciar-manutencao");

    const resultado = await ferramentaGerenciarManutencao.executar({
      modo: "ATUALIZAR", userId: USER_ID, companyId: COMPANY_ID,
      __somenteValidar: true,
    });

    expect(resultado.sucesso).toBe(false);
    expect(resultado.dadosFaltantes).toContain("scheduleId");
    expect(updateMaintenanceSchedule).not.toHaveBeenCalled();
  });
});
