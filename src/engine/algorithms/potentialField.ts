import {
  ContourSegment,
  Obstacle,
  PlanningResult,
  Point,
  PotentialFieldParams,
  PotentialGridData,
} from '../../types/planning';
import {
  clamp,
  computeMinClearance,
  computePathLength,
  dist,
  distanceToPolygon,
  hasLineOfSight,
  isPointInMap,
  isPointInObstacles,
} from '../geometry';

const D_STAR = 90;
const REP_SCALE = 3_000_000;

function evaluatePotentialAndForce(
  p: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: PotentialFieldParams
): { u: number; fx: number; fy: number } {
  const dxG = goal.x - p.x;
  const dyG = goal.y - p.y;
  const dG = Math.hypot(dxG, dyG);

  // Conic-quadratic attractive potential
  let uAtt = 0;
  let fxAtt = 0;
  let fyAtt = 0;
  if (dG > 1e-6) {
    if (dG <= D_STAR) {
      uAtt = 0.5 * params.kAtt * dG * dG;
      fxAtt = params.kAtt * dxG;
      fyAtt = params.kAtt * dyG;
    } else {
      uAtt = D_STAR * params.kAtt * dG - 0.5 * params.kAtt * D_STAR * D_STAR;
      const scale = (D_STAR * params.kAtt) / dG;
      fxAtt = scale * dxG;
      fyAtt = scale * dyG;
    }
  }

  let uRep = 0;
  let fxRep = 0;
  let fyRep = 0;
  const d0 = Math.max(10, params.d0);

  for (let i = 0; i < obstacles.length; i++) {
    const { distance, closestPoint } = distanceToPolygon(p, obstacles[i].vertices);
    if (distance <= d0) {
      const dSafe = Math.max(2.0, distance);
      const invDiff = 1 / dSafe - 1 / d0;
      uRep += 0.5 * params.kRep * REP_SCALE * invDiff * invDiff;

      const ux = p.x - closestPoint.x;
      const uy = p.y - closestPoint.y;
      const len = Math.hypot(ux, uy);
      if (len > 1e-6) {
        const mag = (params.kRep * REP_SCALE * invDiff) / (dSafe * dSafe);
        fxRep += mag * (ux / len);
        fyRep += mag * (uy / len);
      }
    }
  }

  // Gentle border repulsion so robot doesn't walk off canvas edge
  const borderD0 = 16;
  const borders = [
    { d: p.x, nx: 1, ny: 0 },
    { d: width - p.x, nx: -1, ny: 0 },
    { d: p.y, nx: 0, ny: 1 },
    { d: height - p.y, nx: 0, ny: -1 },
  ];
  for (const b of borders) {
    if (b.d < borderD0) {
      const dSafe = Math.max(1.5, b.d);
      const invDiff = 1 / dSafe - 1 / borderD0;
      const mag = (0.5 * REP_SCALE * invDiff) / (dSafe * dSafe);
      fxRep += mag * b.nx;
      fyRep += mag * b.ny;
    }
  }

  return {
    u: uAtt + uRep,
    fx: fxAtt + fxRep,
    fy: fyAtt + fyRep,
  };
}

export function runPotentialField(
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: PotentialFieldParams
): PlanningResult {
  const t0 = performance.now();

  if (
    !isPointInMap(start, width, height) ||
    !isPointInMap(goal, width, height) ||
    isPointInObstacles(start, obstacles, false) ||
    isPointInObstacles(goal, obstacles, false)
  ) {
    return {
      algorithmId: 'potential_field',
      status: 'invalid_start_goal',
      statusMessage: 'Partenza o obiettivo si trova dentro un ostacolo o fuori dalla mappa.',
      path: [],
      overlays: {},
      metrics: {
        pathLength: 0,
        computationTimeMs: performance.now() - t0,
        exploredCount: 0,
        exploredLabel: 'Passi gradiente',
        minClearance: 0,
      },
    };
  }

  // Compute potential field grid for heatmap, contours & vector visualization
  let potentialGrid: PotentialGridData | undefined;
  if (params.showHeatmap || params.showVectors || params.showContours) {
    const cols = 100;
    const rows = 70;
    const cellWidth = width / cols;
    const cellHeight = height / rows;
    const rawValues = new Float32Array(cols * rows);
    const values = new Float32Array(cols * rows);
    const contourField = new Float32Array(cols * rows);
    const vectors: { x: number; y: number; dx: number; dy: number }[] = [];

    const maxAttRef = Math.max(1, D_STAR * params.kAtt * Math.hypot(width, height) * 0.5);

    for (let r = 0; r < rows; r++) {
      const py = (r + 0.5) * cellHeight;
      for (let c = 0; c < cols; c++) {
        const px = (c + 0.5) * cellWidth;
        const idx = r * cols + c;
        const pt = { x: px, y: py };

        if (isPointInObstacles(pt, obstacles, true)) {
          rawValues[idx] = -1; // inside obstacle marker
          continue;
        }

        const { u, fx, fy } = evaluatePotentialAndForce(pt, goal, obstacles, width, height, params);
        rawValues[idx] = u;

        // Sample coarse vector field every 4 cells
        if (params.showVectors && r % 4 === 2 && c % 4 === 2) {
          const fMag = Math.hypot(fx, fy);
          if (fMag > 1e-4) {
            vectors.push({
              x: px,
              y: py,
              dx: fx / fMag,
              dy: fy / fMag,
            });
          }
        }
      }
    }

    // Log-compressed normalization for crisp heatmap visibility
    const logCap = Math.log1p(maxAttRef * 4);
    const powCap = Math.pow(maxAttRef * 3.5, 0.3);
    for (let i = 0; i < rawValues.length; i++) {
      if (rawValues[i] < 0) {
        values[i] = 1;
        contourField[i] = 1.05;
      } else {
        values[i] = clamp(Math.log1p(rawValues[i]) / logCap, 0, 1);
        contourField[i] = clamp(Math.pow(rawValues[i], 0.3) / powCap, 0, 1.05);
      }
    }

    // Extract concentric iso-potential contour lines via Marching Squares
    const contours: ContourSegment[] = [];
    if (params.showContours) {
      const numLevels = 16;
      const interp = (p1: Point, p2: Point, v1: number, v2: number, iso: number): Point => {
        const denom = v2 - v1;
        const t = Math.abs(denom) < 1e-7 ? 0.5 : clamp((iso - v1) / denom, 0, 1);
        return {
          x: p1.x + t * (p2.x - p1.x),
          y: p1.y + t * (p2.y - p1.y),
        };
      };

      for (let lvlIdx = 1; lvlIdx <= numLevels; lvlIdx++) {
        const iso = (lvlIdx / (numLevels + 1)) * 0.98;
        const isMajor = lvlIdx % 3 === 0;

        for (let r = 0; r < rows - 1; r++) {
          const y0 = (r + 0.5) * cellHeight;
          const y1 = (r + 1.5) * cellHeight;
          for (let c = 0; c < cols - 1; c++) {
            const i00 = r * cols + c;
            const i10 = i00 + 1;
            const i11 = i00 + cols + 1;
            const i01 = i00 + cols;

            // Skip cells completely inside obstacles
            if (
              rawValues[i00] < 0 &&
              rawValues[i10] < 0 &&
              rawValues[i11] < 0 &&
              rawValues[i01] < 0
            ) {
              continue;
            }

            const v00 = contourField[i00];
            const v10 = contourField[i10];
            const v11 = contourField[i11];
            const v01 = contourField[i01];

            let code = 0;
            if (v00 >= iso) code |= 8;
            if (v10 >= iso) code |= 4;
            if (v11 >= iso) code |= 2;
            if (v01 >= iso) code |= 1;

            if (code === 0 || code === 15) continue;

            const x0 = (c + 0.5) * cellWidth;
            const x1 = (c + 1.5) * cellWidth;
            const p00 = { x: x0, y: y0 };
            const p10 = { x: x1, y: y0 };
            const p11 = { x: x1, y: y1 };
            const p01 = { x: x0, y: y1 };

            const top = () => interp(p00, p10, v00, v10, iso);
            const right = () => interp(p10, p11, v10, v11, iso);
            const bottom = () => interp(p01, p11, v01, v11, iso);
            const left = () => interp(p00, p01, v00, v01, iso);

            switch (code) {
              case 1:
              case 14:
                contours.push({ a: left(), b: bottom(), isMajor });
                break;
              case 2:
              case 13:
                contours.push({ a: bottom(), b: right(), isMajor });
                break;
              case 3:
              case 12:
                contours.push({ a: left(), b: right(), isMajor });
                break;
              case 4:
              case 11:
                contours.push({ a: top(), b: right(), isMajor });
                break;
              case 5: {
                const center = (v00 + v10 + v11 + v01) * 0.25;
                if (center >= iso) {
                  contours.push({ a: left(), b: top(), isMajor });
                  contours.push({ a: bottom(), b: right(), isMajor });
                } else {
                  contours.push({ a: left(), b: bottom(), isMajor });
                  contours.push({ a: top(), b: right(), isMajor });
                }
                break;
              }
              case 6:
              case 9:
                contours.push({ a: top(), b: bottom(), isMajor });
                break;
              case 7:
              case 8:
                contours.push({ a: left(), b: top(), isMajor });
                break;
              case 10: {
                const center = (v00 + v10 + v11 + v01) * 0.25;
                if (center >= iso) {
                  contours.push({ a: top(), b: right(), isMajor });
                  contours.push({ a: left(), b: bottom(), isMajor });
                } else {
                  contours.push({ a: left(), b: top(), isMajor });
                  contours.push({ a: bottom(), b: right(), isMajor });
                }
                break;
              }
            }
          }
        }
      }
    }

    potentialGrid = {
      cols,
      rows,
      cellWidth,
      cellHeight,
      values,
      vectors,
      contours,
    };
  }

  // Gradient descent path tracing
  const path: Point[] = [{ ...start }];
  let pos: Point = { ...start };
  const stepSize = Math.max(1.5, params.stepSize);
  const maxSteps = Math.max(100, params.maxSteps);

  let status: PlanningResult['status'] = 'max_iterations';
  let statusMessage = 'Numero massimo di iterazioni raggiunto durante la discesa del gradiente.';

  for (let step = 0; step < maxSteps; step++) {
    const dGoal = dist(pos, goal);
    if (dGoal <= stepSize * 1.1 && hasLineOfSight(pos, goal, obstacles, width, height)) {
      path.push({ ...goal });
      status = 'success';
      statusMessage = 'Obiettivo raggiunto tramite discesa lungo l’antigradiente.';
      break;
    }

    const { fx, fy } = evaluatePotentialAndForce(pos, goal, obstacles, width, height, params);
    const fMag = Math.hypot(fx, fy);

    if (fMag < 1e-3) {
      status = 'local_minimum';
      statusMessage = 'Minimo locale rilevato: gradiente nullo tra attrazione e repulsione.';
      break;
    }

    const actualStep = Math.min(stepSize, dGoal);
    const nextPos: Point = {
      x: clamp(pos.x + (fx / fMag) * actualStep, 1, width - 1),
      y: clamp(pos.y + (fy / fMag) * actualStep, 1, height - 1),
    };

    if (
      isPointInObstacles(nextPos, obstacles, false) ||
      !hasLineOfSight(pos, nextPos, obstacles, width, height)
    ) {
      status = 'local_minimum';
      statusMessage = 'Bloccato contro un ostacolo o in un minimo locale del campo.';
      break;
    }

    pos = nextPos;
    path.push({ ...pos });

    // Oscillation / local minimum stagnation check over a 24-step window
    if (path.length > 26) {
      const prev24 = path[path.length - 25];
      if (dist(pos, prev24) < stepSize * 1.2) {
        status = 'local_minimum';
        statusMessage =
          'Minimo locale rilevato: il robot oscilla senza progredire verso l’obiettivo.';
        break;
      }
    }
  }

  return {
    algorithmId: 'potential_field',
    status,
    statusMessage,
    path,
    overlays: {
      potentialGrid,
    },
    metrics: {
      pathLength: computePathLength(path),
      computationTimeMs: performance.now() - t0,
      exploredCount: path.length,
      exploredLabel: 'Passi gradiente',
      minClearance: computeMinClearance(path, obstacles),
    },
  };
}
