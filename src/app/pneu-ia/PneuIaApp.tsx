'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { TireMonitoringHub } from '@/app/acompanhamento-pneus/TireMonitoringHub';
import { pneuIaModules, scrapLoss, statusLabel, type PneuIaModule } from '@/lib/pneuIa/modules';
import styles from './pneuIa.module.css';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
type Tab = 'painel' | 'pneus' | 'sucata' | string;

export function PneuIaApp({ live }: { live: boolean }) {
  const [tab, setTab] = useState<Tab>('painel');
  const current = pneuIaModules.find((m) => m.id === tab);
  return (
    <div className={styles.app}>
      <header className={styles.top}>
        <div>
          <p className={styles.eyebrow}>RODOCORE · PNEU IA</p>
          <h1>Pneu IA</h1>
          <p className={styles.lead}>Mostra ao gestor onde a frota está perdendo dinheiro em pneu, com dado real.</p>
        </div>
        <div className={styles.mode}>
          {live ? <span className={styles.live}>Dados reais da RodoCore</span> : <><span className={styles.demo}>Demonstração · dados fictícios</span><Link href="/login?next=/pneu-ia">Entrar com a conta RodoCore</Link></>}
        </div>
      </header>
      <nav className={styles.tabs} aria-label="Módulos do Pneu IA">
        <button aria-pressed={tab === 'painel'} onClick={() => setTab('painel')}>Visão geral</button>
        {pneuIaModules.map((m) => <button key={m.id} aria-pressed={tab === m.id} onClick={() => setTab(m.id)}>{m.title}</button>)}
      </nav>
      <main className={styles.main}>
        {tab === 'painel' && <Overview open={setTab} />}
        {tab === 'pneus' && <section className={styles.hub}><TireMonitoringHub demo={!live} /></section>}
        {current && current.id !== 'pneus' && <ModuleView module={current} />}
      </main>
      <footer className={styles.footer}>Versão de teste · nenhum envio automático ativo · Z-API e n8n entram nas próximas etapas.</footer>
    </div>
  );
}

function Overview({ open }: { open: (t: Tab) => void }) {
  const counts = useMemo(() => ({
    pronto: pneuIaModules.filter((m) => m.status === 'pronto').length,
    parcial: pneuIaModules.filter((m) => m.status === 'parcial').length,
    planejado: pneuIaModules.filter((m) => m.status === 'planejado').length,
  }), []);
  return (
    <>
      <div className={styles.stats}>
        <div><strong>{counts.pronto}</strong><span>pronto</span></div>
        <div><strong>{counts.parcial}</strong><span>com parte pronta</span></div>
        <div><strong>{counts.planejado}</strong><span>a construir</span></div>
      </div>
      <h2 className={styles.h2}>Como funciona</h2>
      <ol className={styles.flow}>
        <li><b>Motorista</b> responde no WhatsApp com foto e km, sem abrir aplicativo.</li>
        <li><b>Pneu IA</b> lê as fotos, registra no caminhão e calcula o custo.</li>
        <li><b>Gestor</b> recebe o resumo: onde está perdendo dinheiro, em R$.</li>
      </ol>
      <h2 className={styles.h2}>Módulos</h2>
      <div className={styles.grid}>
        {pneuIaModules.map((m) => (
          <button key={m.id} className={styles.card} onClick={() => open(m.id)}>
            <span className={styles[m.status]}>{statusLabel[m.status]}</span>
            <strong>{m.title}</strong>
            <small>{m.summary}</small>
          </button>
        ))}
      </div>
    </>
  );
}

function ModuleView({ module: m }: { module: PneuIaModule }) {
  return (
    <section className={styles.box}>
      <span className={styles[m.status]}>{statusLabel[m.status]}</span>
      <h2 className={styles.h2}>{m.title}</h2>
      <p>{m.summary}</p>
      <div className={styles.cols}>
        <div><h3>Já existe no módulo de pneus</h3><ul>{m.ready.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <div><h3>Falta construir</h3><ul>{m.missing.map((x) => <li key={x}>{x}</li>)}</ul></div>
        {m.integrations.length > 0 && <div><h3>Integrações</h3><ul>{m.integrations.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      </div>
      {m.id === 'sucata' && <ScrapCalculator />}
    </section>
  );
}

function ScrapCalculator() {
  const [v, setV] = useState({ cost: 2200, originalDepth: 18, removedDepth: 9, minDepth: 3 });
  const r = scrapLoss(v);
  const field = (name: keyof typeof v, label: string, step = '0.1') => (
    <label>{label}<input type="number" min="0" step={step} value={v[name]} onChange={(e) => setV({ ...v, [name]: Number(e.target.value) })} /></label>
  );
  return (
    <div className={styles.calc}>
      <h3>Prévia · quanto ficou no pneu retirado</h3>
      <div className={styles.calcGrid}>
        {field('cost', 'Custo do pneu (R$)', '1')}
        {field('originalDepth', 'Sulco novo (mm)')}
        {field('removedDepth', 'Sulco ao retirar (mm)')}
        {field('minDepth', 'Sulco mínimo para recapar (mm)')}
      </div>
      <p className={styles.result}>{r ? <>Perdido: <strong>{brl(r.lost)}</strong> ({r.lostPercent}% da borracha útil)</> : 'Confira os valores.'}</p>
      <small>Regra provisória para validar com você: causa provável e precaução entram quando a tabela de causas estiver definida.</small>
    </div>
  );
}
