import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlgorithmSelector } from './components/AlgorithmSelector';
import { BenchmarkModal } from './components/BenchmarkModal';
import { ControlDeck } from './components/ControlDeck';
import { Header } from './components/Header';
import { PlannerCanvas } from './components/PlannerCanvas';
import { TheoryModal } from './components/TheoryModal';
import { DEFAULT_PARAMS, runPlanningAlgorithm } from './engine/algorithms';
import { clamp } from './engine/geometry';
import { MAP_HEIGHT, MAP_WIDTH, PRESET_MAPS } from './engine/maps';
import {
  AlgorithmId,
  AllAlgorithmParams,
  Obstacle,
  Point,
  ToolMode,
} from './types/planning';

function clonePreset(mapId: string) {
  const preset = PRESET_MAPS.find((m) => m.id === mapId) ?? PRESET_MAPS[0];
  return {
    id: preset.id,
    start: { ...preset.start },
    goal: { ...preset.goal },
    obstacles: preset.obstacles.map((o) => ({
      id: o.id,
      isCustom: o.isCustom,
      vertices: o.vertices.map((v) => ({ ...v })),
    })),
  };
}

export default function App() {
  const initialMap = useMemo(() => clonePreset(PRESET_MAPS[0].id), []);

  const [activeMapId, setActiveMapId] = useState<string>(initialMap.id);
  const [start, setStart] = useState<Point>(initialMap.start);
  const [goal, setGoal] = useState<Point>(initialMap.goal);
  const [obstacles, setObstacles] = useState<Obstacle[]>(initialMap.obstacles);

  const [algorithmId, setAlgorithmId] = useState<AlgorithmId>('bug2');
  const [params, setParams] = useState<AllAlgorithmParams>(DEFAULT_PARAMS);
  const [toolMode, setToolMode] = useState<ToolMode>('interact');

  // Playback animation state (defaults to 1 so complete path is immediately visible)
  const [isPlaying, setIsPlaying] = useState(false);
  const [animProgress, setAnimProgress] = useState(1);
  const [animSpeed, setAnimSpeed] = useState(1);

  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [theoryOpen, setTheoryOpen] = useState(false);

  const result = useMemo(
    () =>
      runPlanningAlgorithm(
        algorithmId,
        start,
        goal,
        obstacles,
        MAP_WIDTH,
        MAP_HEIGHT,
        params
      ),
    [algorithmId, start, goal, obstacles, params]
  );

  // Smooth requestAnimationFrame loop for playback
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      lastTimeRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }

    const durationMs =
      algorithmId === 'random_tree'
        ? 4500
        : Math.max(1800, Math.min(6000, result.metrics.pathLength * 5));

    const tick = (now: number) => {
      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
      }
      const dt = now - lastTimeRef.current;
      lastTimeRef.current = now;

      setAnimProgress((prev) => {
        const next = prev + (dt * animSpeed) / durationMs;
        if (next >= 1) {
          setIsPlaying(false);
          return 1;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, animSpeed, algorithmId, result.metrics.pathLength]);

  const handleSelectMap = useCallback((mapId: string) => {
    const next = clonePreset(mapId);
    setActiveMapId(next.id);
    setStart(next.start);
    setGoal(next.goal);
    setObstacles(next.obstacles);
    setIsPlaying(false);
    setAnimProgress(1);
  }, []);

  const handleResetMap = useCallback(() => {
    handleSelectMap(activeMapId);
    setToolMode('interact');
  }, [activeMapId, handleSelectMap]);

  const handleSelectAlgorithm = useCallback((id: AlgorithmId) => {
    setAlgorithmId(id);
    setIsPlaying(false);
    setAnimProgress(1);
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && animProgress >= 0.995) {
        setAnimProgress(0);
      }
      return !prev;
    });
  }, [animProgress]);

  const handleResetAnim = useCallback(() => {
    setIsPlaying(false);
    setAnimProgress(0);
  }, []);

  const handleScrubAnim = useCallback((p: number) => {
    setIsPlaying(false);
    setAnimProgress(clamp(p, 0, 1));
  }, []);

  const handleStepAnim = useCallback((delta: number) => {
    setIsPlaying(false);
    setAnimProgress((prev) => clamp(prev + delta, 0, 1));
  }, []);

  const handleMoveObstacle = useCallback((id: string, dx: number, dy: number) => {
    setObstacles((prev) =>
      prev.map((obs) => {
        if (obs.id !== id) return obs;
        // Clamp delta so obstacle remains inside map
        let minX = Infinity,
          maxX = -Infinity,
          minY = Infinity,
          maxY = -Infinity;
        for (const v of obs.vertices) {
          if (v.x < minX) minX = v.x;
          if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y;
          if (v.y > maxY) maxY = v.y;
        }
        const safeDx = clamp(dx, -minX, MAP_WIDTH - maxX);
        const safeDy = clamp(dy, -minY, MAP_HEIGHT - maxY);
        return {
          ...obs,
          vertices: obs.vertices.map((v) => ({
            x: v.x + safeDx,
            y: v.y + safeDy,
          })),
        };
      })
    );
  }, []);

  const handleAddObstacle = useCallback((vertices: Point[]) => {
    const newObs: Obstacle = {
      id: `custom_${Date.now()}`,
      isCustom: true,
      vertices,
    };
    setObstacles((prev) => [...prev, newObs]);
  }, []);

  const handleDeleteObstacle = useCallback((id: string) => {
    setObstacles((prev) => prev.filter((o) => o.id !== id));
  }, []);

  const handleClearCustomObstacles = useCallback(() => {
    setObstacles((prev) => prev.filter((o) => !o.isCustom));
  }, []);

  const handleClearAllObstacles = useCallback(() => {
    setObstacles([]);
  }, []);

  const handleResetParams = useCallback(() => {
    setParams((prev) => ({
      ...prev,
      [algorithmId]: { ...DEFAULT_PARAMS[algorithmId] },
    }));
  }, [algorithmId]);

  const handleExportMap = useCallback(() => {
    const payload = {
      mapId: activeMapId,
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      start,
      goal,
      obstacles,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `motoplan-${activeMapId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }, [activeMapId, start, goal, obstacles]);

  const canPlay =
    result.path.length >= 2 ||
    (algorithmId === 'random_tree' && (result.overlays.treeEdges?.length ?? 0) > 0);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        isPlaying={isPlaying}
        canPlay={canPlay}
        onTogglePlay={handleTogglePlay}
        onOpenBenchmark={() => setBenchmarkOpen(true)}
        onOpenTheory={() => setTheoryOpen(true)}
        onExportMap={handleExportMap}
        onResetMap={handleResetMap}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-4">
        {/* Top Workspace Row: Headline + Algorithm Selector */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Pianificazione del moto su mappa poligonale
            </h1>
            <p className="text-xs text-slate-500">
              Trascina S e G, sposta o disegna ostacoli poligonali e confronta gli algoritmi in tempo reale.
            </p>
          </div>
          <AlgorithmSelector
            activeAlgorithm={algorithmId}
            onSelect={handleSelectAlgorithm}
          />
        </div>

        {/* Two-Zone Sandbox Layout: Interactive Canvas Stage (65%) + Control Deck (35%) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8">
            <PlannerCanvas
              width={MAP_WIDTH}
              height={MAP_HEIGHT}
              start={start}
              goal={goal}
              obstacles={obstacles}
              algorithmId={algorithmId}
              result={result}
              toolMode={toolMode}
              animProgress={animProgress}
              showHeatmap={params.potential_field.showHeatmap}
              showContours={params.potential_field.showContours}
              showVectors={params.potential_field.showVectors}
              onChangeToolMode={setToolMode}
              onUpdateStart={setStart}
              onUpdateGoal={setGoal}
              onMoveObstacle={handleMoveObstacle}
              onAddObstacle={handleAddObstacle}
              onDeleteObstacle={handleDeleteObstacle}
            />
          </div>

          <div className="lg:col-span-4">
            <ControlDeck
              activeMapId={activeMapId}
              onSelectMap={handleSelectMap}
              hasCustomObstacles={obstacles.some((o) => o.isCustom)}
              hasAnyObstacles={obstacles.length > 0}
              onClearCustomObstacles={handleClearCustomObstacles}
              onClearAllObstacles={handleClearAllObstacles}
              algorithmId={algorithmId}
              params={params}
              onChangeParams={setParams}
              onResetParams={handleResetParams}
              result={result}
              isPlaying={isPlaying}
              animProgress={animProgress}
              animSpeed={animSpeed}
              onTogglePlay={handleTogglePlay}
              onResetAnim={handleResetAnim}
              onScrubAnim={handleScrubAnim}
              onStepAnim={handleStepAnim}
              onChangeSpeed={setAnimSpeed}
            />
          </div>
        </div>
      </main>

      <BenchmarkModal
        isOpen={benchmarkOpen}
        onClose={() => setBenchmarkOpen(false)}
        start={start}
        goal={goal}
        obstacles={obstacles}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        params={params}
        activeAlgorithm={algorithmId}
        onSelectAlgorithm={handleSelectAlgorithm}
      />

      <TheoryModal
        isOpen={theoryOpen}
        onClose={() => setTheoryOpen(false)}
      />
    </div>
  );
}
