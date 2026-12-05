import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, MousePointer, PenTool, RotateCcw, Trash2, X } from 'lucide-react';
import {
  dist,
  isPointInMap,
  isPointInObstacles,
  isPointInPolygon,
  isSimplePolygon,
} from '../engine/geometry';
import {
  AlgorithmId,
  Obstacle,
  PlanningResult,
  Point,
  PotentialGridData,
  ToolMode,
} from '../types/planning';
import { samplePointAlongPath } from '../engine/geometry';

interface PlannerCanvasProps {
  width: number;
  height: number;
  start: Point;
  goal: Point;
  obstacles: Obstacle[];
  algorithmId: AlgorithmId;
  result: PlanningResult;
  toolMode: ToolMode;
  animProgress: number;
  showHeatmap: boolean;
  showContours: boolean;
  showVectors: boolean;
  onChangeToolMode: (mode: ToolMode) => void;
  onUpdateStart: (pt: Point) => void;
  onUpdateGoal: (pt: Point) => void;
  onMoveObstacle: (id: string, deltaX: number, deltaY: number) => void;
  onAddObstacle: (vertices: Point[]) => void;
  onDeleteObstacle: (id: string) => void;
}

type DragTarget =
  | { type: 'start' }
  | { type: 'goal' }
  | { type: 'obstacle'; id: string; lastPt: Point };

function potentialColor(normVal: number): [number, number, number, number] {
  // Smooth scientific colormap: low = pale cyan/sky, mid = warm amber, high = coral red
  const t = Math.max(0, Math.min(1, normVal));
  if (t < 0.35) {
    const u = t / 0.35;
    // #E0F2FE -> #BAE6FD -> #FDE68A
    const r = Math.round(224 + u * (253 - 224));
    const g = Math.round(242 + u * (230 - 242));
    const b = Math.round(254 + u * (138 - 254));
    return [r, g, b, 150];
  } else if (t < 0.7) {
    const u = (t - 0.35) / 0.35;
    // #FDE68A -> #FB923C
    const r = Math.round(253 + u * (251 - 253));
    const g = Math.round(230 + u * (146 - 230));
    const b = Math.round(138 + u * (60 - 138));
    return [r, g, b, 170];
  } else {
    const u = (t - 0.7) / 0.3;
    // #FB923C -> #DC2626
    const r = Math.round(251 + u * (220 - 251));
    const g = Math.round(146 + u * (38 - 146));
    const b = Math.round(60 + u * (38 - 60));
    return [r, g, b, 185];
  }
}

export const PlannerCanvas: React.FC<PlannerCanvasProps> = ({
  width,
  height,
  start,
  goal,
  obstacles,
  algorithmId,
  result,
  toolMode,
  animProgress,
  showHeatmap,
  showContours,
  showVectors,
  onChangeToolMode,
  onUpdateStart,
  onUpdateGoal,
  onMoveObstacle,
  onAddObstacle,
  onDeleteObstacle,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<Point | null>(null);
  const [drawingVerts, setDrawingVerts] = useState<Point[]>([]);
  const [drawError, setDrawError] = useState<string | null>(null);

  // Offscreen canvas for potential heatmap
  const heatmapCanvas = useMemo(() => {
    const grid: PotentialGridData | undefined = result.overlays.potentialGrid;
    if (!grid || !showHeatmap) return null;
    const off = document.createElement('canvas');
    off.width = grid.cols;
    off.height = grid.rows;
    const octx = off.getContext('2d');
    if (!octx) return null;
    const imgData = octx.createImageData(grid.cols, grid.rows);
    for (let i = 0; i < grid.values.length; i++) {
      const [r, g, b, a] = potentialColor(grid.values[i]);
      const idx = i * 4;
      imgData.data[idx] = r;
      imgData.data[idx + 1] = g;
      imgData.data[idx + 2] = b;
      imgData.data[idx + 3] = a;
    }
    octx.putImageData(imgData, 0, 0);
    return off;
  }, [result.overlays.potentialGrid, showHeatmap]);

  const toLogicalCoords = useCallback(
    (clientX: number, clientY: number): Point => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * width;
      const y = ((clientY - rect.top) / rect.height) * height;
      return {
        x: Math.max(4, Math.min(width - 4, x)),
        y: Math.max(4, Math.min(height - 4, y)),
      };
    },
    [width, height]
  );

  const finishDrawingPolygon = useCallback(
    (verts: Point[]) => {
      if (verts.length < 3) {
        setDrawError('Servono almeno 3 vertici per chiudere un ostacolo poligonale.');
        return;
      }
      if (!isSimplePolygon(verts)) {
        setDrawError('Il poligono si auto-interseca o è troppo piccolo. Correggi i vertici.');
        return;
      }
      setDrawError(null);
      onAddObstacle(verts);
      setDrawingVerts([]);
    },
    [onAddObstacle]
  );

  // Keyboard shortcuts while drawing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (toolMode !== 'draw') return;
      if (e.key === 'Escape') {
        setDrawingVerts([]);
        setDrawError(null);
      } else if (e.key === 'Backspace' || e.key === 'z') {
        setDrawingVerts((prev) => prev.slice(0, -1));
        setDrawError(null);
      } else if (e.key === 'Enter' && drawingVerts.length >= 3) {
        finishDrawingPolygon(drawingVerts);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toolMode, drawingVerts, finishDrawingPolygon]);

  // Clear drawing state if switching away from draw mode
  useEffect(() => {
    if (toolMode !== 'draw') {
      setDrawingVerts([]);
      setDrawError(null);
    }
  }, [toolMode]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toLogicalCoords(e.clientX, e.clientY);

    if (toolMode === 'draw') {
      if (e.button === 2) {
        setDrawingVerts([]);
        setDrawError(null);
        return;
      }
      // Snap to first vertex if >= 3 vertices
      if (drawingVerts.length >= 3 && dist(pt, drawingVerts[0]) <= 15) {
        finishDrawingPolygon(drawingVerts);
        return;
      }
      setDrawError(null);
      setDrawingVerts((prev) => [...prev, pt]);
      return;
    }

    if (toolMode === 'delete') {
      for (let i = obstacles.length - 1; i >= 0; i--) {
        if (isPointInPolygon(pt, obstacles[i].vertices, true)) {
          onDeleteObstacle(obstacles[i].id);
          return;
        }
      }
      return;
    }

    // Interact mode: Start -> Goal -> Obstacle
    if (dist(pt, start) <= 18) {
      setDragTarget({ type: 'start' });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (dist(pt, goal) <= 18) {
      setDragTarget({ type: 'goal' });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    for (let i = obstacles.length - 1; i >= 0; i--) {
      if (isPointInPolygon(pt, obstacles[i].vertices, true)) {
        setDragTarget({ type: 'obstacle', id: obstacles[i].id, lastPt: pt });
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toLogicalCoords(e.clientX, e.clientY);
    setCursorPos(pt);

    if (dragTarget) {
      if (dragTarget.type === 'start') {
        onUpdateStart(pt);
      } else if (dragTarget.type === 'goal') {
        onUpdateGoal(pt);
      } else if (dragTarget.type === 'obstacle') {
        const dx = pt.x - dragTarget.lastPt.x;
        const dy = pt.y - dragTarget.lastPt.y;
        if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
          onMoveObstacle(dragTarget.id, dx, dy);
          setDragTarget({ type: 'obstacle', id: dragTarget.id, lastPt: pt });
        }
      }
      return;
    }

    // Update hover target for cursor feedback
    if (toolMode === 'interact') {
      if (dist(pt, start) <= 18) {
        setHoverTarget('start');
      } else if (dist(pt, goal) <= 18) {
        setHoverTarget('goal');
      } else {
        const obs = [...obstacles].reverse().find((o) => isPointInPolygon(pt, o.vertices, true));
        setHoverTarget(obs ? `obs:${obs.id}` : null);
      }
    } else if (toolMode === 'delete') {
      const obs = [...obstacles].reverse().find((o) => isPointInPolygon(pt, o.vertices, true));
      setHoverTarget(obs ? `del:${obs.id}` : null);
    } else {
      setHoverTarget(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragTarget) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      setDragTarget(null);
    }
  };

  const handleDoubleClick = () => {
    if (toolMode === 'draw' && drawingVerts.length >= 3) {
      // Remove duplicate click point if double-click added two identical points
      const cleaned = [...drawingVerts];
      if (
        cleaned.length >= 4 &&
        dist(cleaned[cleaned.length - 1], cleaned[cleaned.length - 2]) < 4
      ) {
        cleaned.pop();
      }
      finishDrawingPolygon(cleaned);
    }
  };

  // Main Canvas Render Effect
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Clean studio stage background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    // 2. Potential Field Heatmap (under grid & obstacles)
    if (algorithmId === 'potential_field' && heatmapCanvas && showHeatmap) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(heatmapCanvas, 0, 0, width, height);
      ctx.restore();
    }

    // 2b. Equipotential Concentric Contour Lines
    if (
      algorithmId === 'potential_field' &&
      showContours &&
      result.overlays.potentialGrid?.contours
    ) {
      const contours = result.overlays.potentialGrid.contours;
      ctx.save();
      // Minor contour lines
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let i = 0; i < contours.length; i++) {
        const seg = contours[i];
        if (!seg.isMajor) {
          ctx.moveTo(seg.a.x, seg.a.y);
          ctx.lineTo(seg.b.x, seg.b.y);
        }
      }
      ctx.stroke();

      // Major contour lines (every 3rd level)
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let i = 0; i < contours.length; i++) {
        const seg = contours[i];
        if (seg.isMajor) {
          ctx.moveTo(seg.a.x, seg.a.y);
          ctx.lineTo(seg.b.x, seg.b.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Blueprint Coordinate Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    for (let x = 40; x < width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 40; y < height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Coordinate axis labels
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    for (let x = 100; x < width; x += 100) {
      ctx.fillText(`${x}`, x + 3, 12);
    }
    for (let y = 100; y < height; y += 100) {
      ctx.fillText(`${y}`, 4, y - 3);
    }

    // 4. Algorithm-specific background overlays
    const ov = result.overlays;

    // 4a. Cell Decomposition cells & vertical lines
    if (algorithmId === 'cell_decomposition') {
      if (ov.cells && ov.cells.length > 0) {
        ov.cells.forEach((cell, idx) => {
          ctx.beginPath();
          cell.polygon.forEach((v, i) => {
            if (i === 0) ctx.moveTo(v.x, v.y);
            else ctx.lineTo(v.x, v.y);
          });
          ctx.closePath();
          if (cell.traversed) {
            ctx.fillStyle = 'rgba(2, 132, 199, 0.14)';
          } else {
            ctx.fillStyle = idx % 2 === 0 ? 'rgba(241, 245, 249, 0.55)' : 'rgba(226, 232, 240, 0.3)';
          }
          ctx.fill();
        });
      }

      if (ov.verticalLines) {
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        for (const seg of ov.verticalLines) {
          ctx.beginPath();
          ctx.moveTo(seg.a.x, seg.a.y);
          ctx.lineTo(seg.b.x, seg.b.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (ov.dualEdges) {
        ctx.strokeStyle = 'rgba(14, 116, 144, 0.35)';
        ctx.lineWidth = 1.1;
        for (const e of ov.dualEdges) {
          ctx.beginPath();
          ctx.moveTo(e.a.x, e.a.y);
          ctx.lineTo(e.b.x, e.b.y);
          ctx.stroke();
        }
      }

      if (ov.portals) {
        ctx.fillStyle = '#0E7490';
        for (const p of ov.portals) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (ov.controlPolygon && ov.controlPolygon.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 118, 110, 0.45)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ov.controlPolygon.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();

        // Highlight active portal midpoints used as spline/B-spline control points
        ctx.setLineDash([]);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#0F766E';
        ctx.lineWidth = 1.5;
        for (let i = 1; i < ov.controlPolygon.length - 1; i++) {
          const pt = ov.controlPolygon[i];
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 4b. Potential Field Vector Arrows
    if (algorithmId === 'potential_field' && ov.potentialGrid && showVectors) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = 1;
      for (const vec of ov.potentialGrid.vectors) {
        const len = 12;
        const ex = vec.x + vec.dx * len;
        const ey = vec.y + vec.dy * len;
        ctx.beginPath();
        ctx.moveTo(vec.x, vec.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        const ang = Math.atan2(vec.dy, vec.dx);
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - 4 * Math.cos(ang - 0.5), ey - 4 * Math.sin(ang - 0.5));
        ctx.lineTo(ex - 4 * Math.cos(ang + 0.5), ey - 4 * Math.sin(ang + 0.5));
        ctx.closePath();
        ctx.fill();
      }
    }

    // 4c. Voronoi Diagram
    if (algorithmId === 'voronoi') {
      if (ov.voronoiEdges) {
        ctx.strokeStyle = 'rgba(79, 70, 229, 0.65)';
        ctx.lineWidth = 1.5;
        for (const seg of ov.voronoiEdges) {
          ctx.beginPath();
          ctx.moveTo(seg.a.x, seg.a.y);
          ctx.lineTo(seg.b.x, seg.b.y);
          ctx.stroke();
        }
      }
      if (ov.voronoiAttachments) {
        ctx.save();
        ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        for (const seg of ov.voronoiAttachments) {
          ctx.beginPath();
          ctx.moveTo(seg.a.x, seg.a.y);
          ctx.lineTo(seg.b.x, seg.b.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 4d. Roadmap (Visibility Graph / PRM)
    if (algorithmId === 'roadmap') {
      if (ov.roadmapEdges) {
        ctx.strokeStyle = 'rgba(14, 116, 144, 0.24)';
        ctx.lineWidth = 1;
        for (const seg of ov.roadmapEdges) {
          ctx.beginPath();
          ctx.moveTo(seg.a.x, seg.a.y);
          ctx.lineTo(seg.b.x, seg.b.y);
          ctx.stroke();
        }
      }
      if (ov.roadmapNodes) {
        ctx.fillStyle = 'rgba(14, 116, 144, 0.7)';
        for (const pt of ov.roadmapNodes) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 4e. Random Tree (RRT) edges (progressive animation when animProgress < 1)
    if (algorithmId === 'random_tree' && ov.treeEdges && ov.treeEdges.length > 0) {
      const hasPath = result.path.length >= 2;
      const treeFraction = hasPath
        ? Math.min(1, animProgress / 0.55)
        : animProgress;
      const visibleCount = Math.max(
        1,
        Math.floor(ov.treeEdges.length * treeFraction)
      );

      ctx.strokeStyle = 'rgba(2, 132, 199, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < visibleCount; i++) {
        const edge = ov.treeEdges[i];
        ctx.moveTo(edge.from.x, edge.from.y);
        ctx.lineTo(edge.to.x, edge.to.y);
      }
      ctx.stroke();

      ctx.fillStyle = 'rgba(2, 132, 199, 0.65)';
      for (let i = 0; i < visibleCount; i++) {
        const edge = ov.treeEdges[i];
        ctx.beginPath();
        ctx.arc(edge.to.x, edge.to.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4f. Bug 2 M-Line
    if (algorithmId === 'bug2' && ov.mLine) {
      ctx.save();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(ov.mLine.a.x, ov.mLine.a.y);
      ctx.lineTo(ov.mLine.b.x, ov.mLine.b.y);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Polygonal Obstacles
    for (const obs of obstacles) {
      if (obs.vertices.length < 3) continue;
      const isHoveredDel = hoverTarget === `del:${obs.id}`;
      const isHoveredDrag =
        hoverTarget === `obs:${obs.id}` ||
        (dragTarget?.type === 'obstacle' && dragTarget.id === obs.id);

      ctx.beginPath();
      obs.vertices.forEach((v, idx) => {
        if (idx === 0) ctx.moveTo(v.x, v.y);
        else ctx.lineTo(v.x, v.y);
      });
      ctx.closePath();

      if (isHoveredDel) {
        ctx.fillStyle = 'rgba(220, 38, 38, 0.18)';
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 2;
      } else if (isHoveredDrag) {
        ctx.fillStyle = '#CBD5E1';
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 2;
      } else {
        ctx.fillStyle = obs.isCustom ? '#DCE6F2' : '#E2E8F0';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.75;
      }
      ctx.fill();
      ctx.stroke();

      // Subtle vertex dots on obstacle corners
      ctx.fillStyle = isHoveredDel ? '#DC2626' : '#475569';
      for (const v of obs.vertices) {
        ctx.beginPath();
        ctx.arc(v.x, v.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Solution Path & Animated Robot
    const robotProgress =
      algorithmId === 'random_tree' && result.path.length >= 2
        ? Math.max(0, Math.min(1, (animProgress - 0.55) / 0.45))
        : animProgress;

    if (result.path.length >= 2) {
      // Full faint planned path
      ctx.save();
      ctx.strokeStyle =
        result.status === 'success'
          ? 'rgba(2, 132, 199, 0.28)'
          : 'rgba(217, 119, 6, 0.3)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      result.path.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();

      // Active traversed path up to robotProgress
      if (robotProgress > 0) {
        const sampled = samplePointAlongPath(result.path, robotProgress);
        const totalLen = result.metrics.pathLength || 1;
        const targetDist = robotProgress * totalLen;
        let acc = 0;

        ctx.save();
        ctx.strokeStyle = result.status === 'success' ? '#0284C7' : '#D97706';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(result.path[0].x, result.path[0].y);

        for (let i = 0; i < result.path.length - 1; i++) {
          const a = result.path[i];
          const b = result.path[i + 1];
          const segLen = dist(a, b);
          if (acc + segLen <= targetDist) {
            ctx.lineTo(b.x, b.y);
            acc += segLen;
          } else {
            ctx.lineTo(sampled.point.x, sampled.point.y);
            break;
          }
        }
        ctx.stroke();
        ctx.restore();

        // Robot marker (point robot with heading arrow)
        ctx.save();
        ctx.translate(sampled.point.x, sampled.point.y);
        ctx.rotate(sampled.angle);
        // Outer halo
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(2, 132, 199, 0.16)';
        ctx.fill();

        // Point robot body
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = result.status === 'success' ? '#0284C7' : '#D97706';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();

        // Heading indicator triangle
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(5, -3.5);
        ctx.lineTo(5, 3.5);
        ctx.closePath();
        ctx.fillStyle = '#0F172A';
        ctx.fill();
        ctx.restore();
      }
    }

    // 7. Bug 2 Hit & Leave markers
    if (algorithmId === 'bug2' && ov.bug2Markers) {
      for (const m of ov.bug2Markers) {
        ctx.save();
        ctx.fillStyle = m.type === 'hit' ? '#DC2626' : '#059669';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (m.type === 'hit') {
          // Diamond for Hit point
          ctx.moveTo(m.point.x, m.point.y - 5.5);
          ctx.lineTo(m.point.x + 5.5, m.point.y);
          ctx.lineTo(m.point.x, m.point.y + 5.5);
          ctx.lineTo(m.point.x - 5.5, m.point.y);
          ctx.closePath();
        } else {
          // Circle for Leave point
          ctx.arc(m.point.x, m.point.y, 4.5, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();

        ctx.font = '600 10px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#0F172A';
        ctx.fillText(m.label, m.point.x + 7, m.point.y - 5);
        ctx.restore();
      }
    }

    // 8. Custom Polygon Drawing Preview
    if (toolMode === 'draw' && drawingVerts.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#0284C7';
      ctx.fillStyle = 'rgba(2, 132, 199, 0.1)';
      ctx.lineWidth = 2;

      ctx.beginPath();
      drawingVerts.forEach((v, i) => {
        if (i === 0) ctx.moveTo(v.x, v.y);
        else ctx.lineTo(v.x, v.y);
      });
      if (cursorPos) {
        ctx.lineTo(cursorPos.x, cursorPos.y);
      }
      if (drawingVerts.length >= 3) {
        ctx.fill();
      }
      ctx.stroke();

      // Snap ring around first vertex
      const canSnap =
        drawingVerts.length >= 3 && cursorPos && dist(cursorPos, drawingVerts[0]) <= 15;

      drawingVerts.forEach((v, i) => {
        ctx.beginPath();
        ctx.arc(v.x, v.y, i === 0 && canSnap ? 8 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? '#059669' : '#0284C7';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
      ctx.restore();
    }

    // 9. Start (S) and Goal (G) Handles
    const drawHandle = (
      pt: Point,
      label: string,
      color: string,
      isHovered: boolean,
      isInvalid: boolean
    ) => {
      ctx.save();
      if (isInvalid) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 17, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
        ctx.fill();
      }
      if (isHovered) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
      ctx.fillStyle = isInvalid ? '#DC2626' : color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pt.x, pt.y + 0.5);
      ctx.restore();
    };

    const startBlocked =
      !isPointInMap(start, width, height) || isPointInObstacles(start, obstacles, false);
    const goalBlocked =
      !isPointInMap(goal, width, height) || isPointInObstacles(goal, obstacles, false);

    drawHandle(
      start,
      'S',
      '#059669',
      hoverTarget === 'start' || dragTarget?.type === 'start',
      startBlocked
    );
    drawHandle(
      goal,
      'G',
      '#DC2626',
      hoverTarget === 'goal' || dragTarget?.type === 'goal',
      goalBlocked
    );

    ctx.restore();
  }, [
    width,
    height,
    start,
    goal,
    obstacles,
    algorithmId,
    result,
    toolMode,
    animProgress,
    showHeatmap,
    showContours,
    showVectors,
    heatmapCanvas,
    hoverTarget,
    dragTarget,
    drawingVerts,
    cursorPos,
  ]);

  const cursorClass =
    toolMode === 'draw'
      ? 'cursor-crosshair'
      : toolMode === 'delete'
      ? hoverTarget
        ? 'cursor-pointer'
        : 'cursor-not-allowed'
      : dragTarget
      ? 'cursor-grabbing'
      : hoverTarget
      ? 'cursor-grab'
      : 'cursor-default';

  return (
    <div className="flex flex-col gap-3">
      {/* Canvas Stage Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Strumenti mappa"
          className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg"
        >
          <button
            type="button"
            onClick={() => onChangeToolMode('interact')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              toolMode === 'interact'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Trascina S / G / Ostacoli</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeToolMode('draw')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              toolMode === 'draw'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Disegna Ostacolo</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeToolMode('delete')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              toolMode === 'delete'
                ? 'bg-white text-red-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Elimina Ostacolo</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums font-mono">
          <span>
            S ({Math.round(start.x)}, {Math.round(start.y)})
          </span>
          <span aria-hidden="true">·</span>
          <span>
            G ({Math.round(goal.x)}, {Math.round(goal.y)})
          </span>
          <span aria-hidden="true">·</span>
          <span>{obstacles.length} ostacoli</span>
        </div>
      </div>

      {/* Interactive Canvas Frame */}
      <div className="relative bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setCursorPos(null);
            setHoverTarget(null);
          }}
          onDoubleClick={handleDoubleClick}
          onContextMenu={(e) => {
            if (toolMode === 'draw') e.preventDefault();
          }}
          className={`block w-full aspect-[800/560] touch-none select-none ${cursorClass}`}
        />

        {/* Drawing Mode Helper Bar */}
        {toolMode === 'draw' && (
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3 py-2 text-xs shadow-sm">
            <span className="text-slate-700">
              {drawingVerts.length === 0
                ? 'Clicca sulla mappa per posizionare il primo vertice del poligono.'
                : drawingVerts.length < 3
                ? `Vertici inseriti: ${drawingVerts.length}. Aggiungi almeno ${
                    3 - drawingVerts.length
                  } vertici.`
                : `Vertici inseriti: ${drawingVerts.length}. Clicca sul punto verde iniziale o premi Invio per chiudere.`}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {drawingVerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawingVerts((p) => p.slice(0, -1));
                    setDrawError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Annulla vertice</span>
                </button>
              )}
              {drawingVerts.length >= 3 && (
                <button
                  type="button"
                  onClick={() => finishDrawingPolygon(drawingVerts)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded cursor-pointer"
                >
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>Chiudi Poligono</span>
                </button>
              )}
              {drawingVerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawingVerts([]);
                    setDrawError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                  <span>Esci</span>
                </button>
              )}
            </div>
          </div>
        )}

        {drawError && (
          <div className="absolute top-3 left-3 bg-red-50 border border-red-200 text-red-800 text-xs font-medium px-3 py-2 rounded-lg shadow-xs">
            {drawError}
          </div>
        )}
      </div>

      {/* Compact Visual Legend (zero-pill unboxed typography) */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
          <span>S Partenza</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
          <span>G Obiettivo</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-sky-600 inline-block" />
          <span>Traiettoria robot</span>
        </span>
        {algorithmId === 'bug2' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t border-dashed border-slate-500 inline-block" />
            <span>M-line · H Impatti · L Uscite</span>
          </span>
        )}
        {algorithmId === 'cell_decomposition' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 bg-sky-600/20 border border-dashed border-slate-400 inline-block" />
            <span>Celle trapezoidali e portali</span>
          </span>
        )}
        {algorithmId === 'voronoi' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-indigo-600 inline-block" />
            <span>Scheletro di Voronoi (GVD)</span>
          </span>
        )}
        {algorithmId === 'potential_field' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 bg-gradient-to-r from-sky-200 via-amber-200 to-red-500 inline-block rounded-xs" />
            <span>Energia U(q), curve di livello e vettori forza</span>
          </span>
        )}
      </div>
    </div>
  );
};
