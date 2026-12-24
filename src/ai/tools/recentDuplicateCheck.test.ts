import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** Fabrica um client fake que reproduz a cadeia .from().select().match().gte() usada pelo helper. */
function clienteFake(resultado: { count: number | null; error: unknown }) {
  const gte = vi.fn().mockResolvedValue(resultado);
  const match = vi.fn().mockReturnValue({ gte });
  const select = vi.fn().mockReturnValue({ match });
  const from = vi.fn().mockReturnValue({ select });
  return { client: { from } as never, from, select, match, gte };
}

describe("existeRegistroRecentePossivelmenteDuplicado", () => {
  it("devolve true quando a consulta encontra pelo menos 1 registro recente igual", async () => {
    const { client, from, select, match, gte } = clienteFake({ count: 1, error: null });
    const { existeRegistroRecentePossivelmenteDuplicado } = await import("./recentDuplicateCheck");

    const resultado = await existeRegistroRecentePossivelmenteDuplicado(client, "fuel_fillups", {
      company_id: "empresa-1", vehicle_id: "veiculo-1", fillup_date: "2026-12-20", liters: 300, total_amount: 2100,
    });

    expect(resultado).toBe(true);
    expect(from).toHaveBeenCalledWith("fuel_fillups");
    expect(select).toHaveBeenCalledWith("id", { count: "exact", head: true });
    expect(match).toHaveBeenCalledWith({ company_id: "empresa-1", vehicle_id: "veiculo-1", fillup_date: "2026-12-20", liters: 300, total_amount: 2100 });
    expect(gte).toHaveBeenCalledWith("created_at", expect.any(String));
  });

  it("devolve false quando não encontra nenhum registro recente igual", async () => {
    const { client } = clienteFake({ count: 0, error: null });
    const { existeRegistroRecentePossivelmenteDuplicado } = await import("./recentDuplicateCheck");

    const resultado = await existeRegistroRecentePossivelmenteDuplicado(client, "expenses", { company_id: "empresa-1", amount: 100 });

    expect(resultado).toBe(false);
  });

  it("devolve false com segurança se a consulta falhar (nunca bloqueia nem derruba a ferramenta por causa de um aviso)", async () => {
    const { client } = clienteFake({ count: null, error: { message: "timeout" } });
    const { existeRegistroRecentePossivelmenteDuplicado } = await import("./recentDuplicateCheck");

    const resultado = await existeRegistroRecentePossivelmenteDuplicado(client, "revenues", { company_id: "empresa-1" });

    expect(resultado).toBe(false);
  });

  it("devolve false com segurança se o client nem tiver .from (ex.: mock antigo de teste) — nunca lança", async () => {
    const { existeRegistroRecentePossivelmenteDuplicado } = await import("./recentDuplicateCheck");
    const resultado = await existeRegistroRecentePossivelmenteDuplicado({} as never, "maintenance_schedules", { company_id: "empresa-1" });
    expect(resultado).toBe(false);
  });

  it("usa uma janela de 30 minutos por padrão (cutoff aproximadamente now - 30min)", async () => {
    const { client, gte } = clienteFake({ count: 0, error: null });
    const { existeRegistroRecentePossivelmenteDuplicado } = await import("./recentDuplicateCheck");

    const antes = Date.now();
    await existeRegistroRecentePossivelmenteDuplicado(client, "vehicle_tires", { company_id: "empresa-1" });
    const cutoffUsado = new Date(gte.mock.calls[0][1] as string).getTime();

    const esperado = antes - 30 * 60 * 1000;
    expect(Math.abs(cutoffUsado - esperado)).toBeLessThan(5000); // tolerância de 5s pro tempo de execução do teste
  });
});
