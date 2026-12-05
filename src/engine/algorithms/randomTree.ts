import {
  Obstacle,
  PlanningResult,
  Point,
  RandomTreeParams,
  TreeEdge,
} from '../../types/planning';
import {
  computeMinClearance,
  computePathLength,
  dist,
  distSq,
  hasLineOfSight,
  isPointInMap,
  isPointInObstacles,
} from '../geometry';

function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runRandomTree(
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: RandomTreeParams
): PlanningResult {
  const t0 = performance.now();

  if (
    !isPointInMap(start, width, height) ||
    !isPointInMap(goal, width, height) ||
    isPointInObstacles(start, obstacles, false) ||
    isPointInObstacles(goal, obstacles, false)
  ) {
    return {
      algorithmId: 'random_tree',
      status: 'invalid_start_goal',
      statusMessage: 'Partenza o obiettivo si trova dentro un ostacolo o fuori dalla mappa.',
      path: [],
      overlays: { treeNodes: [], treeEdges: [] },
      metrics: {
        pathLength: 0,
        computationTimeMs: performance.now() - t0,
        exploredCount: 0,
        exploredLabel: 'Nodi albero',
        minClearance: 0,
      },
    };
  }

  const rng = createRng(params.seed || 1);
  const nodes: Point[] = [{ ...start }];
  const parent: number[] = [-1];
  const treeEdges: TreeEdge[] = [];

  const stepSize = Math.max(8, params.stepSize);
  const goalRadius = Math.max(10, params.goalRadius);
  const maxIter = Math.max(50, params.maxIterations);

  let goalNodeIdx = -1;

  for (let iter = 0; iter < maxIter; iter++) {
    const sample: Point =
      rng() < params.goalBias
        ? { ...goal }
        : { x: rng() * width, y: rng() * height };

    // Find nearest node in tree
    let nearIdx = 0;
    let bestDistSq = distSq(nodes[0], sample);
    for (let i = 1; i < nodes.length; i++) {
      const d2 = distSq(nodes[i], sample);
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        nearIdx = i;
      }
    }

    const qNear = nodes[nearIdx];
    const d = Math.sqrt(bestDistSq);
    if (d < 1e-4) continue;

    const qNew: Point =
      d <= stepSize
        ? { ...sample }
        : {
            x: qNear.x + ((sample.x - qNear.x) / d) * stepSize,
            y: qNear.y + ((sample.y - qNear.y) / d) * stepSize,
          };

    if (!isPointInMap(qNew, width, height, 1)) continue;
    if (!hasLineOfSight(qNear, qNew, obstacles, width, height)) continue;

    const newIdx = nodes.length;
    nodes.push(qNew);
    parent.push(nearIdx);
    treeEdges.push({ from: qNear, to: qNew, stepIndex: iter });

    if (
      dist(qNew, goal) <= goalRadius &&
      hasLineOfSight(qNew, goal, obstacles, width, height)
    ) {
      if (dist(qNew, goal) > 1e-2) {
        const gIdx = nodes.length;
        nodes.push({ ...goal });
        parent.push(newIdx);
        treeEdges.push({ from: qNew, to: { ...goal }, stepIndex: iter });
        goalNodeIdx = gIdx;
      } else {
        goalNodeIdx = newIdx;
      }
      break;
    }
  }

  const path: Point[] = [];
  let status: PlanningResult['status'] = 'max_iterations';
  let statusMessage = `Albero espanso fino a ${maxIter} iterazioni senza raggiungere l'obiettivo.`;

  if (goalNodeIdx !== -1) {
    let curr = goalNodeIdx;
    while (curr !== -1) {
      path.push(nodes[curr]);
      curr = parent[curr];
    }
    path.reverse();
    status = 'success';
    statusMessage = `Obiettivo connesso all'albero RRT con ${nodes.length} nodi esplorati.`;
  }

  return {
    algorithmId: 'random_tree',
    status,
    statusMessage,
    path,
    overlays: {
      treeNodes: nodes,
      treeEdges,
    },
    metrics: {
      pathLength: computePathLength(path),
      computationTimeMs: performance.now() - t0,
      exploredCount: nodes.length,
      exploredLabel: 'Nodi albero',
      minClearance: computeMinClearance(path, obstacles),
    },
  };
}
