import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("./actions", () => ({ criarCheckoutAction: vi.fn() }));
import { CheckoutGate } from "./CheckoutGate";
import { PLANOS_AUTOATENDIMENTO } from "@/lib/mercadopago/catalog";

describe("contratação: meios visíveis em todas as ofertas", () => {
  it.each(PLANOS_AUTOATENDIMENTO)("%s oferece Pix, crédito e débito com ressalva", (plano) => {
    const html = renderToStaticMarkup(React.createElement(CheckoutGate, { checkoutToken: "test-only", companyName: "Empresa de teste", planoPreSelecionado: plano }));
    if (!plano.startsWith("INDIVIDUAL")) {
      expect(html).toContain("Solicitar configuração com Rafael");
      expect(html).toContain("wa.me/5541997295836");
      expect(html).not.toContain("Forma de pagamento");
      expect(html).not.toContain("Ir para pagamento");
      return;
    }
    expect(html).toContain("Cartão de crédito");
    expect(html).toContain("Cartão de débito");
    expect(html).toContain("Pix");
    expect(html).toContain("Somente cartões disponibilizados pelo Mercado Pago");
    if (plano.includes("MENSAL")) expect(html).toContain("Crédito com renovação automática");
    else expect(html).not.toContain("Crédito com renovação automática");
  });
});

/** Extrai o <label> inteiro de uma opção de método pelo value do radio, pra conferir se está marcada (checked). */
function extrairOpcao(html: string, value: string): string {
  const inicio = html.indexOf(`value="${value}"`);
  if (inicio === -1) throw new Error(`opção ${value} não encontrada`);
  const fimLabelAnterior = html.lastIndexOf("<label", inicio);
  const fimLabel = html.indexOf("</label>", inicio);
  return html.slice(fimLabelAnterior, fimLabel);
}

describe("metodoPreSelecionado (novo, Pix mensal avulso) — só pré-seleciona, nunca pula a escolha", () => {
  it("sem metodoPreSelecionado, Individual mensal continua pré-marcando 'Crédito com renovação automática' — regressão", () => {
    const html = renderToStaticMarkup(React.createElement(CheckoutGate, { checkoutToken: "t", companyName: "Empresa", planoPreSelecionado: "INDIVIDUAL_MENSAL" }));
    expect(extrairOpcao(html, "recorrente")).toContain("checked");
    expect(extrairOpcao(html, "pix")).not.toContain("checked");
  });

  it("com metodoPreSelecionado='pix' e plano mensal, Pix vem pré-marcado em vez de 'recorrente'", () => {
    const html = renderToStaticMarkup(React.createElement(CheckoutGate, { checkoutToken: "t", companyName: "Empresa", planoPreSelecionado: "INDIVIDUAL_MENSAL", metodoPreSelecionado: "pix" }));
    expect(extrairOpcao(html, "pix")).toContain("checked");
    expect(extrairOpcao(html, "recorrente")).not.toContain("checked");
    // Continua mostrando TODAS as opções — nunca pula a escolha nem a validação.
    expect(html).toContain("Cartão de crédito");
    expect(html).toContain("Cartão de débito");
    expect(html).toContain("Crédito com renovação automática");
  });

  it("metodoPreSelecionado é ignorado quando o plano inicial é anual (o método aí já vem do sufixo da própria chave do plano)", () => {
    const html = renderToStaticMarkup(React.createElement(CheckoutGate, { checkoutToken: "t", companyName: "Empresa", planoPreSelecionado: "INDIVIDUAL_ANUAL_PARCELADO", metodoPreSelecionado: "pix" }));
    expect(extrairOpcao(html, "credito")).toContain("checked");
    expect(extrairOpcao(html, "pix")).not.toContain("checked");
  });
});
