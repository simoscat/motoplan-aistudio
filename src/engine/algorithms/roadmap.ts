import {
  Obstacle,
  PlanningResult,
  Point,
  RoadmapParams,
  Segment,
} from '../../types/planning';
import {
  computeMinClearance,
  computePathLength,
  dist,
  ensureCCW,
  hasLineOfSight,
  isPointInMap,
  isPointInObstacles,
} from '../geometry';
import { aStarSearch, GraphNeighbor } from './astar';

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

/**
 * Computes outward-offset candidate points around obstacle vertices for Visibility Graph.
 */
function buildVisibilityNodes(
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  clearanceMargin: number
): Point[] {
  const nodes: Point[] = [{ ...start }, { ...goal }];

  for (const obs of obstacles) {
    const verts = ensureCCW(obs.vertices);
    const n = verts.length;
    if (n < 3) continue;

    for (let i = 0; i < n; i++) {
      const prev = verts[(i - 1 + n) % n];
      const curr = verts[i];
      const next = verts[(i + 1) % n];

      // Check if vertex is strictly inside map
      if (!isPointInMap(curr, width, height, 1)) continue;

      if (clearanceMargin <= 0.1) {
        // Exact polygon vertex (skip if buried inside another overlapping obstacle)
        if (!isPointInObstacles(curr, obstacles, false)) {
          nodes.push({ ...curr });
        }
      } else {
        // Push vertex outward along exterior bisector by clearanceMargin + 0.8px
        const e1x = curr.x - prev.x;
        const e1y = curr.y - prev.y;
        const l1 = Math.hypot(e1x, e1y) || 1;
        const n1x = e1y / l1; // outward right-hand normal for CCW polygon
        const n1y = -e1x / l1;

        const e2x = next.x - curr.x;
        const e2y = next.y - curr.y;
        const l2 = Math.hypot(e2x, e2y) || 1;
        const n2x = e2y / l2;
        const n2y = -e2x / l2;

        let bx = n1x + n2x;
        let by = n1y + n2y;
        const bl = Math.hypot(bx, by);
        if (bl > 1e-4) {
          bx /= bl;
          by /= bl;
        } else {
          bx = n1x;
          by = n1y;
        }

        const offset = clearanceMargin + 0.8;
        const pushed = { x: curr.x + bx * offset, y: curr.y + by * offset };
        if (
          isPointInMap(pushed, width, height, 1) &&
          !isPointInObstacles(pushed, obstacles, true)
        ) {
          nodes.push(pushed);
        }
      }
    }
  }

  return nodes;
}

export function runRoadmap(
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: RoadmapParams
): PlanningResult {
  const t0 = performance.now();

  if (
    !isPointInMap(start, width, height) ||
    !isPointInMap(goal, width, height) ||
    isPointInObstacles(start, obstacles, false) ||
    isPointInObstacles(goal, obstacles, false)
  ) {
    return {
      algorithmId: 'roadmap',
      status: 'invalid_start_goal',
      statusMessage: 'Partenza o obiettivo si trova dentro un ostacolo o fuori dalla mappa.',
      path: [],
      overlays: { roadmapNodes: [], roadmapEdges: [] },
      metrics: {
        pathLength: 0,
        computationTimeMs: performance.now() - t0,
        exploredCount: 0,
        exploredLabel: 'Archi roadmap',
        minClearance: 0,
      },
    };
  }

  let nodes: Point[] = [];
  const roadmapEdges: Segment[] = [];
  let adjacency: GraphNeighbor[][] = [];
  const margin = Math.max(0, params.clearanceMargin);

  if (params.mode === 'visibility') {
    nodes = buildVisibilityNodes(start, goal, obstacles, width, height, margin);
    adjacency = Array.from({ length: nodes.length }, () => []);

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        // When margin == 0, start/goal might touch a vertex; pass margin
        const effMargin = i <= 1 || j <= 1 ? Math.min(margin, 0.2) : margin;
        if (hasLineOfSight(nodes[i], nodes[j], obstacles, width, height, effMargin)) {
          const d = dist(nodes[i], nodes[j]);
          adjacency[i].push({ to: j, cost: d });
          adjacency[j].push({ to: i, cost: d });
          roadmapEdges.push({ a: nodes[i], b: nodes[j] });
        }
      }
    }
  } else {
    // PRM (Probabilistic Roadmap)
    const rng = createRng(params.seed || 7);
    nodes = [{ ...start }, { ...goal }];
    const targetSamples = Math.max(15, params.prmSamples);
    let attempts = 0;
    while (nodes.length < targetSamples + 2 && attempts < targetSamples * 12) {
      attempts++;
      const p = {
        x: 6 + rng() * (width - 12),
        y: 6 + rng() * (height - 12),
      };
      if (!isPointInObstacles(p, obstacles, true)) {
        nodes.push(p);
      }
    }

    adjacency = Array.from({ length: nodes.length }, () => []);
    const kNeighbors = Math.max(3, params.prmNeighbors);
    const edgeSet = new Set<string>();

    for (let i = 0; i < nodes.length; i++) {
      const dists: { idx: number; d: number }[] = [];
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        dists.push({ idx: j, d: dist(nodes[i], nodes[j]) });
      }
      dists.sort((a, b) => a.d - b.d);

      let added = 0;
      for (const cand of dists) {
        if (added >= kNeighbors) break;
        if (hasLineOfSight(nodes[i], nodes[cand.idx], obstacles, width, height, 0)) {
          const u = Math.min(i, cand.idx);
          const v = Math.max(i, cand.idx);
          const key = `${u}_${v}`;
          if (!edgeSet.has(key)) {
            edgeSet.add(key);
            adjacency[i].push({ to: cand.idx, cost: cand.d });
            adjacency[cand.idx].push({ to: i, cost: cand.d });
            roadmapEdges.push({ a: nodes[i], b: nodes[cand.idx] });
          }
          added++;
        }
      }
    }
  }

  const { pathIndices } = aStarSearch(nodes, adjacency, 0, 1);
  const path = pathIndices.map((idx) => nodes[idx]);

  const status: PlanningResult['status'] = path.length >= 2 ? 'success' : 'unreachable';
  const statusMessage =
    status === 'success'
      ? params.mode === 'visibility'
        ? `Percorso ottimo euclideo sul Grafo di Visibilità (${roadmapEdges.length} archi).`
        : `Percorso trovato sulla Probabilistic Roadmap (${nodes.length} nodi, ${roadmapEdges.length} archi).`
      : 'Nessun percorso valido trovato nella roadmap.';

  return {
    algorithmId: 'roadmap',
    status,
    statusMessage,
    path,
    overlays: {
      roadmapNodes: params.showAllEdges ? nodes : [],
      roadmapEdges: params.showAllEdges ? roadmapEdges : [],
    },
    metrics: {
      pathLength: computePathLength(path),
      computationTimeMs: performance.now() - t0,
      exploredCount: roadmapEdges.length,
      exploredLabel: 'Archi roadmap',
      minClearance: computeMinClearance(path, obstacles),
    },
  };
}
