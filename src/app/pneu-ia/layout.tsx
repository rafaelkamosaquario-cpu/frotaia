import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Pneu IA · RodoCore",
  description: "Gestão de pneus com IA: onde a frota está perdendo dinheiro em pneu.",
  manifest: "/pneu-ia.webmanifest",
  appleWebApp: { title: "Pneu IA", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#0b1628" };

/** App separado (PWA próprio), no mesmo padrão do Individual em "/". */
export default function PneuIaLayout({ children }: { children: React.ReactNode }) {
  return <div className="frota-panel frota-refined min-h-dvh bg-background text-foreground">{children}</div>;
}
