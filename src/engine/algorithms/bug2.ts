import {
  Bug2Marker,
  Bug2Params,
  Obstacle,
  PlanningResult,
  Point,
} from '../../types/planning';
import {
  closestPointOnSegment,
  computeMinClearance,
  computePathLength,
  dist,
  ensureCCW,
  isPointInMap,
  isPointInObstacles,
  isPointInPolygon,
  pointToSegmentDistance,
  segmentIntersection,
} from '../geometry';

interface EdgeHit {
  point: Point;
  t: number;
  obsIdx: number;
  edgeIdx: number;
  edgeU: number;
}

export function runBug2(
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: Bug2Params
): PlanningResult {
  const t0 = performance.now();

  if (
    !isPointInMap(start, width, height) ||
    !isPointInMap(goal, width, height) ||
    isPointInObstacles(start, obstacles, false) ||
    isPointInObstacles(goal, obstacles, false)
  ) {
    return {
      algorithmId: 'bug2',
      status: 'invalid_start_goal',
      statusMessage: 'Partenza o obiettivo si trova dentro un ostacolo o fuori dalla mappa.',
      path: [],
      overlays: { mLine: { a: start, b: goal }, bug2Markers: [] },
      metrics: {
        pathLength: 0,
        computationTimeMs: performance.now() - t0,
        exploredCount: 0,
        exploredLabel: 'Passi',
        minClearance: 0,
      },
    };
  }

  // Normalize all polygons to CCW so CW / CCW boundary tracing is consistent
  const ccwPolys = obstacles
    .filter((o) => o.vertices.length >= 3)
    .map((o) => ensureCCW(o.vertices));

  const path: Point[] = [{ ...start }];
  const markers: Bug2Marker[] = [];

  const stepSize = Math.max(2, params.stepSize);
  const mTol = Math.max(1.5, params.mLineTolerance);
  const maxSteps = params.maxSteps;
  const dirSign = params.direction === 'ccw' ? 1 : -1;

  let pos: Point = { ...start };
  let mode: 'm_line' | 'follow' = 'm_line';

  // Boundary following state
  let curObs = -1;
  let curEdge = -1;
  let curEdgeT = 0;
  let hitPoint: Point = { ...start };
  let hitObsIdx = -1;
  let hitEdgeIdx = -1;
  let hitEdgeU = 0;
  let hitDistToGoal = Infinity;
  let stepsOnBoundary = 0;
  let hitCount = 0;
  let leaveCount = 0;
  let reversedForHit = false;
  let activeDirSign = dirSign;
  const visitedHits: Point[] = [];

  const findFirstObstacleIntersection = (a: Point, b: Point): EdgeHit | null => {
    const segLen = dist(a, b);
    if (segLen < 1e-7) return null;
    const ux = (b.x - a.x) / segLen;
    const uy = (b.y - a.y) / segLen;

    let best: EdgeHit | null = null;
    let bestT = Infinity;

    for (let o = 0; o < ccwPolys.length; o++) {
      const verts = ccwPolys[o];
      const n = verts.length;
      for (let e = 0; e < n; e++) {
        const c = verts[e];
        const d = verts[(e + 1) % n];
        const inter = segmentIntersection(a, b, c, d);
        if (inter && inter.t < bestT) {
          // Only count as a hit if stepping slightly past the intersection enters the polygon interior.
          // This prevents false hits when leaving an obstacle boundary into free space.
          const remDist = (1 - inter.t) * segLen;
          const probeOffset = Math.min(0.35, remDist * 0.5);
          if (probeOffset <= 1e-6) continue;
          const probe = {
            x: inter.point.x + ux * probeOffset,
            y: inter.point.y + uy * probeOffset,
          };
          if (isPointInPolygon(probe, verts, false)) {
            bestT = inter.t;
            best = {
              point: inter.point,
              t: inter.t,
              obsIdx: o,
              edgeIdx: e,
              edgeU: inter.u,
            };
          }
        }
      }
    }
    return best;
  };

  const canLeaveTowardGoal = (pt: Point, activeObsIdx: number): boolean => {
    const dGoal = dist(pt, goal);
    if (dGoal < 1e-3) return true;
    const ux = (goal.x - pt.x) / dGoal;
    const uy = (goal.y - pt.y) / dGoal;
    for (const dProbe of [0.35, 1.5]) {
      const step = Math.min(dProbe, dGoal * 0.5);
      const probe = { x: pt.x + ux * step, y: pt.y + uy * step };
      if (!isPointInMap(probe, width, height)) return false;
      for (let o = 0; o < ccwPolys.length; o++) {
        if (isPointInPolygon(probe, ccwPolys[o], false)) {
          return false;
        }
      }
      if (activeObsIdx >= 0 && isPointInPolygon(probe, ccwPolys[activeObsIdx], false)) {
        return false;
      }
    }
    return true;
  };

  const isOnMLine = (pt: Point): boolean => {
    const segDist = pointToSegmentDistance(pt, start, goal);
    return segDist <= mTol;
  };

  let status: PlanningResult['status'] = 'max_iterations';
  let statusMessage = 'Numero massimo di passi raggiunto senza completare il percorso.';

  for (let step = 0; step < maxSteps; step++) {
    const dToGoal = dist(pos, goal);
    if (dToGoal <= stepSize) {
      // Check clear final step
      const hit = findFirstObstacleIntersection(pos, goal);
      if (!hit) {
        path.push({ ...goal });
        status = 'success';
        statusMessage = 'Obiettivo raggiunto seguendo la M-line e i contorni.';
        break;
      }
    }

    if (mode === 'm_line') {
      const dirX = (goal.x - pos.x) / dToGoal;
      const dirY = (goal.y - pos.y) / dToGoal;
      const candidate = {
        x: pos.x + dirX * Math.min(stepSize, dToGoal),
        y: pos.y + dirY * Math.min(stepSize, dToGoal),
      };

      const hit = findFirstObstacleIntersection(pos, candidate);
      if (!hit) {
        pos = candidate;
        path.push({ ...pos });
      } else {
        // Hit an obstacle!
        pos = { ...hit.point };
        path.push({ ...pos });

        // Check if we hit this same spot before while attempting Bug2
        const alreadyHit = visitedHits.some((vh) => dist(vh, pos) < 0.75);
        if (alreadyHit) {
          status = 'unreachable';
          statusMessage = 'Ciclo chiuso rilevato su un punto di impatto: obiettivo irraggiungibile.';
          break;
        }
        visitedHits.push({ ...pos });

        hitCount++;
        hitPoint = { ...pos };
        hitDistToGoal = dist(hitPoint, goal);
        markers.push({
          point: { ...hitPoint },
          type: 'hit',
          label: `H${hitCount}`,
        });

        curObs = hit.obsIdx;
        curEdge = hit.edgeIdx;
        curEdgeT = hit.edgeU;
        hitObsIdx = hit.obsIdx;
        hitEdgeIdx = hit.edgeIdx;
        hitEdgeU = hit.edgeU;
        stepsOnBoundary = 0;
        reversedForHit = false;
        activeDirSign = dirSign;
        mode = 'follow';
      }
    } else {
      // Follow obstacle boundary along polygon edges (checking M-line on each sub-segment)
      const verts = ccwPolys[curObs];
      const n = verts.length;
      let remaining = stepSize;
      let leftBoundary = false;
      let failedInFollow = false;

      let guard = 0;
      while (remaining > 1e-4 && guard < n + 2) {
        guard++;
        const vA = verts[curEdge];
        const vB = verts[(curEdge + 1) % n];
        const edgeLen = dist(vA, vB);
        if (edgeLen < 1e-5) {
          curEdge = (curEdge + activeDirSign + n) % n;
          curEdgeT = activeDirSign > 0 ? 0 : 1;
          continue;
        }

        const targetT = activeDirSign > 0 ? 1 : 0;
        const distLeftOnEdge = Math.abs(targetT - curEdgeT) * edgeLen;
        const subStart = { ...pos };
        let subEnd: Point;
        let reachedCorner = false;

        if (remaining <= distLeftOnEdge) {
          const dt = (remaining / edgeLen) * activeDirSign;
          const nextT = curEdgeT + dt;
          subEnd = {
            x: vA.x + nextT * (vB.x - vA.x),
            y: vA.y + nextT * (vB.y - vA.y),
          };
          curEdgeT = nextT;
          remaining = 0;
        } else {
          subEnd = { ...(activeDirSign > 0 ? vB : vA) };
          reachedCorner = true;
          remaining -= distLeftOnEdge;
        }

        // Check if stepping along this edge intersects another obstacle (overlapping polygons)
        let otherHit: EdgeHit | null = null;
        let minOtherT = Infinity;
        for (let o2 = 0; o2 < ccwPolys.length; o2++) {
          if (o2 === curObs) continue;
          const v2 = ccwPolys[o2];
          for (let e2 = 0; e2 < v2.length; e2++) {
            const inter = segmentIntersection(subStart, subEnd, v2[e2], v2[(e2 + 1) % v2.length]);
            if (inter && inter.t > 1e-3 && inter.t < minOtherT) {
              minOtherT = inter.t;
              otherHit = {
                point: inter.point,
                t: inter.t,
                obsIdx: o2,
                edgeIdx: e2,
                edgeU: inter.u,
              };
            }
          }
        }

        if (otherHit) {
          pos = otherHit.point;
          path.push({ ...pos });
          curObs = otherHit.obsIdx;
          curEdge = otherHit.edgeIdx;
          curEdgeT = otherHit.edgeU;
          stepsOnBoundary++;
          break;
        }

        // Check map boundary on wall-attached obstacles
        if (!isPointInMap(subEnd, width, height, 0.5)) {
          if (!reversedForHit && hitObsIdx >= 0) {
            reversedForHit = true;
            activeDirSign = -activeDirSign;
            pos = { ...hitPoint };
            path.push({ ...pos });
            curObs = hitObsIdx;
            curEdge = hitEdgeIdx;
            curEdgeT = hitEdgeU;
            stepsOnBoundary = 0;
          } else {
            status = 'unreachable';
            statusMessage = 'Il contorno dell’ostacolo esce dal bordo della mappa.';
            failedInFollow = true;
          }
          break;
        }

        pos = subEnd;
        path.push({ ...pos });
        stepsOnBoundary++;

        if (reachedCorner) {
          curEdge = (curEdge + activeDirSign + n) % n;
          curEdgeT = activeDirSign > 0 ? 0 : 1;
        }

        // Exact M-line intersection check on this sub-segment (never cuts corners!)
        const mLineCross = segmentIntersection(subStart, pos, start, goal);
        const checkPt = mLineCross ? mLineCross.point : pos;
        const onM = mLineCross !== null || isOnMLine(pos);

        if (
          onM &&
          dist(checkPt, hitPoint) > 0.25 &&
          dist(checkPt, goal) < hitDistToGoal - 0.1 &&
          canLeaveTowardGoal(checkPt, curObs)
        ) {
          pos = { ...checkPt };
          if (!mLineCross) {
            const proj = closestPointOnSegment(pos, start, goal);
            if (dist(pos, proj.point) <= mTol && canLeaveTowardGoal(proj.point, curObs)) {
              pos = proj.point;
            }
          }
          path[path.length - 1] = { ...pos };
          leaveCount++;
          markers.push({
            point: { ...pos },
            type: 'leave',
            label: `L${leaveCount}`,
          });
          mode = 'm_line';
          leftBoundary = true;
          break;
        }

        // Check full loop back to hitPoint
        if (stepsOnBoundary > 6 && dist(pos, hitPoint) <= stepSize * 1.15) {
          status = 'unreachable';
          statusMessage = 'Perimetrato l’intero ostacolo senza trovare un punto di uscita valido.';
          failedInFollow = true;
          break;
        }
      }

      if (failedInFollow) break;
      if (leftBoundary) continue;
    }
  }

  return {
    algorithmId: 'bug2',
    status,
    statusMessage,
    path,
    overlays: {
      mLine: { a: start, b: goal },
      bug2Markers: markers,
    },
    metrics: {
      pathLength: status === 'success' ? computePathLength(path) : computePathLength(path),
      computationTimeMs: performance.now() - t0,
      exploredCount: path.length,
      exploredLabel: 'Passi simulati',
      minClearance: computeMinClearance(path, obstacles),
    },
  };
}
