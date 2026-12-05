import {
  Obstacle,
  PlanningResult,
  Point,
  Segment,
  VoronoiParams,
} from '../../types/planning';
import {
  closestPointOnSegment,
  computeMinClearance,
  computePathLength,
  dist,
  distSq,
  distanceToObstacles,
  hasLineOfSight,
  isPointInMap,
  isPointInObstacles,
} from '../geometry';
import { aStarSearch, GraphNeighbor } from './astar';

interface SitePoint {
  x: number;
  y: number;
  sourceId: number;
}

interface Triangle {
  a: number;
  b: number;
  c: number;
  cx: number;
  cy: number;
  r2: number;
}

function computeCircumcircle(p1: Point, p2: Point, p3: Point): { cx: number; cy: number; r2: number } | null {
  const ax = p1.x;
  const ay = p1.y;
  const bx = p2.x;
  const by = p2.y;
  const cx = p3.x;
  const cy = p3.y;

  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;

  const aSq = ax * ax + ay * ay;
  const bSq = bx * bx + by * by;
  const cSq = cx * cx + cy * cy;

  const ux = (aSq * (by - cy) + bSq * (cy - ay) + cSq * (ay - by)) / d;
  const uy = (aSq * (cx - bx) + bSq * (ax - cx) + cSq * (bx - ax)) / d;
  const r2 = (ax - ux) * (ax - ux) + (ay - uy) * (ay - uy);

  return { cx: ux, cy: uy, r2 };
}

function bowyerWatsonDelaunay(sites: SitePoint[], width: number, height: number): Triangle[] {
  const n = sites.length;
  // Super-triangle vertices appended temporarily
  const allPts: Point[] = sites.map((s) => ({ x: s.x, y: s.y }));
  const st0 = n;
  const st1 = n + 1;
  const st2 = n + 2;
  allPts.push(
    { x: -width * 4, y: -height * 4 },
    { x: width * 5, y: -height * 4 },
    { x: width * 0.5, y: height * 6 }
  );

  const stCirc = computeCircumcircle(allPts[st0], allPts[st1], allPts[st2])!;
  let triangles: Triangle[] = [
    { a: st0, b: st1, c: st2, cx: stCirc.cx, cy: stCirc.cy, r2: stCirc.r2 },
  ];

  for (let i = 0; i < n; i++) {
    const p = allPts[i];
    const badTriangles: Triangle[] = [];
    const goodTriangles: Triangle[] = [];

    for (let t = 0; t < triangles.length; t++) {
      const tri = triangles[t];
      const dx = p.x - tri.cx;
      const dy = p.y - tri.cy;
      if (dx * dx + dy * dy <= tri.r2 + 1e-6) {
        badTriangles.push(tri);
      } else {
        goodTriangles.push(tri);
      }
    }

    // Find boundary edges of the polygonal hole
    const edgeCounts = new Map<string, { u: number; v: number; count: number }>();
    const addEdge = (u: number, v: number) => {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      const existing = edgeCounts.get(key);
      if (existing) {
        existing.count++;
      } else {
        edgeCounts.set(key, { u, v, count: 1 });
      }
    };

    for (const tri of badTriangles) {
      addEdge(tri.a, tri.b);
      addEdge(tri.b, tri.c);
      addEdge(tri.c, tri.a);
    }

    triangles = goodTriangles;

    for (const edge of edgeCounts.values()) {
      if (edge.count === 1) {
        const circ = computeCircumcircle(allPts[edge.u], allPts[edge.v], p);
        if (circ) {
          triangles.push({
            a: edge.u,
            b: edge.v,
            c: i,
            cx: circ.cx,
            cy: circ.cy,
            r2: circ.r2,
          });
        }
      }
    }
  }

  // Remove triangles connected to super-triangle
  return triangles.filter((t) => t.a < n && t.b < n && t.c < n);
}

export function runVoronoi(
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: VoronoiParams
): PlanningResult {
  const t0 = performance.now();

  if (
    !isPointInMap(start, width, height) ||
    !isPointInMap(goal, width, height) ||
    isPointInObstacles(start, obstacles, false) ||
    isPointInObstacles(goal, obstacles, false)
  ) {
    return {
      algorithmId: 'voronoi',
      status: 'invalid_start_goal',
      statusMessage: 'Partenza o obiettivo si trova dentro un ostacolo o fuori dalla mappa.',
      path: [],
      overlays: { voronoiEdges: [], voronoiVertices: [], voronoiAttachments: [] },
      metrics: {
        pathLength: 0,
        computationTimeMs: performance.now() - t0,
        exploredCount: 0,
        exploredLabel: 'Archi Voronoi',
        minClearance: 0,
      },
    };
  }

  const spacing = Math.max(10, Math.min(45, params.sampleSpacing));
  const sites: SitePoint[] = [];

  const pushSite = (x: number, y: number, sourceId: number) => {
    const idx = sites.length;
    // Tiny deterministic jitter prevents co-circular degeneracies on straight segments
    const jx = (((idx * 37) % 11) - 5) * 1e-3;
    const jy = (((idx * 53) % 11) - 5) * 1e-3;
    sites.push({ x: x + jx, y: y + jy, sourceId });
  };

  const samplePolyline = (pts: Point[], closed: boolean, sourceId: number) => {
    const count = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const len = dist(a, b);
      const steps = Math.max(1, Math.ceil(len / spacing));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        pushSite(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y), sourceId);
      }
    }
    if (!closed && pts.length > 0) {
      const last = pts[pts.length - 1];
      pushSite(last.x, last.y, sourceId);
    }
  };

  // Sample outer boundary walls (sourceId = 0..3 or single 0)
  samplePolyline(
    [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ],
    true,
    0
  );

  // Sample each obstacle polygon with distinct sourceId
  obstacles.forEach((obs, idx) => {
    if (obs.vertices.length >= 3) {
      samplePolyline(obs.vertices, true, idx + 1);
    }
  });

  const triangles = bowyerWatsonDelaunay(sites, width, height);

  // Map Delaunay edges to adjacent triangles
  const edgeToTris = new Map<string, { u: number; v: number; tris: number[] }>();
  for (let t = 0; t < triangles.length; t++) {
    const tri = triangles[t];
    const pairs: [number, number][] = [
      [tri.a, tri.b],
      [tri.b, tri.c],
      [tri.c, tri.a],
    ];
    for (const [p, q] of pairs) {
      const u = Math.min(p, q);
      const v = Math.max(p, q);
      const key = `${u}_${v}`;
      const entry = edgeToTris.get(key);
      if (entry) {
        entry.tris.push(t);
      } else {
        edgeToTris.set(key, { u, v, tris: [t] });
      }
    }
  }

  // Filter Voronoi dual edges belonging to distinct obstacle sources and lying in free space
  const rawEdges: { a: Point; b: Point }[] = [];
  const clearance = Math.max(0, params.minClearance);

  const isValidVoronoiPt = (pt: Point): boolean => {
    if (!isPointInMap(pt, width, height, 2)) return false;
    if (isPointInObstacles(pt, obstacles, true)) return false;
    if (clearance > 0 && obstacles.length > 0) {
      if (distanceToObstacles(pt, obstacles).distance < clearance) return false;
    }
    return true;
  };

  for (const entry of edgeToTris.values()) {
    if (entry.tris.length !== 2) continue;
    // Key GVD condition: sites belong to different obstacles/walls
    if (sites[entry.u].sourceId === sites[entry.v].sourceId) continue;

    const t1 = triangles[entry.tris[0]];
    const t2 = triangles[entry.tris[1]];
    const p1 = { x: t1.cx, y: t1.cy };
    const p2 = { x: t2.cx, y: t2.cy };

    if (distSq(p1, p2) < 0.25) continue;
    if (!isValidVoronoiPt(p1) || !isValidVoronoiPt(p2)) continue;
    if (!hasLineOfSight(p1, p2, obstacles, width, height, clearance > 0 ? clearance * 0.5 : 0)) {
      continue;
    }

    rawEdges.push({ a: p1, b: p2 });
  }

  // Build deduplicated Voronoi graph
  const graphNodes: Point[] = [];
  const adjacency: GraphNeighbor[][] = [];
  const edgeList: [number, number][] = [];

  const getOrAddNode = (pt: Point): number => {
    for (let i = 0; i < graphNodes.length; i++) {
      if (distSq(graphNodes[i], pt) < 0.6) return i;
    }
    const idx = graphNodes.length;
    graphNodes.push({ ...pt });
    adjacency.push([]);
    return idx;
  };

  const addUndirectedEdge = (u: number, v: number) => {
    if (u === v) return;
    if (adjacency[u].some((n) => n.to === v)) return;
    const c = dist(graphNodes[u], graphNodes[v]);
    adjacency[u].push({ to: v, cost: c });
    adjacency[v].push({ to: u, cost: c });
    edgeList.push([u, v]);
  };

  for (const e of rawEdges) {
    const u = getOrAddNode(e.a);
    const v = getOrAddNode(e.b);
    addUndirectedEdge(u, v);
  }

  // Optional spur pruning (removes degree-1 dead-end twigs before attaching start/goal)
  const activeNode = new Uint8Array(graphNodes.length).fill(1);
  if (params.pruneSpurs && graphNodes.length > 0) {
    const degrees = adjacency.map((nbrs) => nbrs.length);
    const queue: number[] = [];
    for (let i = 0; i < degrees.length; i++) {
      if (degrees[i] <= 1) queue.push(i);
    }
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      if (!activeNode[u]) continue;
      // Only prune if degree <= 1
      if (degrees[u] > 1) continue;
      activeNode[u] = 0;
      for (const nbr of adjacency[u]) {
        if (activeNode[nbr.to]) {
          degrees[nbr.to]--;
          if (degrees[nbr.to] === 1) {
            queue.push(nbr.to);
          }
        }
      }
    }
  }

  // Rebuild clean graph from active nodes (or fallback to all nodes if pruning emptied it)
  const useAll = activeNode.every((v) => v === 0);
  const cleanNodes: Point[] = [];
  const cleanAdj: GraphNeighbor[][] = [];
  const oldToNew = new Int32Array(graphNodes.length).fill(-1);

  for (let i = 0; i < graphNodes.length; i++) {
    if (useAll || activeNode[i]) {
      oldToNew[i] = cleanNodes.length;
      cleanNodes.push(graphNodes[i]);
      cleanAdj.push([]);
    }
  }

  const voronoiEdges: Segment[] = [];
  for (const [u, v] of edgeList) {
    const nu = oldToNew[u];
    const nv = oldToNew[v];
    if (nu !== -1 && nv !== -1) {
      const c = dist(cleanNodes[nu], cleanNodes[nv]);
      cleanAdj[nu].push({ to: nv, cost: c });
      cleanAdj[nv].push({ to: nu, cost: c });
      voronoiEdges.push({ a: cleanNodes[nu], b: cleanNodes[nv] });
    }
  }

  // Attach Start & Goal to closest visible Voronoi vertices / edges
  const attachments: Segment[] = [];
  const attachPointToVoronoi = (pt: Point): number => {
    const ptIdx = cleanNodes.length;
    cleanNodes.push({ ...pt });
    cleanAdj.push([]);

    // Connect to up to 3 nearest visible Voronoi vertices
    const candidates: { idx: number; d: number }[] = [];
    for (let i = 0; i < ptIdx; i++) {
      const d = dist(pt, cleanNodes[i]);
      candidates.push({ idx: i, d });
    }
    candidates.sort((a, b) => a.d - b.d);

    let connected = 0;
    for (const cand of candidates) {
      if (connected >= 3) break;
      if (hasLineOfSight(pt, cleanNodes[cand.idx], obstacles, width, height)) {
        cleanAdj[ptIdx].push({ to: cand.idx, cost: cand.d });
        cleanAdj[cand.idx].push({ to: ptIdx, cost: cand.d });
        if (connected === 0) {
          attachments.push({ a: pt, b: cleanNodes[cand.idx] });
        }
        connected++;
      }
    }

    // Also try projecting onto closest visible Voronoi edge if no vertex connected cleanly
    if (connected === 0) {
      let bestProj: { proj: Point; edgeIdx: number; d: number } | null = null;
      for (let e = 0; e < voronoiEdges.length; e++) {
        const res = closestPointOnSegment(pt, voronoiEdges[e].a, voronoiEdges[e].b);
        const d = Math.sqrt(res.distSq);
        if (
          (!bestProj || d < bestProj.d) &&
          hasLineOfSight(pt, res.point, obstacles, width, height)
        ) {
          bestProj = { proj: res.point, edgeIdx: e, d };
        }
      }
      if (bestProj) {
        const projIdx = cleanNodes.length;
        cleanNodes.push(bestProj.proj);
        cleanAdj.push([]);
        cleanAdj[ptIdx].push({ to: projIdx, cost: bestProj.d });
        cleanAdj[projIdx].push({ to: ptIdx, cost: bestProj.d });
        attachments.push({ a: pt, b: bestProj.proj });
        // Link projection node to endpoints of that edge
        const edge = voronoiEdges[bestProj.edgeIdx];
        for (let i = 0; i < ptIdx; i++) {
          if (distSq(cleanNodes[i], edge.a) < 1 || distSq(cleanNodes[i], edge.b) < 1) {
            const dEnd = dist(bestProj.proj, cleanNodes[i]);
            cleanAdj[projIdx].push({ to: i, cost: dEnd });
            cleanAdj[i].push({ to: projIdx, cost: dEnd });
          }
        }
      }
    }

    return ptIdx;
  };

  let path: Point[] = [];
  let status: PlanningResult['status'] = 'unreachable';
  let statusMessage = 'Nessun percorso trovato lungo il diagramma di Voronoi.';

  // If no obstacles exist, direct connection
  if (voronoiEdges.length === 0 && hasLineOfSight(start, goal, obstacles, width, height)) {
    path = [{ ...start }, { ...goal }];
    status = 'success';
    statusMessage = 'Spazio libero senza ostacoli: connessione diretta.';
  } else {
    const startIdx = attachPointToVoronoi(start);
    const goalIdx = attachPointToVoronoi(goal);

    const { pathIndices } = aStarSearch(cleanNodes, cleanAdj, startIdx, goalIdx);
    if (pathIndices.length > 0) {
      path = pathIndices.map((idx) => cleanNodes[idx]);
      status = 'success';
      statusMessage = `Percorso a massima distanza dagli ostacoli calcolato su ${voronoiEdges.length} archi GVD.`;
    }
  }

  return {
    algorithmId: 'voronoi',
    status,
    statusMessage,
    path,
    overlays: {
      voronoiEdges,
      voronoiVertices: cleanNodes.slice(0, voronoiEdges.length > 0 ? cleanNodes.length - 2 : 0),
      voronoiAttachments: attachments,
    },
    metrics: {
      pathLength: computePathLength(path),
      computationTimeMs: performance.now() - t0,
      exploredCount: voronoiEdges.length,
      exploredLabel: 'Archi Voronoi',
      minClearance: computeMinClearance(path, obstacles),
    },
  };
}
