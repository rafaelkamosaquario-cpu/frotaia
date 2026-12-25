import { PneuIaApp } from "./PneuIaApp";

/**
 * Pneu IA: produto separado, com cadastro próprio (cliente → empresa →
 * veículos → pneus) no mesmo formato do módulo de pneus da RodoCore.
 * Não lê os dados da RodoCore.
 */
export default function PneuIaPage() {
  return <PneuIaApp />;
}
