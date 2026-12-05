import { Point } from '../../types/planning';
import { dist } from '../geometry';

export interface GraphNeighbor {
  to: number;
  cost: number;
}

export function aStarSearch(
  nodes: Point[],
  adjacency: GraphNeighbor[][],
  startIdx: number,
  goalIdx: number
): { pathIndices: number[]; visitedCount: number } {
  const n = nodes.length;
  if (startIdx < 0 || goalIdx < 0 || startIdx >= n || goalIdx >= n) {
    return { pathIndices: [], visitedCount: 0 };
  }

  const gScore = new Float64Array(n).fill(Infinity);
  const fScore = new Float64Array(n).fill(Infinity);
  const cameFrom = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);

  gScore[startIdx] = 0;
  fScore[startIdx] = dist(nodes[startIdx], nodes[goalIdx]);

  // Simple binary min-heap on [fScore, nodeIndex]
  const heap: { idx: number; f: number }[] = [{ idx: startIdx, f: fScore[startIdx] }];
  let visitedCount = 0;

  const push = (item: { idx: number; f: number }) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      const tmp = heap[p];
      heap[p] = heap[i];
      heap[i] = tmp;
      i = p;
    }
  };

  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const len = heap.length;
      while (true) {
        let smallest = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < len && heap[l].f < heap[smallest].f) smallest = l;
        if (r < len && heap[r].f < heap[smallest].f) smallest = r;
        if (smallest === i) break;
        const tmp = heap[i];
        heap[i] = heap[smallest];
        heap[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  };

  while (heap.length > 0) {
    const current = pop();
    const u = current.idx;
    if (closed[u]) continue;
    closed[u] = 1;
    visitedCount++;

    if (u === goalIdx) {
      const pathIndices: number[] = [];
      let curr = goalIdx;
      while (curr !== -1) {
        pathIndices.push(curr);
        curr = cameFrom[curr];
      }
      pathIndices.reverse();
      return { pathIndices, visitedCount };
    }

    const neighbors = adjacency[u];
    for (let i = 0; i < neighbors.length; i++) {
      const { to: v, cost } = neighbors[i];
      if (closed[v]) continue;
      const tentativeG = gScore[u] + cost;
      if (tentativeG < gScore[v]) {
        cameFrom[v] = u;
        gScore[v] = tentativeG;
        fScore[v] = tentativeG + dist(nodes[v], nodes[goalIdx]);
        push({ idx: v, f: fScore[v] });
      }
    }
  }

  return { pathIndices: [], visitedCount };
}
