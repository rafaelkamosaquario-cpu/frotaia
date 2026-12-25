import { createClient } from "@/lib/supabase/server";
import { tireCaseAccess } from "@/services/supabase/tireCaseAccess";
import { PneuIaApp } from "./PneuIaApp";

export const dynamic = "force-dynamic";

/**
 * Pneu IA v1. Com a conta RodoCore (mesma permissão do acompanhamento de
 * pneus) mostra os dados reais; sem ela, abre em demonstração com dados
 * fictícios, sem banco e sem envio.
 */
export default async function PneuIaPage() {
  let live = false;
  try {
    const db = await createClient();
    const { data: { user } } = await db.auth.getUser();
    live = !!user && !!(await tireCaseAccess());
  } catch {
    live = false;
  }
  return <PneuIaApp live={live} />;
}
