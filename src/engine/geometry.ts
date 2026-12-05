import { Obstacle, Point } from '../types/planning';

export const EPS = 1e-6;

export function distSq(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function scale(v: Point, s: number): Point {
  return { x: v.x * s, y: v.y * s };
}

export function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

export function cross(a: Point, b: Point): number {
  return a.x * b.y - a.y * b.x;
}

export function orient(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function polygonSignedArea(vertices: Point[]): number {
  let area = 0;
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function ensureCCW(vertices: Point[]): Point[] {
  if (vertices.length < 3) return vertices;
  return polygonSignedArea(vertices) < 0 ? [...vertices].reverse() : vertices;
}

export function polygonCentroid(vertices: Point[]): Point {
  const n = vertices.length;
  if (n === 0) return { x: 0, y: 0 };
  let cx = 0;
  let cy = 0;
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const p0 = vertices[i];
    const p1 = vertices[(i + 1) % n];
    const a = p0.x * p1.y - p1.x * p0.y;
    signedArea += a;
    cx += (p0.x + p1.x) * a;
    cy += (p0.y + p1.y) * a;
  }
  signedArea *= 0.5;
  if (Math.abs(signedArea) < EPS) {
    const avgX = vertices.reduce((s, v) => s + v.x, 0) / n;
    const avgY = vertices.reduce((s, v) => s + v.y, 0) / n;
    return { x: avgX, y: avgY };
  }
  return {
    x: cx / (6 * signedArea),
    y: cy / (6 * signedArea),
  };
}

export function closestPointOnSegment(p: Point, a: Point, b: Point): { point: Point; t: number; distSq: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < EPS) {
    return { point: { x: a.x, y: a.y }, t: 0, distSq: distSq(p, a) };
  }
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq, 0, 1);
  const proj = { x: a.x + t * abx, y: a.y + t * aby };
  return { point: proj, t, distSq: distSq(p, proj) };
}

export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  return Math.sqrt(closestPointOnSegment(p, a, b).distSq);
}

export function isPointOnSegment(p: Point, a: Point, b: Point, eps = 1e-4): boolean {
  return pointToSegmentDistance(p, a, b) <= eps;
}

export function isPointOnPolygonBoundary(p: Point, vertices: Point[], eps = 1e-4): boolean {
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    if (isPointOnSegment(p, vertices[i], vertices[(i + 1) % n], eps)) {
      return true;
    }
  }
  return false;
}

/**
 * Ray-casting point-in-polygon test.
 * Returns true if p is strictly inside (or on boundary when includeBoundary = true).
 */
export function isPointInPolygon(p: Point, vertices: Point[], includeBoundary = true): boolean {
  if (vertices.length < 3) return false;
  if (isPointOnPolygonBoundary(p, vertices, 1e-4)) {
    return includeBoundary;
  }
  let inside = false;
  const n = vertices.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;

    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInObstacles(p: Point, obstacles: Obstacle[], includeBoundary = true): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    if (isPointInPolygon(p, obstacles[i].vertices, includeBoundary)) {
      return true;
    }
  }
  return false;
}

export function isPointInMap(p: Point, width: number, height: number, margin = 0): boolean {
  return p.x >= margin && p.x <= width - margin && p.y >= margin && p.y <= height - margin;
}

export function segmentIntersection(
  a: Point,
  b: Point,
  c: Point,
  d: Point
): { intersects: boolean; proper: boolean; t: number; u: number; point: Point } | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const rxs = cross(r, s);
  const qmp = sub(c, a);
  const qmpxr = cross(qmp, r);

  if (Math.abs(rxs) < 1e-9) {
    return null; // Parallel or collinear
  }

  const t = cross(qmp, s) / rxs;
  const u = qmpxr / rxs;

  if (t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) {
    const ct = clamp(t, 0, 1);
    const cu = clamp(u, 0, 1);
    const proper = ct > 1e-5 && ct < 1 - 1e-5 && cu > 1e-5 && cu < 1 - 1e-5;
    return {
      intersects: true,
      proper,
      t: ct,
      u: cu,
      point: { x: a.x + ct * r.x, y: a.y + ct * r.y },
    };
  }

  return null;
}

/**
 * Robust visibility / collision-free segment check against polygonal obstacles.
 * Splits segment AB at all edge intersection t-parameters and verifies no sub-segment midpoint
 * lies strictly inside any polygon, and no proper edge crossing occurs.
 */
export function hasLineOfSight(
  a: Point,
  b: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  clearanceMargin = 0
): boolean {
  if (!isPointInMap(a, width, height, 0) || !isPointInMap(b, width, height, 0)) {
    return false;
  }

  // Quick check of midpoint if segment is tiny
  if (distSq(a, b) < 1e-6) {
    return !isPointInObstacles(a, obstacles, false);
  }

  for (let o = 0; o < obstacles.length; o++) {
    const verts = obstacles[o].vertices;
    const n = verts.length;
    if (n < 3) continue;

    // Bounding box early reject
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      if (verts[i].x < minX) minX = verts[i].x;
      if (verts[i].y < minY) minY = verts[i].y;
      if (verts[i].x > maxX) maxX = verts[i].x;
      if (verts[i].y > maxY) maxY = verts[i].y;
    }
    const segMinX = Math.min(a.x, b.x) - clearanceMargin - 1;
    const segMaxX = Math.max(a.x, b.x) + clearanceMargin + 1;
    const segMinY = Math.min(a.y, b.y) - clearanceMargin - 1;
    const segMaxY = Math.max(a.y, b.y) + clearanceMargin + 1;
    if (maxX < segMinX || minX > segMaxX || maxY < segMinY || minY > segMaxY) {
      continue;
    }

    const tValues: number[] = [0, 1];

    for (let i = 0; i < n; i++) {
      const c = verts[i];
      const d = verts[(i + 1) % n];

      const inter = segmentIntersection(a, b, c, d);
      if (inter) {
        if (inter.proper) {
          return false;
        }
        tValues.push(inter.t);
      }

      // Check collinear overlap endpoints
      if (isPointOnSegment(c, a, b, 1e-4)) {
        const len = dist(a, b);
        if (len > EPS) {
          const proj = dot(sub(c, a), sub(b, a)) / (len * len);
          if (proj >= 0 && proj <= 1) tValues.push(proj);
        }
      }
      if (isPointOnSegment(d, a, b, 1e-4)) {
        const len = dist(a, b);
        if (len > EPS) {
          const proj = dot(sub(d, a), sub(b, a)) / (len * len);
          if (proj >= 0 && proj <= 1) tValues.push(proj);
        }
      }

      // Optional clearance margin check (distance between segments AB and CD)
      if (clearanceMargin > 0) {
        if (segmentToSegmentDistance(a, b, c, d) < clearanceMargin - 1e-3) {
          return false;
        }
      }
    }

    tValues.sort((x, y) => x - y);
    for (let i = 0; i < tValues.length - 1; i++) {
      const t0 = tValues[i];
      const t1 = tValues[i + 1];
      if (t1 - t0 < 1e-5) continue;
      const tm = (t0 + t1) * 0.5;
      const mid = { x: a.x + tm * (b.x - a.x), y: a.y + tm * (b.y - a.y) };
      // Strictly inside polygon -> segment cuts through interior!
      if (isPointInPolygon(mid, verts, false)) {
        return false;
      }
    }
  }

  return true;
}

export function segmentToSegmentDistance(a: Point, b: Point, c: Point, d: Point): number {
  const inter = segmentIntersection(a, b, c, d);
  if (inter) return 0;
  return Math.min(
    pointToSegmentDistance(a, c, d),
    pointToSegmentDistance(b, c, d),
    pointToSegmentDistance(c, a, b),
    pointToSegmentDistance(d, a, b)
  );
}

/**
 * Closest point and distance from p to polygon boundary (returns distance 0 if inside).
 */
export function distanceToPolygon(
  p: Point,
  vertices: Point[]
): { distance: number; closestPoint: Point } {
  let minD2 = Infinity;
  let best: Point = vertices[0] ?? p;
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const res = closestPointOnSegment(p, vertices[i], vertices[(i + 1) % n]);
    if (res.distSq < minD2) {
      minD2 = res.distSq;
      best = res.point;
    }
  }
  return {
    distance: Math.sqrt(minD2),
    closestPoint: best,
  };
}

export function distanceToObstacles(
  p: Point,
  obstacles: Obstacle[]
): { distance: number; closestPoint: Point; obstacleIndex: number } {
  let minD = Infinity;
  let best: Point = p;
  let bestIdx = -1;
  for (let i = 0; i < obstacles.length; i++) {
    const res = distanceToPolygon(p, obstacles[i].vertices);
    if (res.distance < minD) {
      minD = res.distance;
      best = res.closestPoint;
      bestIdx = i;
    }
  }
  return { distance: minD, closestPoint: best, obstacleIndex: bestIdx };
}

export function computePathLength(path: Point[]): number {
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    total += dist(path[i], path[i + 1]);
  }
  return total;
}

export function computeMinClearance(path: Point[], obstacles: Obstacle[]): number {
  if (path.length === 0 || obstacles.length === 0) return Infinity;
  let minC = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = distanceToObstacles(path[i], obstacles).distance;
    if (d < minC) minC = d;
  }
  // Also sample along path segments for accurate clearance
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const segLen = dist(a, b);
    const steps = Math.max(1, Math.min(20, Math.ceil(segLen / 12)));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const pt = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
      const d = distanceToObstacles(pt, obstacles).distance;
      if (d < minC) minC = d;
    }
  }
  return minC;
}

export function samplePointAlongPath(path: Point[], progress: number): { point: Point; angle: number } {
  if (path.length === 0) return { point: { x: 0, y: 0 }, angle: 0 };
  if (path.length === 1) return { point: path[0], angle: 0 };

  const totalLen = computePathLength(path);
  if (totalLen < EPS) {
    return { point: path[0], angle: 0 };
  }

  const targetDist = clamp(progress, 0, 1) * totalLen;
  let acc = 0;

  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const segLen = dist(a, b);
    if (acc + segLen >= targetDist || i === path.length - 2) {
      const localT = segLen > EPS ? clamp((targetDist - acc) / segLen, 0, 1) : 0;
      return {
        point: {
          x: a.x + localT * (b.x - a.x),
          y: a.y + localT * (b.y - a.y),
        },
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
    acc += segLen;
  }

  const last = path[path.length - 1];
  const prev = path[path.length - 2];
  return { point: last, angle: Math.atan2(last.y - prev.y, last.x - prev.x) };
}

/**
 * Checks if a candidate polygon has any self-intersections.
 */
export function isSimplePolygon(vertices: Point[]): boolean {
  const n = vertices.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent
      const c = vertices[j];
      const d = vertices[(j + 1) % n];
      const inter = segmentIntersection(a, b, c, d);
      if (inter && inter.intersects) return false;
    }
  }
  return Math.abs(polygonSignedArea(vertices)) > 25;
}
