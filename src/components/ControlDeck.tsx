import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipBack,
  SkipForward,
  Trash,
  XCircle,
} from 'lucide-react';
import { ALGORITHMS_META } from '../engine/algorithms';
import { PRESET_MAPS } from '../engine/maps';
import {
  AlgorithmId,
  AllAlgorithmParams,
  PlanningResult,
} from '../types/planning';

interface ControlDeckProps {
  activeMapId: string;
  onSelectMap: (mapId: string) => void;
  hasCustomObstacles: boolean;
  hasAnyObstacles: boolean;
  onClearCustomObstacles: () => void;
  onClearAllObstacles: () => void;
  algorithmId: AlgorithmId;
  params: AllAlgorithmParams;
  onChangeParams: (next: AllAlgorithmParams) => void;
  onResetParams: () => void;
  result: PlanningResult;
  isPlaying: boolean;
  animProgress: number;
  animSpeed: number;
  onTogglePlay: () => void;
  onResetAnim: () => void;
  onScrubAnim: (progress: number) => void;
  onStepAnim: (delta: number) => void;
  onChangeSpeed: (speed: number) => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  displayValue,
  min,
  max,
  step,
  onChange,
}) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-slate-700">{label}</span>
      <span className="font-mono font-medium text-slate-900 tabular-nums">
        {displayValue}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="studio-slider w-full"
    />
  </div>
);

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
    <span className="text-xs font-medium text-slate-700">{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${
        checked ? 'bg-sky-600' : 'bg-slate-300'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-1'
        }`}
      />
    </button>
  </label>
);

export const ControlDeck: React.FC<ControlDeckProps> = ({
  activeMapId,
  onSelectMap,
  hasCustomObstacles,
  hasAnyObstacles,
  onClearCustomObstacles,
  onClearAllObstacles,
  algorithmId,
  params,
  onChangeParams,
  onResetParams,
  result,
  isPlaying,
  animProgress,
  animSpeed,
  onTogglePlay,
  onResetAnim,
  onScrubAnim,
  onStepAnim,
  onChangeSpeed,
}) => {
  const meta = ALGORITHMS_META.find((m) => m.id === algorithmId)!;

  const statusConfig = (() => {
    switch (result.status) {
      case 'success':
        return {
          icon: CheckCircle2,
          color: 'text-emerald-700',
          bg: 'bg-emerald-50 border-emerald-200',
          label: 'Percorso valido',
        };
      case 'local_minimum':
        return {
          icon: AlertTriangle,
          color: 'text-amber-800',
          bg: 'bg-amber-50 border-amber-200',
          label: 'Minimo locale',
        };
      case 'invalid_start_goal':
        return {
          icon: XCircle,
          color: 'text-red-800',
          bg: 'bg-red-50 border-red-200',
          label: 'Posizione non valida',
        };
      default:
        return {
          icon: AlertTriangle,
          color: 'text-red-800',
          bg: 'bg-red-50 border-red-200',
          label: 'Obiettivo non raggiunto',
        };
    }
  })();

  const StatusIcon = statusConfig.icon;
  const canAnimate =
    result.path.length >= 2 ||
    (algorithmId === 'random_tree' && (result.overlays.treeEdges?.length ?? 0) > 0);

  return (
    <aside className="flex flex-col gap-5 bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
      {/* 1. Scenario / Map Selection */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Mappa Poligonale</h2>
          <div className="flex items-center gap-2">
            {hasCustomObstacles && (
              <button
                type="button"
                onClick={onClearCustomObstacles}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
              >
                Rimuovi personalizzati
              </button>
            )}
            {hasAnyObstacles && (
              <button
                type="button"
                onClick={onClearAllObstacles}
                title="Svuota tutti gli ostacoli"
                className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800 cursor-pointer"
              >
                <Trash className="w-3 h-3" aria-hidden="true" />
                <span>Svuota</span>
              </button>
            )}
          </div>
        </div>

        <select
          aria-label="Seleziona mappa predefinita"
          value={activeMapId}
          onChange={(e) => onSelectMap(e.target.value)}
          className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 cursor-pointer"
        >
          {PRESET_MAPS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-slate-500 leading-relaxed">
          {PRESET_MAPS.find((m) => m.id === activeMapId)?.subtitle}
        </p>
      </section>

      <hr className="border-slate-100" />

      {/* 2. Playback & Timeline */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Simulazione Robot</h2>
          <div className="flex items-center gap-1">
            {[0.5, 1, 2, 4].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onChangeSpeed(sp)}
                className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded transition-colors cursor-pointer ${
                  animSpeed === sp
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetAnim}
            disabled={!canAnimate}
            title="Riporta all'inizio"
            className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onStepAnim(-0.05)}
            disabled={!canAnimate}
            title="Passo indietro"
            className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!canAnimate}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pausa</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Riproduci</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => onStepAnim(0.05)}
            disabled={!canAnimate}
            title="Passo avanti"
            className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="range"
            aria-label="Avanzamento simulazione"
            min={0}
            max={1}
            step={0.005}
            value={animProgress}
            disabled={!canAnimate}
            onChange={(e) => onScrubAnim(parseFloat(e.target.value))}
            className="studio-slider flex-1"
          />
          <span className="text-xs font-mono text-slate-600 tabular-nums w-10 text-right">
            {Math.round(animProgress * 100)}%
          </span>
        </div>
      </section>

      <hr className="border-slate-100" />

      {/* 3. Algorithm-Specific Parameters */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Parametri Algoritmo</h2>
          <button
            type="button"
            onClick={onResetParams}
            className="text-xs font-medium text-sky-700 hover:text-sky-800 cursor-pointer"
          >
            Ripristina default
          </button>
        </div>

        {algorithmId === 'bug2' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-700">
                Direzione di aggiramento
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      bug2: { ...params.bug2, direction: 'ccw' },
                    })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    params.bug2.direction === 'ccw'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Antioraria (CCW)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      bug2: { ...params.bug2, direction: 'cw' },
                    })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    params.bug2.direction === 'cw'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Oraria (CW)
                </button>
              </div>
            </div>

            <SliderRow
              label="Passo di avanzamento"
              value={params.bug2.stepSize}
              displayValue={`${params.bug2.stepSize} px`}
              min={2}
              max={12}
              step={1}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  bug2: { ...params.bug2, stepSize: v },
                })
              }
            />
            <SliderRow
              label="Tolleranza M-line"
              value={params.bug2.mLineTolerance}
              displayValue={`${params.bug2.mLineTolerance} px`}
              min={2}
              max={14}
              step={1}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  bug2: { ...params.bug2, mLineTolerance: v },
                })
              }
            />
            <SliderRow
              label="Passi massimi"
              value={params.bug2.maxSteps}
              displayValue={`${params.bug2.maxSteps}`}
              min={500}
              max={6000}
              step={250}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  bug2: { ...params.bug2, maxSteps: v },
                })
              }
            />
          </div>
        )}

        {algorithmId === 'cell_decomposition' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-700">Stile traiettoria</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      cell_decomposition: {
                        ...params.cell_decomposition,
                        pathStyle: 'centroids',
                      },
                    })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    params.cell_decomposition.pathStyle === 'centroids'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Centri + Portali
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      cell_decomposition: {
                        ...params.cell_decomposition,
                        pathStyle: 'optimized',
                      },
                    })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    params.cell_decomposition.pathStyle === 'optimized'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ottimizzato
                </button>
              </div>
            </div>

            <ToggleRow
              label="Mostra celle trapezoidali"
              checked={params.cell_decomposition.showCells}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  cell_decomposition: {
                    ...params.cell_decomposition,
                    showCells: checked,
                  },
                })
              }
            />
            <ToggleRow
              label="Mostra grafo di adiacenza"
              checked={params.cell_decomposition.showDualGraph}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  cell_decomposition: {
                    ...params.cell_decomposition,
                    showDualGraph: checked,
                  },
                })
              }
            />
          </div>
        )}

        {algorithmId === 'random_tree' && (
          <div className="flex flex-col gap-3">
            <SliderRow
              label="Lunghezza passo (δ)"
              value={params.random_tree.stepSize}
              displayValue={`${params.random_tree.stepSize} px`}
              min={10}
              max={65}
              step={2}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  random_tree: { ...params.random_tree, stepSize: v },
                })
              }
            />
            <SliderRow
              label="Goal Bias"
              value={params.random_tree.goalBias}
              displayValue={`${Math.round(params.random_tree.goalBias * 100)}%`}
              min={0}
              max={0.5}
              step={0.05}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  random_tree: { ...params.random_tree, goalBias: v },
                })
              }
            />
            <SliderRow
              label="Iterazioni massime"
              value={params.random_tree.maxIterations}
              displayValue={`${params.random_tree.maxIterations}`}
              min={200}
              max={3000}
              step={100}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  random_tree: { ...params.random_tree, maxIterations: v },
                })
              }
            />
            <SliderRow
              label="Raggio aggancio obiettivo"
              value={params.random_tree.goalRadius}
              displayValue={`${params.random_tree.goalRadius} px`}
              min={12}
              max={80}
              step={2}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  random_tree: { ...params.random_tree, goalRadius: v },
                })
              }
            />
            <button
              type="button"
              onClick={() =>
                onChangeParams({
                  ...params,
                  random_tree: {
                    ...params.random_tree,
                    seed: params.random_tree.seed + 1,
                  },
                })
              }
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rigenera Albero (Seed #{params.random_tree.seed})</span>
            </button>
          </div>
        )}

        {algorithmId === 'potential_field' && (
          <div className="flex flex-col gap-3">
            <SliderRow
              label="Guadagno attrattivo (k_att)"
              value={params.potential_field.kAtt}
              displayValue={`${params.potential_field.kAtt.toFixed(1)}`}
              min={0.2}
              max={3.0}
              step={0.1}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  potential_field: { ...params.potential_field, kAtt: v },
                })
              }
            />
            <SliderRow
              label="Guadagno repulsivo (k_rep)"
              value={params.potential_field.kRep}
              displayValue={`${params.potential_field.kRep.toFixed(1)}`}
              min={0.1}
              max={4.0}
              step={0.1}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  potential_field: { ...params.potential_field, kRep: v },
                })
              }
            />
            <SliderRow
              label="Raggio influenza ostacoli (d₀)"
              value={params.potential_field.d0}
              displayValue={`${params.potential_field.d0} px`}
              min={20}
              max={160}
              step={5}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  potential_field: { ...params.potential_field, d0: v },
                })
              }
            />
            <SliderRow
              label="Passo discesa gradiente (α)"
              value={params.potential_field.stepSize}
              displayValue={`${params.potential_field.stepSize} px`}
              min={2}
              max={10}
              step={0.5}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  potential_field: { ...params.potential_field, stepSize: v },
                })
              }
            />
            <ToggleRow
              label="Mostra mappa di potenziale U(q)"
              checked={params.potential_field.showHeatmap}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  potential_field: {
                    ...params.potential_field,
                    showHeatmap: checked,
                  },
                })
              }
            />
            <ToggleRow
              label="Mostra curve di livello"
              checked={params.potential_field.showContours}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  potential_field: {
                    ...params.potential_field,
                    showContours: checked,
                  },
                })
              }
            />
            <ToggleRow
              label="Mostra vettori forza (-∇U)"
              checked={params.potential_field.showVectors}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  potential_field: {
                    ...params.potential_field,
                    showVectors: checked,
                  },
                })
              }
            />
          </div>
        )}

        {algorithmId === 'voronoi' && (
          <div className="flex flex-col gap-3">
            <SliderRow
              label="Risoluzione campionamento bordi"
              value={params.voronoi.sampleSpacing}
              displayValue={`${params.voronoi.sampleSpacing} px`}
              min={10}
              max={36}
              step={2}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  voronoi: { ...params.voronoi, sampleSpacing: v },
                })
              }
            />
            <SliderRow
              label="Distanza min. dagli ostacoli"
              value={params.voronoi.minClearance}
              displayValue={`${params.voronoi.minClearance} px`}
              min={0}
              max={24}
              step={1}
              onChange={(v) =>
                onChangeParams({
                  ...params,
                  voronoi: { ...params.voronoi, minClearance: v },
                })
              }
            />
            <ToggleRow
              label="Pota rami secondari morti"
              checked={params.voronoi.pruneSpurs}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  voronoi: { ...params.voronoi, pruneSpurs: checked },
                })
              }
            />
          </div>
        )}

        {algorithmId === 'roadmap' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-700">Tipo di Roadmap</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      roadmap: { ...params.roadmap, mode: 'visibility' },
                    })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    params.roadmap.mode === 'visibility'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Grafo Visibilità
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      roadmap: { ...params.roadmap, mode: 'prm' },
                    })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    params.roadmap.mode === 'prm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  PRM Casuale
                </button>
              </div>
            </div>

            {params.roadmap.mode === 'visibility' ? (
              <SliderRow
                label="Margine sicurezza dai vertici"
                value={params.roadmap.clearanceMargin}
                displayValue={`${params.roadmap.clearanceMargin} px`}
                min={0}
                max={18}
                step={1}
                onChange={(v) =>
                  onChangeParams({
                    ...params,
                    roadmap: { ...params.roadmap, clearanceMargin: v },
                  })
                }
              />
            ) : (
              <>
                <SliderRow
                  label="Campioni liberi (N)"
                  value={params.roadmap.prmSamples}
                  displayValue={`${params.roadmap.prmSamples} nodi`}
                  min={25}
                  max={220}
                  step={5}
                  onChange={(v) =>
                    onChangeParams({
                      ...params,
                      roadmap: { ...params.roadmap, prmSamples: v },
                    })
                  }
                />
                <SliderRow
                  label="Vicini per nodo (k)"
                  value={params.roadmap.prmNeighbors}
                  displayValue={`${params.roadmap.prmNeighbors}`}
                  min={3}
                  max={16}
                  step={1}
                  onChange={(v) =>
                    onChangeParams({
                      ...params,
                      roadmap: { ...params.roadmap, prmNeighbors: v },
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      roadmap: {
                        ...params.roadmap,
                        seed: params.roadmap.seed + 1,
                      },
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Rigenera PRM (Seed #{params.roadmap.seed})</span>
                </button>
              </>
            )}

            <ToggleRow
              label="Mostra tutti gli archi del grafo"
              checked={params.roadmap.showAllEdges}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  roadmap: { ...params.roadmap, showAllEdges: checked },
                })
              }
            />
          </div>
        )}
      </section>

      <hr className="border-slate-100" />

      {/* 4. Result Status & Quantitative Metrics */}
      <section className="flex flex-col gap-3">
        <div
          className={`flex items-start gap-2.5 p-3 border rounded-lg ${statusConfig.bg}`}
        >
          <StatusIcon className={`w-4 h-4 shrink-0 mt-0.5 ${statusConfig.color}`} />
          <div className="flex flex-col gap-0.5">
            <span className={`text-xs font-semibold ${statusConfig.color}`}>
              {statusConfig.label}
            </span>
            <p className="text-xs text-slate-700 leading-snug">
              {result.statusMessage}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
          <div className="flex flex-col">
            <dt className="text-slate-500">Lunghezza percorso</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              {result.metrics.pathLength > 0
                ? `${result.metrics.pathLength.toFixed(1)} px`
                : '—'}
            </dd>
          </div>
          <div className="flex flex-col">
            <dt className="text-slate-500">Tempo calcolo</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              {result.metrics.computationTimeMs.toFixed(2)} ms
            </dd>
          </div>
          <div className="flex flex-col">
            <dt className="text-slate-500">{result.metrics.exploredLabel}</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              {result.metrics.exploredCount}
            </dd>
          </div>
          <div className="flex flex-col">
            <dt className="text-slate-500">Distanza min. ostacoli</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              {Number.isFinite(result.metrics.minClearance)
                ? `${result.metrics.minClearance.toFixed(1)} px`
                : '∞'}
            </dd>
          </div>
        </dl>
      </section>

      <hr className="border-slate-100" />

      {/* 5. Concise Algorithm Concept */}
      <section className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="font-semibold text-slate-800">{meta.name}</span>
          <span aria-hidden="true">·</span>
          <span>{meta.category}</span>
          <span aria-hidden="true">·</span>
          <span>{meta.completeness}</span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">{meta.description}</p>
      </section>
    </aside>
  );
};
