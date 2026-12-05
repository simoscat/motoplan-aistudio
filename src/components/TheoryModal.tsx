import React from 'react';
import { X } from 'lucide-react';
import { ALGORITHMS_META } from '../engine/algorithms';

interface TheoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const THEORY_DETAILS: Record<string, { pros: string; cons: string; formula: string }> = {
  bug2: {
    formula: 'Leave se: q ∈ M-line e d(q, G) < d(H_i, G)',
    pros: 'Richiede solo sensori locali di contatto; memoria minima.',
    cons: 'Non calcola il percorso più breve; costretto a costeggiare i bordi.',
  },
  cell_decomposition: {
    formula: 'C_free = ⋃ T_i  (trapezi verticali da sweep-line)',
    pros: 'Completo ed esatto per ambienti poligonali 2D.',
    cons: 'Il grafo sui centroidi può produrre traiettorie spezzate senza smoothing.',
  },
  random_tree: {
    formula: 'q_new = q_near + δ · (q_rand − q_near) / ‖q_rand − q_near‖',
    pros: 'Scala bene anche in spazi complessi e ad alta dimensione.',
    cons: 'Percorsi sub-ottimi e dipendenti dal seed casuale.',
  },
  potential_field: {
    formula: 'U(q) = U_att(q) + U_rep(q),  F(q) = −∇U(q)',
    pros: 'Controllo continuo e reattivo con buona distanza dagli ostacoli.',
    cons: 'Soggetto a minimi locali in ostacoli concavi (es. trappole a U).',
  },
  voronoi: {
    formula: 'GVD = { q ∈ C_free : ∃ o_i ≠ o_j, d(q, o_i) = d(q, o_j) = min d(q, O) }',
    pros: 'Massimizza il margine di sicurezza (clearance) dagli ostacoli.',
    cons: 'Traiettorie più lunghe rispetto al percorso euclideo minimo.',
  },
  roadmap: {
    formula: 'G = (V, E),  (u, v) ∈ E ⇔ seg(u, v) ∩ int(O) = ∅',
    pros: 'Il Grafo di Visibilità garantisce il cammino euclideo più breve in 2D.',
    cons: 'Sfiora i vertici degli ostacoli se non si impone un margine di sicurezza.',
  },
};

export const TheoryModal: React.FC<TheoryModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="theory-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[85vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="theory-title" className="text-base font-semibold text-slate-900">
              Guida agli Algoritmi di Motion Planning
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sintesi dei sei approcci implementati per robot puntiforme su mappe poligonali.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi guida"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {ALGORITHMS_META.map((alg, idx) => {
            const detail = THEORY_DETAILS[alg.id];
            return (
              <article
                key={alg.id}
                className="flex flex-col gap-2 p-4 border border-slate-200 rounded-lg bg-slate-50/50"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    0{idx + 1}. {alg.name}
                  </h3>
                  <span className="text-xs text-slate-500">{alg.completeness}</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{alg.description}</p>
                <div className="font-mono text-[11px] text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-1.5">
                  {detail.formula}
                </div>
                <div className="text-xs text-slate-600 flex flex-col gap-1 pt-1">
                  <span>
                    <strong className="text-emerald-700 font-semibold">Pro:</strong> {detail.pros}
                  </span>
                  <span>
                    <strong className="text-amber-700 font-semibold">Limiti:</strong> {detail.cons}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
