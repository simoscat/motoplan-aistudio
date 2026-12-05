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

function lerpPt(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y),
  };
}

/**
 * Evaluates a Centripetal Catmull-Rom interpolating spline between p1 and p2
 * with configurable tension factor (0 = linear chord, 1 = full Catmull-Rom).
 */
function sampleCatmullRomSpan(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  tension: number,
  samples: number
): Point[] {
  const alpha = 0.5; // centripetal
  const dt0 = Math.max(1e-3, Math.pow(dist(p0, p1), alpha));
  const dt1 = Math.max(1e-3, Math.pow(dist(p1, p2), alpha));
  const dt2 = Math.max(1e-3, Math.pow(dist(p2, p3), alpha));

  // Tangents at p1 and p2 scaled by tension
  const t1x =
    tension *
    ((p1.x - p0.x) / dt0 - (p2.x - p0.x) / (dt0 + dt1) + (p2.x - p1.x) / dt1) *
    dt1;
  const t1y =
    tension *
    ((p1.y - p0.y) / dt0 - (p2.y - p0.y) / (dt0 + dt1) + (p2.y - p1.y) / dt1) *
    dt1;

  const t2x =
    tension *
    ((p2.x - p1.x) / dt1 - (p3.x - p1.x) / (dt1 + dt2) + (p3.x - p2.x) / dt2) *
    dt1;
  const t2y =
    tension *
    ((p2.y - p1.y) / dt1 - (p3.y - p1.y) / (dt1 + dt2) + (p3.y - p2.y) / dt2) *
    dt1;

  const pts: Point[] = [];
  for (let s = 1; s <= samples; s++) {
    const u = s / samples;
    const u2 = u * u;
    const u3 = u2 * u;

    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;

    pts.push({
      x: h00 * p1.x + h10 * t1x + h01 * p2.x + h11 * t2x,
      y: h00 * p1.y + h10 * t1y + h01 * p2.y + h11 * t2y,
    });
  }
  return pts;
}

function buildSafeInterpolatingSpline(
  waypoints: Point[],
  obstacles: Obstacle[],
  width: number,
  height: number
): { path: Point[]; adjustedSpans: number } {
  if (waypoints.length <= 2) {
    return { path: [...waypoints], adjustedSpans: 0 };
  }

  const n = waypoints.length;
  const result: Point[] = [{ ...waypoints[0] }];
  let adjustedSpans = 0;

  for (let i = 0; i < n - 1; i++) {
    const p1 = waypoints[i];
    const p2 = waypoints[i + 1];
    // Phantom endpoints via reflection
    const p0 = i === 0 ? { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y } : waypoints[i - 1];
    const p3 = i === n - 2 ? { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y } : waypoints[i + 2];

    const segLen = dist(p1, p2);
    const samples = Math.max(8, Math.min(24, Math.ceil(segLen / 10)));
    const tensions = [1.0, 0.7, 0.45, 0.25, 0.1, 0];

    let chosenPts: Point[] = [p2];
    for (let tIdx = 0; tIdx < tensions.length; tIdx++) {
      const tension = tensions[tIdx];
      const candidate =
        tension === 0 ? [p2] : sampleCatmullRomSpan(p0, p1, p2, p3, tension, samples);

      let valid = true;
      let prev = p1;
      for (const pt of candidate) {
        if (
          !isPointInMap(pt, width, height, 0.5) ||
          isPointInObstacles(pt, obstacles, false) ||
          !hasLineOfSight(prev, pt, obstacles, width, height, 0.35)
        ) {
          valid = false;
          break;
        }
        prev = pt;
      }

      if (valid) {
        chosenPts = candidate;
        if (tIdx > 0) adjustedSpans++;
        break;
      }
    }

    result.push(...chosenPts);
  }

  return { path: result, adjustedSpans };
}

/**
 * Evaluates a single uniform cubic B-spline span over (q0, q1, q2, q3).
 */
function evalCubicBSplinePoint(
  q0: Point,
  q1: Point,
  q2: Point,
  q3: Point,
  t: number
): Point {
  const omt = 1 - t;
  const b0 = (omt * omt * omt) / 6;
  const b1 = (3 * t * t * t - 6 * t * t + 4) / 6;
  const b2 = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
  const b3 = (t * t * t) / 6;
  return {
    x: b0 * q0.x + b1 * q1.x + b2 * q2.x + b3 * q3.x,
    y: b0 * q0.y + b1 * q1.y + b2 * q2.y + b3 * q3.y,
  };
}

/**
 * Builds a clamped uniform cubic B-spline approximating `waypoints`.
 * When the approximating curve cuts through an obstacle, it adaptively refines
 * the colliding control points along the collision-free control polygon (shrinking
 * the B-spline convex hull toward the safe corridor until collision-free).
 */
function buildSafeApproximatingBSpline(
  waypoints: Point[],
  obstacles: Obstacle[],
  width: number,
  height: number
): { path: Point[]; refinements: number } {
  if (waypoints.length <= 2) {
    return { path: [...waypoints], refinements: 0 };
  }

  // Work on a mutable copy of control points (all segments along `ctrl` are collision-free)
  let ctrl: Point[] = waypoints.map((p) => ({ ...p }));
  let refinements = 0;

  const evaluateClamped = (controlPts: Point[]) => {
    // Pad endpoints twice so the curve starts exactly at controlPts[0] and ends at controlPts[last]
    const padded = [
      controlPts[0],
      controlPts[0],
      ...controlPts,
      controlPts[controlPts.length - 1],
      controlPts[controlPts.length - 1],
    ];
    const spanCount = padded.length - 3;
    const spans: {
      pts: Point[];
      ctrlIndices: number[]; // indices in `controlPts` corresponding to q1, q2
      collides: boolean;
    }[] = [];

    for (let s = 0; s < spanCount; s++) {
      const q0 = padded[s];
      const q1 = padded[s + 1];
      const q2 = padded[s + 2];
      const q3 = padded[s + 3];

      const approxLen = Math.max(dist(q1, q2), dist(q0, q3) * 0.5);
      const samples = Math.max(6, Math.min(18, Math.ceil(approxLen / 10)));
      const spanPts: Point[] = [];
      let collides = false;
      let prev = evalCubicBSplinePoint(q0, q1, q2, q3, 0);

      if (
        !isPointInMap(prev, width, height, 0.25) ||
        isPointInObstacles(prev, obstacles, false)
      ) {
        collides = true;
      }

      for (let k = 1; k <= samples; k++) {
        const pt = evalCubicBSplinePoint(q0, q1, q2, q3, k / samples);
        if (
          !collides &&
          (!isPointInMap(pt, width, height, 0.25) ||
            isPointInObstacles(pt, obstacles, false) ||
            !hasLineOfSight(prev, pt, obstacles, width, height, 0.35))
        ) {
          collides = true;
        }
        spanPts.push(pt);
        prev = pt;
      }

      // Map padded indices s+1 and s+2 back to `controlPts` (offset by 2)
      const idx1 = Math.max(0, Math.min(controlPts.length - 1, s + 1 - 2));
      const idx2 = Math.max(0, Math.min(controlPts.length - 1, s + 2 - 2));
      spans.push({
        pts: spanPts,
        ctrlIndices: [idx1, idx2],
        collides,
      });
    }

    return { padded, spans };
  };

  // Iteratively tighten colliding spans by inserting safe control points along the control polygon
  for (let pass = 0; pass < 6; pass++) {
    const { spans } = evaluateClamped(ctrl);
    const collidingCtrlIndices = new Set<number>();

    for (const sp of spans) {
      if (sp.collides) {
        collidingCtrlIndices.add(sp.ctrlIndices[0]);
        collidingCtrlIndices.add(sp.ctrlIndices[1]);
      }
    }

    if (collidingCtrlIndices.size === 0) {
      // Build final path cleanly
      const out: Point[] = [{ ...ctrl[0] }];
      for (const sp of spans) {
        for (const pt of sp.pts) {
          if (dist(out[out.length - 1], pt) > 0.2) {
            out.push(pt);
          }
        }
      }
      if (dist(out[out.length - 1], waypoints[waypoints.length - 1]) > 0.2) {
        out.push({ ...waypoints[waypoints.length - 1] });
      }
      return { path: out, refinements };
    }

    refinements++;
    const nextCtrl: Point[] = [];
    for (let i = 0; i < ctrl.length; i++) {
      const p = ctrl[i];
      if (collidingCtrlIndices.has(i) && i > 0 && i < ctrl.length - 1) {
        const prev = ctrl[i - 1];
        const next = ctrl[i + 1];
        if (pass < 4) {
          // Insert points along the safe incoming/outgoing segments to shrink the convex hull
          if (dist(prev, p) > 2) {
            nextCtrl.push(lerpPt(prev, p, 0.72));
          }
          nextCtrl.push({ ...p });
          if (pass >= 2) {
            // Duplicate vertex to pull B-spline even tighter around sharp obstacle corners
            nextCtrl.push({ ...p });
          }
          if (dist(p, next) > 2) {
            nextCtrl.push(lerpPt(p, next, 0.28));
          }
        } else {
          // Multiplicity 3 forces the cubic B-spline to interpolate the safe vertex `p` exactly
          nextCtrl.push({ ...p }, { ...p }, { ...p });
        }
      } else {
        nextCtrl.push({ ...p });
      }
    }
    ctrl = nextCtrl;
  }

  // Final evaluation & per-span fallback guard if an ultra-narrow gap still grazes an edge
  const { spans } = evaluateClamped(ctrl);
  const finalPath: Point[] = [{ ...ctrl[0] }];
  for (const sp of spans) {
    if (!sp.collides) {
      for (const pt of sp.pts) {
        if (dist(finalPath[finalPath.length - 1], pt) > 0.2) {
          finalPath.push(pt);
        }
      }
    } else {
      // Replace colliding span directly with the safe linear control segment
      const safeStart = ctrl[sp.ctrlIndices[0]];
      const safeEnd = ctrl[sp.ctrlIndices[1]];
      if (dist(finalPath[finalPath.length - 1], safeStart) > 0.2) {
        finalPath.push({ ...safeStart });
      }
      if (dist(finalPath[finalPath.length - 1], safeEnd) > 0.2) {
        finalPath.push({ ...safeEnd });
      }
    }
  }
  const goalPt = waypoints[waypoints.length - 1];
  if (dist(finalPath[finalPath.length - 1], goalPt) > 0.2) {
    finalPath.push({ ...goalPt });
  }

  return { path: finalPath, refinements };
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
  const portalNodeSet = new Set<number>();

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

    const spanning = allEdges.filter(
      (e) => (e.a.x <= xMid && e.b.x >= xMid) || (e.b.x <= xMid && e.a.x >= xMid)
    );

    const edgeSamples = spanning.map((e) => ({
      edge: e,
      yMid: evalEdgeY(e, xMid),
      yLeft: evalEdgeY(e, xLeft),
      yRight: evalEdgeY(e, xRight),
    }));

    edgeSamples.sort((a, b) => a.yMid - b.yMid);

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

      if (isPointInObstacles({ x: xMid, y: midY }, obstacles, false)) {
        continue;
      }

      const polyPts: Point[] = [];
      const addPolyPt = (p: Point) => {
        if (polyPts.length === 0 || dist(polyPts[polyPts.length - 1], p) > 0.25) {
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
          if (isPointInObstacles(portalPt, obstacles, false)) continue;

          const portalIdx = addNode(portalPt);
          portalNodeSet.add(portalIdx);
          portals.push(portalPt);
          addUndirectedEdge(lc.nodeIdx, portalIdx);
          addUndirectedEdge(portalIdx, rc.nodeIdx);
          dualEdges.push({ a: lc.centroid, b: portalPt });
          dualEdges.push({ a: portalPt, b: rc.centroid });
        }
      }
    }
  }

  const findContainingCell = (pt: Point): RawCell | null => {
    for (const c of rawCells) {
      if (isPointInPolygon(pt, c.polygon, true)) return c;
    }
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
  let controlPolygon: Point[] | undefined;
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

        // Extract strictly the portal midpoints along the A* corridor
        const portalWaypoints: Point[] = [{ ...start }];
        for (const idx of pathIndices) {
          if (portalNodeSet.has(idx)) {
            const pt = graphNodes[idx];
            if (dist(portalWaypoints[portalWaypoints.length - 1], pt) > 0.5) {
              portalWaypoints.push(pt);
            }
          }
          const cell = rawCells.find((c) => c.nodeIdx === idx);
          if (cell) traversedCellIds.add(cell.id);
        }
        if (dist(portalWaypoints[portalWaypoints.length - 1], goal) > 0.5) {
          portalWaypoints.push({ ...goal });
        }
        traversedCellIds.add(startCell.id);
        traversedCellIds.add(goalCell.id);

        if (params.pathStyle === 'portals_linear') {
          path = portalWaypoints;
          status = 'success';
          statusMessage = `Punti medi di ${Math.max(0, portalWaypoints.length - 2)} segmenti collegati linearmente su ${traversedCellIds.size} celle.`;
        } else if (params.pathStyle === 'portals_spline') {
          controlPolygon = portalWaypoints;
          const { path: splinePath, adjustedSpans } = buildSafeInterpolatingSpline(
            portalWaypoints,
            obstacles,
            width,
            height
          );
          path = splinePath;
          status = 'success';
          statusMessage =
            adjustedSpans > 0
              ? `Spline interpolante sui punti medi (${adjustedSpans} tratti adattati per evitare ostacoli).`
              : `Spline interpolante calcolata sui punti medi di ${Math.max(0, portalWaypoints.length - 2)} segmenti.`;
        } else if (params.pathStyle === 'portals_bspline') {
          controlPolygon = portalWaypoints;
          const { path: bsplinePath, refinements } = buildSafeApproximatingBSpline(
            portalWaypoints,
            obstacles,
            width,
            height
          );
          path = bsplinePath;
          status = 'success';
          statusMessage =
            refinements > 0
              ? `B-spline approssimante adattata (${refinements} raffinamenti anti-collisione sui vertici).`
              : `B-spline approssimante sui punti medi di ${Math.max(0, portalWaypoints.length - 2)} segmenti.`;
        } else if (params.pathStyle === 'optimized') {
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
          status = 'success';
          statusMessage = `Percorso ottimizzato (string pull) attraverso ${traversedCellIds.size} celle su ${rawCells.length}.`;
        } else {
          path = rawPath;
          status = 'success';
          statusMessage = `Percorso trovato attraversando ${traversedCellIds.size} celle su ${rawCells.length}.`;
        }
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
      controlPolygon,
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
