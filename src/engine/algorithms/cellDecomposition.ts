import {
  CellDecompositionParams,
  DecomposedCell,
  GraphEdge,
  Obstacle,
  PlanningResult,
  Point,
  Segment,
} from '../../types/planning';
import {
  computeMinClearance,
  computePathLength,
  dist,
  hasLineOfSight,
  isPointInMap,
  isPointInObstacles,
  isPointInPolygon,
  polygonCentroid,
} from '../geometry';
import { aStarSearch, GraphNeighbor } from './astar';

interface RawCell {
  id: number;
  xLeft: number;
  xRight: number;
  yBotLeft: number;
  yBotRight: number;
  yTopLeft: number;
  yTopRight: number;
  polygon: Point[];
  centroid: Point;
  nodeIdx: number;
}

interface PolyEdge {
  a: Point;
  b: Point;
}

export function runCellDecomposition(
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: CellDecompositionParams
): PlanningResult {
  const t0 = performance.now();

  if (
    !isPointInMap(start, width, height) ||
    !isPointInMap(goal, width, height) ||
    isPointInObstacles(start, obstacles, false) ||
    isPointInObstacles(goal, obstacles, false)
  ) {
    return {
      algorithmId: 'cell_decomposition',
      status: 'invalid_start_goal',
      statusMessage: 'Partenza o obiettivo si trova dentro un ostacolo o fuori dalla mappa.',
      path: [],
      overlays: { cells: [], verticalLines: [], dualEdges: [], portals: [] },
      metrics: {
        pathLength: 0,
        computationTimeMs: performance.now() - t0,
        exploredCount: 0,
        exploredLabel: 'Celle libere',
        minClearance: 0,
      },
    };
  }

  // Collect all unique x-coordinates from map borders + obstacle vertices
  const rawXs: number[] = [0, width];
  const allEdges: PolyEdge[] = [];

  for (const obs of obstacles) {
    const verts = obs.vertices;
    if (verts.length < 3) continue;
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      if (a.x >= 0 && a.x <= width) rawXs.push(a.x);
      // Include intersection with x=0 and x=width if obstacle crosses border
      if ((a.x < 0 && b.x > 0) || (a.x > 0 && b.x < 0)) {
        rawXs.push(0);
      }
      if ((a.x < width && b.x > width) || (a.x > width && b.x < width)) {
        rawXs.push(width);
      }
      if (Math.abs(a.x - b.x) > 1e-4) {
        allEdges.push({ a, b });
      }
    }
  }

  rawXs.sort((a, b) => a - b);
  const xs: number[] = [];
  for (const x of rawXs) {
    if (xs.length === 0 || x - xs[xs.length - 1] > 1e-2) {
      xs.push(x);
    }
  }

  const evalEdgeY = (e: PolyEdge, x: number): number => {
    const t = (x - e.a.x) / (e.b.x - e.a.x);
    return Math.max(0, Math.min(height, e.a.y + t * (e.b.y - e.a.y)));
  };

  const rawCells: RawCell[] = [];
  const graphNodes: Point[] = [];
  const adjacency: GraphNeighbor[][] = [];
  const verticalLines: Segment[] = [];
  const dualEdges: GraphEdge[] = [];
  const portals: Point[] = [];

  const addNode = (pt: Point): number => {
    const idx = graphNodes.length;
    graphNodes.push(pt);
    adjacency.push([]);
    return idx;
  };

  const addUndirectedEdge = (u: number, v: number) => {
    const c = dist(graphNodes[u], graphNodes[v]);
    adjacency[u].push({ to: v, cost: c });
    adjacency[v].push({ to: u, cost: c });
  };

  const slabCells: RawCell[][] = [];

  for (let s = 0; s < xs.length - 1; s++) {
    const xLeft = xs[s];
    const xRight = xs[s + 1];
    const xMid = (xLeft + xRight) * 0.5;

    // Edges spanning this vertical slab
    const spanning = allEdges.filter(
      (e) =>
        (e.a.x <= xMid && e.b.x >= xMid) || (e.b.x <= xMid && e.a.x >= xMid)
    );

    // Sort spanning edges by y at xMid
    const edgeSamples = spanning.map((e) => ({
      edge: e,
      yMid: evalEdgeY(e, xMid),
      yLeft: evalEdgeY(e, xLeft),
      yRight: evalEdgeY(e, xRight),
    }));

    edgeSamples.sort((a, b) => a.yMid - b.yMid);

    // Build boundary levels from y=0 to y=height
    interface BoundLine {
      yMid: number;
      yLeft: number;
      yRight: number;
    }
    const bounds: BoundLine[] = [
      { yMid: 0, yLeft: 0, yRight: 0 },
      ...edgeSamples.map((es) => ({
        yMid: es.yMid,
        yLeft: es.yLeft,
        yRight: es.yRight,
      })),
      { yMid: height, yLeft: height, yRight: height },
    ];

    const currentSlabCells: RawCell[] = [];

    for (let k = 0; k < bounds.length - 1; k++) {
      const bot = bounds[k];
      const top = bounds[k + 1];
      const midY = (bot.yMid + top.yMid) * 0.5;
      if (top.yMid - bot.yMid < 0.5) continue;

      // Test whether this trapezoidal strip is in free space
      if (isPointInObstacles({ x: xMid, y: midY }, obstacles, false)) {
        continue;
      }

      // Build clean polygon vertices (handle triangles where top & bottom meet at a vertex)
      const polyPts: Point[] = [];
      const addPolyPt = (p: Point) => {
        if (
          polyPts.length === 0 ||
          dist(polyPts[polyPts.length - 1], p) > 0.25
        ) {
          polyPts.push(p);
        }
      };

      addPolyPt({ x: xLeft, y: bot.yLeft });
      addPolyPt({ x: xRight, y: bot.yRight });
      addPolyPt({ x: xRight, y: top.yRight });
      addPolyPt({ x: xLeft, y: top.yLeft });

      if (polyPts.length > 2 && dist(polyPts[0], polyPts[polyPts.length - 1]) <= 0.25) {
        polyPts.pop();
      }
      if (polyPts.length < 3) continue;

      const centroid = polygonCentroid(polyPts);
      const nodeIdx = addNode(centroid);

      const cell: RawCell = {
        id: rawCells.length + 1,
        xLeft,
        xRight,
        yBotLeft: bot.yLeft,
        yBotRight: bot.yRight,
        yTopLeft: top.yLeft,
        yTopRight: top.yRight,
        polygon: polyPts,
        centroid,
        nodeIdx,
      };

      rawCells.push(cell);
      currentSlabCells.push(cell);

      // Record vertical extension lines at slab edges (skip outer map edges)
      if (xLeft > 0.5 && Math.abs(bot.yLeft - top.yLeft) > 0.5) {
        verticalLines.push({
          a: { x: xLeft, y: bot.yLeft },
          b: { x: xLeft, y: top.yLeft },
        });
      }
      if (xRight < width - 0.5 && Math.abs(bot.yRight - top.yRight) > 0.5) {
        verticalLines.push({
          a: { x: xRight, y: bot.yRight },
          b: { x: xRight, y: top.yRight },
        });
      }
    }

    slabCells.push(currentSlabCells);
  }

  // Connect adjacent cells across vertical portals
  for (let s = 0; s < slabCells.length - 1; s++) {
    const leftCells = slabCells[s];
    const rightCells = slabCells[s + 1];
    for (const lc of leftCells) {
      for (const rc of rightCells) {
        if (Math.abs(lc.xRight - rc.xLeft) > 0.1) continue;
        const overlapMin = Math.max(lc.yBotRight, rc.yBotLeft);
        const overlapMax = Math.min(lc.yTopRight, rc.yTopLeft);
        if (overlapMax - overlapMin > 0.5) {
          const portalPt = {
            x: lc.xRight,
            y: (overlapMin + overlapMax) * 0.5,
          };
          // Ensure portal isn't blocked by a vertical obstacle wall right on the seam
          if (isPointInObstacles(portalPt, obstacles, false)) continue;

          const portalIdx = addNode(portalPt);
          portals.push(portalPt);
          addUndirectedEdge(lc.nodeIdx, portalIdx);
          addUndirectedEdge(portalIdx, rc.nodeIdx);
          dualEdges.push({ a: lc.centroid, b: portalPt });
          dualEdges.push({ a: portalPt, b: rc.centroid });
        }
      }
    }
  }

  // Locate start and goal cells
  const findContainingCell = (pt: Point): RawCell | null => {
    for (const c of rawCells) {
      if (isPointInPolygon(pt, c.polygon, true)) return c;
    }
    // Fallback to nearest centroid if sitting right on an edge
    let best: RawCell | null = null;
    let bestD = Infinity;
    for (const c of rawCells) {
      const d = dist(pt, c.centroid);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  };

  const startCell = findContainingCell(start);
  const goalCell = findContainingCell(goal);

  let path: Point[] = [];
  const traversedCellIds = new Set<number>();
  let status: PlanningResult['status'] = 'unreachable';
  let statusMessage = 'Nessuna sequenza di celle libere collega partenza e obiettivo.';

  if (startCell && goalCell) {
    if (startCell.id === goalCell.id && hasLineOfSight(start, goal, obstacles, width, height)) {
      path = [{ ...start }, { ...goal }];
      traversedCellIds.add(startCell.id);
      status = 'success';
      statusMessage = 'Partenza e obiettivo si trovano nella stessa cella libera.';
    } else {
      const startNodeIdx = addNode({ ...start });
      const goalNodeIdx = addNode({ ...goal });

      addUndirectedEdge(startNodeIdx, startCell.nodeIdx);
      for (const n of adjacency[startCell.nodeIdx]) {
        if (hasLineOfSight(start, graphNodes[n.to], obstacles, width, height)) {
          addUndirectedEdge(startNodeIdx, n.to);
        }
      }

      addUndirectedEdge(goalCell.nodeIdx, goalNodeIdx);
      for (const n of adjacency[goalCell.nodeIdx]) {
        if (hasLineOfSight(goal, graphNodes[n.to], obstacles, width, height)) {
          addUndirectedEdge(n.to, goalNodeIdx);
        }
      }

      const { pathIndices } = aStarSearch(graphNodes, adjacency, startNodeIdx, goalNodeIdx);
      if (pathIndices.length > 0) {
        const rawPath = pathIndices.map((idx) => graphNodes[idx]);

        // Mark traversed cells
        for (const idx of pathIndices) {
          const cell = rawCells.find((c) => c.nodeIdx === idx);
          if (cell) traversedCellIds.add(cell.id);
        }
        traversedCellIds.add(startCell.id);
        traversedCellIds.add(goalCell.id);

        if (params.pathStyle === 'optimized') {
          // String pulling (greedy line-of-sight shortcutting inside free space)
          const smoothed: Point[] = [rawPath[0]];
          let i = 0;
          while (i < rawPath.length - 1) {
            let farthest = i + 1;
            for (let j = rawPath.length - 1; j > i + 1; j--) {
              if (hasLineOfSight(rawPath[i], rawPath[j], obstacles, width, height, 0.5)) {
                farthest = j;
                break;
              }
            }
            smoothed.push(rawPath[farthest]);
            i = farthest;
          }
          path = smoothed;
        } else {
          path = rawPath;
        }

        status = 'success';
        statusMessage = `Percorso trovato attraversando ${traversedCellIds.size} celle su ${rawCells.length}.`;
      }
    }
  }

  const cells: DecomposedCell[] = rawCells.map((c) => ({
    id: c.id,
    polygon: c.polygon,
    centroid: c.centroid,
    traversed: traversedCellIds.has(c.id),
  }));

  return {
    algorithmId: 'cell_decomposition',
    status,
    statusMessage,
    path,
    overlays: {
      cells: params.showCells ? cells : [],
      verticalLines: params.showCells ? verticalLines : [],
      dualEdges: params.showDualGraph ? dualEdges : [],
      portals: params.showDualGraph ? portals : [],
    },
    metrics: {
      pathLength: computePathLength(path),
      computationTimeMs: performance.now() - t0,
      exploredCount: rawCells.length,
      exploredLabel: 'Celle libere',
      minClearance: computeMinClearance(path, obstacles),
    },
  };
}
