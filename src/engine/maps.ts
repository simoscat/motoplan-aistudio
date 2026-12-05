import { MapPreset } from '../types/planning';

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 560;

export const PRESET_MAPS: MapPreset[] = [
  {
    id: 'trappola_u',
    name: 'Trappola a U (Concava)',
    subtitle: 'Ostacolo concavo classico per testare minimi locali e aggiramento',
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    start: { x: 130, y: 280 },
    goal: { x: 675, y: 280 },
    obstacles: [
      {
        id: 'u_trap',
        vertices: [
          { x: 290, y: 120 },
          { x: 520, y: 120 },
          { x: 520, y: 440 },
          { x: 290, y: 440 },
          { x: 290, y: 385 },
          { x: 460, y: 385 },
          { x: 460, y: 175 },
          { x: 290, y: 175 },
        ],
      },
      {
        id: 'top_diamond',
        vertices: [
          { x: 610, y: 60 },
          { x: 685, y: 105 },
          { x: 635, y: 175 },
          { x: 565, y: 120 },
        ],
      },
      {
        id: 'bottom_tri',
        vertices: [
          { x: 585, y: 410 },
          { x: 690, y: 455 },
          { x: 605, y: 505 },
        ],
      },
    ],
  },
  {
    id: 'arcipelago',
    name: 'Arcipelago Poligonale',
    subtitle: 'Ostacoli convessi e concavi sparsi nello spazio libero',
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    start: { x: 75, y: 475 },
    goal: { x: 720, y: 85 },
    obstacles: [
      {
        id: 'poly_1',
        vertices: [
          { x: 165, y: 320 },
          { x: 270, y: 285 },
          { x: 300, y: 390 },
          { x: 215, y: 445 },
          { x: 145, y: 400 },
        ],
      },
      {
        id: 'poly_2',
        vertices: [
          { x: 185, y: 110 },
          { x: 325, y: 85 },
          { x: 360, y: 175 },
          { x: 265, y: 215 },
          { x: 195, y: 185 },
        ],
      },
      {
        id: 'poly_3',
        vertices: [
          { x: 380, y: 260 },
          { x: 465, y: 215 },
          { x: 525, y: 295 },
          { x: 470, y: 395 },
          { x: 395, y: 355 },
          { x: 425, y: 300 },
        ],
      },
      {
        id: 'poly_4',
        vertices: [
          { x: 460, y: 75 },
          { x: 575, y: 65 },
          { x: 605, y: 155 },
          { x: 495, y: 170 },
        ],
      },
      {
        id: 'poly_5',
        vertices: [
          { x: 575, y: 345 },
          { x: 705, y: 320 },
          { x: 730, y: 430 },
          { x: 625, y: 475 },
        ],
      },
    ],
  },
  {
    id: 'labirinto_serpentina',
    name: 'Corridoio a Serpentina',
    subtitle: 'Barriere sfalsate che richiedono cambi multipli di direzione',
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    start: { x: 80, y: 100 },
    goal: { x: 720, y: 460 },
    obstacles: [
      {
        id: 'wall_1',
        vertices: [
          { x: 180, y: 0 },
          { x: 235, y: 0 },
          { x: 235, y: 410 },
          { x: 180, y: 410 },
        ],
      },
      {
        id: 'wall_2',
        vertices: [
          { x: 365, y: 150 },
          { x: 425, y: 150 },
          { x: 425, y: 560 },
          { x: 365, y: 560 },
        ],
      },
      {
        id: 'wall_3',
        vertices: [
          { x: 555, y: 0 },
          { x: 615, y: 0 },
          { x: 615, y: 390 },
          { x: 555, y: 390 },
        ],
      },
      {
        id: 'island_mid',
        vertices: [
          { x: 280, y: 65 },
          { x: 335, y: 95 },
          { x: 295, y: 145 },
        ],
      },
      {
        id: 'island_low',
        vertices: [
          { x: 465, y: 415 },
          { x: 525, y: 445 },
          { x: 485, y: 495 },
        ],
      },
    ],
  },
  {
    id: 'passaggio_stretto',
    name: 'Passaggio Stretto',
    subtitle: 'Stretto varco centrale e percorso alternativo ampio',
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    start: { x: 110, y: 280 },
    goal: { x: 690, y: 280 },
    obstacles: [
      {
        id: 'upper_gate',
        vertices: [
          { x: 325, y: 75 },
          { x: 465, y: 75 },
          { x: 465, y: 256 },
          { x: 325, y: 256 },
        ],
      },
      {
        id: 'lower_gate',
        vertices: [
          { x: 325, y: 304 },
          { x: 465, y: 304 },
          { x: 465, y: 485 },
          { x: 325, y: 485 },
        ],
      },
      {
        id: 'left_guard',
        vertices: [
          { x: 205, y: 215 },
          { x: 255, y: 245 },
          { x: 255, y: 315 },
          { x: 205, y: 345 },
        ],
      },
      {
        id: 'right_guard',
        vertices: [
          { x: 545, y: 215 },
          { x: 595, y: 245 },
          { x: 595, y: 315 },
          { x: 545, y: 345 },
        ],
      },
    ],
  },
  {
    id: 'stanze_porte',
    name: 'Stanze e Corridoi',
    subtitle: 'Planimetria poligonale con varchi e ostacoli interni',
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    start: { x: 100, y: 455 },
    goal: { x: 695, y: 105 },
    obstacles: [
      {
        id: 'room_wall_left_top',
        vertices: [
          { x: 255, y: 0 },
          { x: 285, y: 0 },
          { x: 285, y: 215 },
          { x: 255, y: 215 },
        ],
      },
      {
        id: 'room_wall_left_bot',
        vertices: [
          { x: 255, y: 320 },
          { x: 285, y: 320 },
          { x: 285, y: 560 },
          { x: 255, y: 560 },
        ],
      },
      {
        id: 'room_wall_mid',
        vertices: [
          { x: 285, y: 255 },
          { x: 525, y: 255 },
          { x: 525, y: 288 },
          { x: 285, y: 288 },
        ],
      },
      {
        id: 'room_wall_right_top',
        vertices: [
          { x: 525, y: 95 },
          { x: 555, y: 95 },
          { x: 555, y: 288 },
          { x: 525, y: 288 },
        ],
      },
      {
        id: 'room_wall_right_bot',
        vertices: [
          { x: 525, y: 380 },
          { x: 555, y: 380 },
          { x: 555, y: 560 },
          { x: 525, y: 560 },
        ],
      },
      {
        id: 'desk_poly',
        vertices: [
          { x: 95, y: 120 },
          { x: 185, y: 120 },
          { x: 185, y: 195 },
          { x: 95, y: 195 },
        ],
      },
      {
        id: 'pillar_poly',
        vertices: [
          { x: 635, y: 295 },
          { x: 705, y: 325 },
          { x: 685, y: 405 },
          { x: 615, y: 370 },
        ],
      },
    ],
  },
  {
    id: 'mappa_vuota',
    name: 'Lavagna Libera',
    subtitle: 'Spazio aperto per disegnare ostacoli personalizzati da zero',
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    start: { x: 110, y: 280 },
    goal: { x: 690, y: 280 },
    obstacles: [],
  },
];
