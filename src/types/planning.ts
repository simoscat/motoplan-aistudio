export interface Point {
  x: number;
  y: number;
}

export interface Obstacle {
  id: string;
  vertices: Point[];
  isCustom?: boolean;
}

export interface MapPreset {
  id: string;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  start: Point;
  goal: Point;
  obstacles: Obstacle[];
}

export type AlgorithmId =
  | 'bug2'
  | 'cell_decomposition'
  | 'random_tree'
  | 'potential_field'
  | 'voronoi'
  | 'roadmap';

export type ToolMode = 'interact' | 'draw' | 'delete';

export interface Bug2Params {
  direction: 'ccw' | 'cw';
  stepSize: number; // px
  mLineTolerance: number; // px
  maxSteps: number;
}

export type CellPathStyle =
  | 'centroids'
  | 'portals_linear'
  | 'portals_spline'
  | 'portals_bspline'
  | 'optimized';

export interface CellDecompositionParams {
  pathStyle: CellPathStyle;
  showCells: boolean;
  showDualGraph: boolean;
}

export interface RandomTreeParams {
  stepSize: number; // px
  goalBias: number; // 0..0.5
  maxIterations: number;
  goalRadius: number; // px
  seed: number;
}

export interface PotentialFieldParams {
  kAtt: number;
  kRep: number;
  d0: number; // influence radius px
  stepSize: number; // px
  maxSteps: number;
  showHeatmap: boolean;
  showContours: boolean;
  showVectors: boolean;
}

export interface VoronoiParams {
  sampleSpacing: number; // px along obstacle edges
  minClearance: number; // px
  pruneSpurs: boolean;
}

export interface RoadmapParams {
  mode: 'visibility' | 'prm';
  clearanceMargin: number; // px for visibility graph or prm clearance
  prmSamples: number;
  prmNeighbors: number;
  showAllEdges: boolean;
  seed: number;
}

export interface AllAlgorithmParams {
  bug2: Bug2Params;
  cell_decomposition: CellDecompositionParams;
  random_tree: RandomTreeParams;
  potential_field: PotentialFieldParams;
  voronoi: VoronoiParams;
  roadmap: RoadmapParams;
}

export type PlanningStatus =
  | 'success'
  | 'unreachable'
  | 'local_minimum'
  | 'max_iterations'
  | 'invalid_start_goal';

export interface Segment {
  a: Point;
  b: Point;
}

export interface Bug2Marker {
  point: Point;
  type: 'hit' | 'leave';
  label: string;
}

export interface DecomposedCell {
  id: number;
  polygon: Point[];
  centroid: Point;
  traversed?: boolean;
}

export interface TreeEdge {
  from: Point;
  to: Point;
  stepIndex: number;
}

export interface ContourSegment {
  a: Point;
  b: Point;
  isMajor: boolean;
}

export interface PotentialGridData {
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  values: Float32Array; // normalized 0..1
  vectors: { x: number; y: number; dx: number; dy: number }[];
  contours: ContourSegment[];
}

export interface GraphEdge {
  a: Point;
  b: Point;
  isPath?: boolean;
}

export interface PlanningOverlays {
  // Bug 2
  mLine?: Segment;
  bug2Markers?: Bug2Marker[];

  // Cell Decomposition
  verticalLines?: Segment[];
  cells?: DecomposedCell[];
  dualEdges?: GraphEdge[];
  portals?: Point[];
  controlPolygon?: Point[];

  // Random Tree (RRT)
  treeNodes?: Point[];
  treeEdges?: TreeEdge[];

  // Potential Field
  potentialGrid?: PotentialGridData;

  // Voronoi
  voronoiEdges?: Segment[];
  voronoiVertices?: Point[];
  voronoiAttachments?: Segment[];

  // Roadmap (Visibility / PRM)
  roadmapNodes?: Point[];
  roadmapEdges?: Segment[];
}

export interface PlanningMetrics {
  pathLength: number;
  computationTimeMs: number;
  exploredCount: number;
  exploredLabel: string;
  minClearance: number;
}

export interface PlanningResult {
  algorithmId: AlgorithmId;
  status: PlanningStatus;
  statusMessage: string;
  path: Point[];
  overlays: PlanningOverlays;
  metrics: PlanningMetrics;
}
