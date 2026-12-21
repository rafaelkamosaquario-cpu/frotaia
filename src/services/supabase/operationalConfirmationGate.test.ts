import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("calcularHashDadosOperacionais", () => {
  it("devolve o mesmo hash para os mesmos dados, independente da ordem das chaves", async () => {
    const { calcularHashDadosOperacionais } = await import("./operationalConfirmationGate");
    const a = calcularHashDadosOperacionais({ veiculoId: "v1", data: "2026-12-20", litros: 300, valorTotal: 2100 });
    const b = calcularHashDadosOperacionais({ valorTotal: 2100, litros: 300, data: "2026-12-20", veiculoId: "v1" });
    expect(a).toBe(b);
  });

  it("devolve hashes diferentes quando um dado muda (ex.: litros corrigidos)", async () => {
    const { calcularHashDadosOperacionais } = await import("./operationalConfirmationGate");
    const original = calcularHashDadosOperacionais({ veiculoId: "v1", data: "2026-12-20", litros: 300, valorTotal: 2100 });
    const corrigido = calcularHashDadosOperacionais({ veiculoId: "v1", data: "2026-12-20", litros: 280, valorTotal: 2100 });
    expect(original).not.toBe(corrigido);
  });

  it("ignora campos de contexto e flags de confirmação do próprio modelo no cálculo do hash", async () => {
    const { calcularHashDadosOperacionais } = await import("./operationalConfirmationGate");
    const semFlags = calcularHashDadosOperacionais({ veiculoId: "v1", litros: 300 });
    const comFlagsDeContexto = calcularHashDadosOperacionais({
      veiculoId: "v1", litros: 300,
      userId: "user-1", companyId: "empresa-1", conversationId: "conv-1", sourceMessageId: "msg-1",
      confirmacao: true, confirmadoPeloUsuario: true,
    });
    expect(semFlags).toBe(comFlagsDeContexto);
  });
});

describe("exigeConfirmacaoOperacional", () => {
  it("exige confirmação para gerenciar_abastecimento em CRIAR/ATUALIZAR/EXCLUIR", async () => {
    const { exigeConfirmacaoOperacional } = await import("./operationalConfirmationGate");
    expect(exigeConfirmacaoOperacional("gerenciar_abastecimento", "CRIAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_abastecimento", "ATUALIZAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_abastecimento", "EXCLUIR")).toBe(true);
  });

  it("NÃO exige confirmação para modos de leitura (LISTAR/CONSULTAR_CONSUMO_MEDIO)", async () => {
    const { exigeConfirmacaoOperacional } = await import("./operationalConfirmationGate");
    expect(exigeConfirmacaoOperacional("gerenciar_abastecimento", "LISTAR")).toBe(false);
    expect(exigeConfirmacaoOperacional("gerenciar_abastecimento", "CONSULTAR_CONSUMO_MEDIO")).toBe(false);
  });

  it("exige confirmação para registrar_despesa/registrar_receita em REGISTRAR/ATUALIZAR/EXCLUIR, não em CONSULTAR", async () => {
    const { exigeConfirmacaoOperacional } = await import("./operationalConfirmationGate");
    expect(exigeConfirmacaoOperacional("registrar_despesa", "REGISTRAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("registrar_despesa", "CONSULTAR")).toBe(false);
    expect(exigeConfirmacaoOperacional("registrar_receita", "REGISTRAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("registrar_receita", "CONSULTAR")).toBe(false);
  });

  it("exige confirmação para gerenciar_manutencao em CRIAR/ATUALIZAR/CONCLUIR/CANCELAR, não em LISTAR", async () => {
    const { exigeConfirmacaoOperacional } = await import("./operationalConfirmationGate");
    expect(exigeConfirmacaoOperacional("gerenciar_manutencao", "CRIAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_manutencao", "ATUALIZAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_manutencao", "CONCLUIR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_manutencao", "CANCELAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_manutencao", "LISTAR")).toBe(false);
  });

  it("exige confirmação para gerenciar_pneu_veiculo em CRIAR/ATUALIZAR_KM/DESMONTAR, não em LISTAR", async () => {
    const { exigeConfirmacaoOperacional } = await import("./operationalConfirmationGate");
    expect(exigeConfirmacaoOperacional("gerenciar_pneu_veiculo", "CRIAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_pneu_veiculo", "ATUALIZAR_KM")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_pneu_veiculo", "DESMONTAR")).toBe(true);
    expect(exigeConfirmacaoOperacional("gerenciar_pneu_veiculo", "LISTAR")).toBe(false);
  });

  it("NÃO exige confirmação para ferramentas administrativas fora do catálogo desta entrega (ex.: gerenciar_veiculo)", async () => {
    const { exigeConfirmacaoOperacional } = await import("./operationalConfirmationGate");
    expect(exigeConfirmacaoOperacional("gerenciar_veiculo", "CRIAR")).toBe(false);
  });

  it("devolve false com segurança quando modo não é string (nunca lança)", async () => {
    const { exigeConfirmacaoOperacional } = await import("./operationalConfirmationGate");
    expect(exigeConfirmacaoOperacional("gerenciar_abastecimento", undefined)).toBe(false);
    expect(exigeConfirmacaoOperacional("gerenciar_abastecimento", 123)).toBe(false);
  });
});

describe("resolverConfirmacaoOperacional", () => {
  it("chama a RPC resolve_operational_confirmation com o hash calculado e os identificadores corretos", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ decision: "PENDING_NEW", pending_id: "pend-1" }], error: null });
    const { resolverConfirmacaoOperacional } = await import("./operationalConfirmationGate");

    const resultado = await resolverConfirmacaoOperacional({ rpc } as never, {
      companyId: "empresa-1", userId: "user-1", conversationId: "conv-1",
      toolName: "gerenciar_abastecimento", modo: "CRIAR",
      inputData: { veiculoId: "v1", data: "2026-12-20", litros: 300, valorTotal: 2100 },
      messageId: "msg-1",
    });

    expect(rpc).toHaveBeenCalledWith("resolve_operational_confirmation", expect.objectContaining({
      p_company_id: "empresa-1", p_user_id: "user-1", p_conversation_id: "conv-1",
      p_tool_name: "gerenciar_abastecimento", p_modo: "CRIAR", p_message_id: "msg-1",
      p_input_data: { veiculoId: "v1", data: "2026-12-20", litros: 300, valorTotal: 2100 },
    }));
    expect(typeof rpc.mock.calls[0][1].p_input_hash).toBe("string");
    expect(resultado).toEqual({ decision: "PENDING_NEW", pendingId: "pend-1" });
  });

  it("lida com a RPC devolvendo um único objeto (não array) sem quebrar", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { decision: "EXECUTE", pending_id: "pend-2" }, error: null });
    const { resolverConfirmacaoOperacional } = await import("./operationalConfirmationGate");

    const resultado = await resolverConfirmacaoOperacional({ rpc } as never, {
      companyId: "empresa-1", userId: "user-1", conversationId: "conv-1",
      toolName: "gerenciar_abastecimento", modo: "CRIAR", inputData: { litros: 300 }, messageId: "msg-2",
    });

    expect(resultado).toEqual({ decision: "EXECUTE", pendingId: "pend-2" });
  });

  it("propaga o erro da RPC (chamador decide o fallback — nunca engole silenciosamente uma falha de verificação de confirmação)", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "falhou" } });
    const { resolverConfirmacaoOperacional } = await import("./operationalConfirmationGate");

    await expect(
      resolverConfirmacaoOperacional({ rpc } as never, {
        companyId: "empresa-1", userId: "user-1", conversationId: "conv-1",
        toolName: "gerenciar_abastecimento", modo: "CRIAR", inputData: { litros: 300 }, messageId: "msg-3",
      })
    ).rejects.toBeTruthy();
  });
});
