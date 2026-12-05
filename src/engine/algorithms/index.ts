import {
  AlgorithmId,
  AllAlgorithmParams,
  Obstacle,
  PlanningResult,
  Point,
} from '../../types/planning';
import { runBug2 } from './bug2';
import { runCellDecomposition } from './cellDecomposition';
import { runPotentialField } from './potentialField';
import { runRandomTree } from './randomTree';
import { runRoadmap } from './roadmap';
import { runVoronoi } from './voronoi';

export interface AlgorithmMeta {
  id: AlgorithmId;
  name: string;
  shortName: string;
  category: string;
  completeness: string;
  description: string;
}

export const ALGORITHMS_META: AlgorithmMeta[] = [
  {
    id: 'bug2',
    name: 'Bug 2',
    shortName: 'Bug 2',
    category: 'Reattivo locale',
    completeness: 'Completo (2D)',
    description:
      'Segue la linea retta tra partenza e obiettivo (M-line). Quando incontra un ostacolo ne segue il contorno finché non incrocia di nuovo la M-line in un punto più vicino all’obiettivo.',
  },
  {
    id: 'cell_decomposition',
    name: 'Decomposizione in Celle',
    shortName: 'Celle',
    category: 'Esatto geometrico',
    completeness: 'Completo',
    description:
      'Partiziona lo spazio libero in trapezi verticali tramite sweep-line sui vertici degli ostacoli, costruisce il grafo di adiacenza tra celle e trova il corridoio ottimo con A*.',
  },
  {
    id: 'random_tree',
    name: 'Random Tree (RRT)',
    shortName: 'Random Tree',
    category: 'Campionamento casuale',
    completeness: 'Probabilisticamente completo',
    description:
      'Espande iterativamente un albero casuale dalla partenza verso campioni estratti nello spazio libero (con goal bias), collegandosi rapidamente a regioni inesplorate.',
  },
  {
    id: 'potential_field',
    name: 'Campo di Potenziale',
    shortName: 'Potenziale',
    category: 'Gradiente locale',
    completeness: 'Incompleto (minimi locali)',
    description:
      'Modella l’obiettivo come polo attrattivo e gli ostacoli poligonali come barriere repulsive. Il robot scende lungo l’antigradiente, ma può restare intrappolato in minimi locali concavi.',
  },
  {
    id: 'voronoi',
    name: 'Diagramma di Voronoi',
    shortName: 'Voronoi',
    category: 'Roadmap topologica',
    completeness: 'Completo (massima distanza)',
    description:
      'Estrae lo scheletro di punti equidistanti dagli ostacoli (Generalized Voronoi Diagram), massimizzando il margine di sicurezza lungo tutta la traiettoria.',
  },
  {
    id: 'roadmap',
    name: 'Roadmap',
    shortName: 'Roadmap',
    category: 'Grafo di Visibilità / PRM',
    completeness: 'Completo / Ottimo (Visibilità)',
    description:
      'Costruisce una rete di visibilità diretta tra partenza, obiettivo e vertici degli ostacoli (o nodi campionati in modalità PRM) per calcolare il percorso più breve con A*.',
  },
];

export const DEFAULT_PARAMS: AllAlgorithmParams = {
  bug2: {
    direction: 'ccw',
    stepSize: 4,
    mLineTolerance: 4,
    maxSteps: 3500,
  },
  cell_decomposition: {
    pathStyle: 'centroids',
    showCells: true,
    showDualGraph: true,
  },
  random_tree: {
    stepSize: 28,
    goalBias: 0.15,
    maxIterations: 1200,
    goalRadius: 34,
    seed: 42,
  },
  potential_field: {
    kAtt: 1.0,
    kRep: 1.2,
    d0: 75,
    stepSize: 4,
    maxSteps: 1200,
    showHeatmap: true,
    showContours: true,
    showVectors: true,
  },
  voronoi: {
    sampleSpacing: 18,
    minClearance: 4,
    pruneSpurs: true,
  },
  roadmap: {
    mode: 'visibility',
    clearanceMargin: 0,
    prmSamples: 90,
    prmNeighbors: 8,
    showAllEdges: true,
    seed: 17,
  },
};

export function runPlanningAlgorithm(
  algorithmId: AlgorithmId,
  start: Point,
  goal: Point,
  obstacles: Obstacle[],
  width: number,
  height: number,
  params: AllAlgorithmParams
): PlanningResult {
  switch (algorithmId) {
    case 'bug2':
      return runBug2(start, goal, obstacles, width, height, params.bug2);
    case 'cell_decomposition':
      return runCellDecomposition(
        start,
        goal,
        obstacles,
        width,
        height,
        params.cell_decomposition
      );
    case 'random_tree':
      return runRandomTree(start, goal, obstacles, width, height, params.random_tree);
    case 'potential_field':
      return runPotentialField(start, goal, obstacles, width, height, params.potential_field);
    case 'voronoi':
      return runVoronoi(start, goal, obstacles, width, height, params.voronoi);
    case 'roadmap':
      return runRoadmap(start, goal, obstacles, width, height, params.roadmap);
  }
}
