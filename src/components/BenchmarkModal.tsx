import React, { useMemo } from 'react';
import { CheckCircle2, AlertTriangle, X, XCircle } from 'lucide-react';
import { ALGORITHMS_META, runPlanningAlgorithm } from '../engine/algorithms';
import {
  AlgorithmId,
  AllAlgorithmParams,
  Obstacle,
  Point,
} from '../types/planning';

interface BenchmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
  start: Point;
  goal: Point;
  obstacles: Obstacle[];
  width: number;
  height: number;
  params: AllAlgorithmParams;
  activeAlgorithm: AlgorithmId;
  onSelectAlgorithm: (id: AlgorithmId) => void;
}

export const BenchmarkModal: React.FC<BenchmarkModalProps> = ({
  isOpen,
  onClose,
  start,
  goal,
  obstacles,
  width,
  height,
  params,
  activeAlgorithm,
  onSelectAlgorithm,
}) => {
  const rows = useMemo(() => {
    if (!isOpen) return [];
    return ALGORITHMS_META.map((meta) => {
      const res = runPlanningAlgorithm(
        meta.id,
        start,
        goal,
        obstacles,
        width,
        height,
        params
      );
      return { meta, res };
    });
  }, [isOpen, start, goal, obstacles, width, height, params]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="benchmark-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="benchmark-title" className="text-base font-semibold text-slate-900">
              Confronto tra tutti gli algoritmi sulla mappa corrente
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Clicca su una riga per attivare quell&apos;algoritmo nell&apos;area di simulazione.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi confronto"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Algoritmo</th>
                <th className="py-3 px-4">Stato</th>
                <th className="py-3 px-4 text-right">Lunghezza</th>
                <th className="py-3 px-4 text-right">Clearance min.</th>
                <th className="py-3 px-4 text-right">Esplorazione</th>
                <th className="py-3 px-4 text-right">Tempo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.map(({ meta, res }) => {
                const isSelected = meta.id === activeAlgorithm;
                const ok = res.status === 'success';
                return (
                  <tr
                    key={meta.id}
                    onClick={() => {
                      onSelectAlgorithm(meta.id);
                      onClose();
                    }}
                    className={`transition-colors cursor-pointer ${
                      isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{meta.name}</div>
                      <div className="text-slate-500">{meta.category}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          ok
                            ? 'text-emerald-700'
                            : res.status === 'local_minimum'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : res.status === 'local_minimum' ? (
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {ok
                            ? 'Trovato'
                            : res.status === 'local_minimum'
                            ? 'Minimo locale'
                            : 'Fallito'}
                        </span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {ok ? `${res.metrics.pathLength.toFixed(1)} px` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {ok && Number.isFinite(res.metrics.minClearance)
                        ? `${res.metrics.minClearance.toFixed(1)} px`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {res.metrics.exploredCount} {res.metrics.exploredLabel.toLowerCase()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {res.metrics.computationTimeMs.toFixed(2)} ms
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
