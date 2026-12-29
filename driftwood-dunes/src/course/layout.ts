/**
 * Driftwood Dunes as it is written down: eighteen holes on a piece of coast.
 *
 * The sea lies to the west and to the south. The first nine go out along the south shore, turn north on the
 * cliffs and come home through the dunes. The second nine go along the shore to the east, climb the pine hill
 * in the north-east and come down past the lake to the clubhouse.
 *
 * Change something here, then run `node tools/make-course.mjs`: it makes the height map
 * and the pictures of the course again, and `--preview` draws a map to check the result.
 */
import { G, T, type HoleSpec, type LandFrame } from './types';

/** The land that the height map covers. The sizes divide by 32 so that the ground can be drawn in square patches. */
export const LAND: LandFrame = { x0: -128, z0: -72, width: 1472, depth: 1104 };

/** Beyond these lines the ball is out of bounds: the fence in the north and the one in the east. */
export const FENCE = { north: -46, east: 1322 };

/** The shore, from the far north-west down the west coast and along the south coast to the far east. The land is on the left of it. */
export const COAST: ReadonlyArray<readonly [number, number]> = [
  [-14, -300],
  [2, -80],
  [-4, 40],
  [20, 140],
  [14, 240],
  [36, 330],
  [44, 420],
  [26, 520],
  [18, 610],
  [8, 676],
  [58, 704],
  [122, 716],
  [142, 754],
  [112, 790],
  [46, 796],
  [14, 818],
  [20, 876],
  [58, 908],
  [200, 900],
  [330, 916],
  [450, 926],
  [560, 936],
  [650, 928],
  [730, 938],
  [800, 926],
  [852, 930],
  [884, 890],
  [914, 868],
  [946, 886],
  [972, 926],
  [1050, 936],
  [1130, 924],
  [1206, 894],
  [1270, 862],
  [1350, 848],
  [1600, 850],
];

/** The lake beside the sixteenth green. Its water is this high above the sea. */
export const LAKE = {
  level: 10.4,
  outline: [
    [1040, 426],
    [1088, 414],
    [1126, 438],
    [1137, 484],
    [1114, 530],
    [1070, 550],
    [1040, 536],
    [1046, 502],
    [1022, 482],
    [1018, 448],
  ] as ReadonlyArray<readonly [number, number]>,
};

/** Hills and hollows of the whole land: x, z, how wide, how high. */
export const HILLS: ReadonlyArray<readonly [number, number, number, number]> = [
  // The pine hill in the north-east.
  [1280, 30, 430, 30],
  [1060, 170, 200, 6],
  // A ridge of high dunes behind the cliffs.
  [170, 330, 150, 6],
  [210, 560, 130, 5],
  [360, 760, 140, 4],
  // The clubhouse sits on a low rise.
  [735, 425, 120, 3],
  [520, 200, 170, 4],
  [900, 660, 150, 3],
];

/** Woods that belong to no hole: x, z, how wide, how many trees. */
export const WOODS: ReadonlyArray<readonly [number, number, number, number]> = [
  [1110, 200, 120, 170],
  [1160, 340, 60, 50],
  [950, 520, 90, 90],
  [1010, 640, 60, 45],
  [1230, 640, 34, 16],
  [700, 250, 80, 40],
  [690, 60, 70, 40],
  [760, 170, 50, 22],
  [330, 420, 26, 6],
  [200, 700, 22, 5],
  [480, 480, 30, 8],
];

export const CLUBHOUSE = { x: 728, z: 418, turn: 20 };

export const HOLES: ReadonlyArray<HoleSpec> = [
  {
    name: 'Outward',
    par: 4,
    tee: [658, 486],
    via: [[632, 690]],
    green: [640, 855],
    fairway: [
      [95, 13],
      [200, 17],
      [265, 15],
      [-30, 10],
    ],
    shape: {
      size: [14, 12],
      tilt: [1.6, 0.4],
      humps: [[3, -4, 6, 0.07]],
      pins: [
        [-6, 3],
        [4, -5],
        [8, 4],
      ],
    },
    sand: [
      { at: T(252, 22), size: [7, 5.5] },
      { at: T(226, -23), size: [5.5, 5.5] },
      { at: G(-7, -18), size: [8, 5.5], depth: 1.1 },
      { at: G(-3, 17), size: [7, 4.5], depth: 1.1 },
    ],
    trees: [{ from: 120, to: 300, near: 34, far: 52, count: 16 }],
    tip: 'A gentle start. Keep it left of the bunker on the right and the green is open.',
  },
  {
    name: 'Long Strand',
    par: 5,
    tee: [600, 882],
    via: [[360, 868]],
    green: [118, 842],
    fairway: [
      [100, 13],
      [250, 16],
      [305, 12],
      [400, 15],
      [-36, 11],
    ],
    shape: {
      size: [13, 14],
      tilt: [1.2, -0.8],
      humps: [
        [-2, 5, 6, 0.08],
        [5, -5, 5, -0.06],
      ],
      pins: [
        [-5, -4],
        [5, 5],
        [2, -8],
      ],
    },
    sand: [
      { at: T(262, 21), size: [7, 5.5] },
      { at: T(402, 19), size: [5.5, 5.5] },
      { at: T(420, -18), size: [5.5, 4.5] },
      { at: G(-19, -11), size: [7, 5.5], depth: 1.2 },
      { at: G(0, 18), size: [8, 5.5], depth: 1.1 },
      { at: G(14, -7), size: [5.5, 5.5], depth: 1.2 },
    ],
    bumps: [
      { at: T(330, 26), radius: 16, height: 2.2 },
      { at: T(180, 30), radius: 18, height: 2.4 },
    ],
    tip: 'The beach runs all the way down the left. Three good shots, or two brave ones.',
  },
  {
    name: 'The Cove',
    par: 3,
    tee: [76, 816],
    green: [62, 668],
    fairway: [
      [-32, 8],
      [-18, 10],
    ],
    shape: {
      size: [12, 14],
      tilt: [2, 0.5],
      humps: [[2, 5, 6, 0.08]],
      pins: [
        [-5, -5],
        [3, 6],
        [6, -3],
      ],
    },
    sand: [
      { at: G(-18, 7), size: [5.5, 5.5], depth: 1.4 },
      { at: G(3, -20), size: [7, 4.5], depth: 1.1 },
      { at: G(16, 4), size: [5.5, 4.5], depth: 1 },
    ],
    tip: 'All carry over the cove. Take enough club: short is wet, long is only sand.',
  },
  {
    name: 'Cliff Walk',
    par: 4,
    tee: [74, 628],
    via: [[98, 410]],
    green: [72, 236],
    fairway: [
      [110, 13],
      [240, 16],
      [290, 14],
      [-32, 10],
    ],
    shape: {
      size: [15, 11],
      tilt: [1.5, -0.6],
      humps: [[-4, 3, 6, 0.07]],
      pins: [
        [-7, 2],
        [2, -4],
        [9, 3],
      ],
    },
    sand: [
      { at: T(250, 21), size: [7, 5.5] },
      { at: T(276, 20), size: [5.5, 5.5] },
      { at: G(-15, 15), size: [7, 5.5], depth: 1.2 },
      { at: G(6, 17), size: [7, 4.5], depth: 1.1 },
    ],
    bumps: [{ at: T(190, 34), radius: 20, height: 3 }],
    tip: 'The cliff is on your left the whole way. The right side is safe, but full of sand.',
  },
  {
    name: 'Marram',
    par: 4,
    tee: [84, 196],
    green: [330, 8],
    fairway: [
      [90, 14],
      [200, 15],
      [240, 9],
      [-26, 8],
    ],
    shape: {
      size: [11, 10],
      tilt: [1, 1.2],
      raise: 1.1,
      pins: [
        [-4, -3],
        [3, 4],
        [5, -3],
      ],
    },
    sand: [
      { at: T(226, -16), size: [4.5, 4.5], depth: 1.3 },
      { at: T(246, 15), size: [4.5, 4.5], depth: 1.3 },
      { at: T(264, -13), size: [4.5, 4], depth: 1.3 },
      { at: G(-15, -13), size: [5.5, 4.5], depth: 1.4 },
      { at: G(-11, 15), size: [5.5, 4.5], depth: 1.4 },
      { at: G(14, 1), size: [5.5, 4], depth: 1.1 },
    ],
    tip: 'Short, but the green is a small table. Lay up short of the pot bunkers, or thread them.',
  },
  {
    name: 'Saltbox',
    par: 3,
    tee: [362, 16],
    green: [540, 44],
    fairway: [
      [-36, 8],
      [-20, 11],
    ],
    shape: {
      size: [16, 13],
      tilt: [1.4, 1],
      humps: [
        [-5, -4, 6, 0.09],
        [6, 4, 7, -0.07],
      ],
      pins: [
        [-8, 3],
        [0, -6],
        [9, 4],
      ],
    },
    sand: [
      { at: G(-21, -10), size: [7, 5.5], depth: 1.2 },
      { at: G(-8, 19), size: [9.5, 5.5], depth: 1.1 },
      { at: G(9, -18), size: [7, 4.5], depth: 1.1 },
    ],
    tip: 'A long iron to a big green. The fence is close on the left.',
  },
  {
    name: 'Dune Sea',
    par: 5,
    tee: [575, 86],
    via: [[402, 290]],
    green: [262, 486],
    fairway: [
      [100, 14],
      [255, 17],
      [305, 12],
      [400, 16],
      [-44, 11],
    ],
    shape: {
      size: [14, 13],
      tilt: [1.8, 0],
      humps: [
        [4, -5, 6, 0.09],
        [-3, 6, 5, 0.06],
      ],
      pins: [
        [-6, 0],
        [4, 6],
        [7, -5],
      ],
    },
    sand: [
      { at: T(264, -21), size: [7, 5.5] },
      { at: T(284, 20), size: [5.5, 5.5] },
      { at: T(412, -18), size: [5.5, 5.5] },
      { at: T(446, 17), size: [5.5, 4.5] },
      { at: G(-28, -3), size: [4.5, 4.5], depth: 1.5 },
      { at: G(2, -18), size: [7, 4.5], depth: 1.1 },
      { at: G(5, 18), size: [7, 4.5], depth: 1.1 },
    ],
    bumps: [
      { at: T(340, -30), radius: 20, height: 3.2 },
      { at: T(200, 32), radius: 18, height: 2.6 },
      { at: T(470, -28), radius: 16, height: 2.4 },
    ],
    trees: [{ from: 250, to: 330, near: 30, far: 46, count: 7 }],
    tip: 'Through the big dunes. A pot bunker sits right in front of the green: go over it or stay short of it.',
  },
  {
    name: 'Sandpiper',
    par: 4,
    tee: [286, 522],
    via: [[440, 650]],
    green: [552, 758],
    fairway: [
      [95, 13],
      [220, 16],
      [270, 12],
      [-30, 9],
    ],
    shape: {
      size: [13, 12],
      tilt: [1.3, -1],
      humps: [[3, 4, 5, 0.07]],
      pins: [
        [-5, 4],
        [4, -4],
        [7, 3],
      ],
    },
    sand: [
      { at: T(236, -20), size: [5.5, 5.5] },
      { at: T(262, 18), size: [5.5, 5.5] },
      { at: G(-16, -14), size: [7, 4.5], depth: 1.2 },
      { at: G(-13, 14), size: [5.5, 4.5], depth: 1.2 },
      { at: G(14, 9), size: [5.5, 4.5], depth: 1 },
    ],
    trees: [{ from: 130, to: 250, near: 32, far: 48, count: 9 }],
    tip: 'The green tilts to the left. Come in from the right half of the fairway.',
  },
  {
    name: 'Lantern',
    par: 4,
    tee: [602, 772],
    via: [[556, 600]],
    green: [612, 386],
    fairway: [
      [105, 13],
      [235, 15],
      [282, 13],
      [-32, 10],
    ],
    shape: {
      size: [15, 13],
      tilt: [2, 0.6],
      humps: [
        [5, 0, 8, 0.12],
        [-6, -4, 5, -0.04],
      ],
      pins: [
        [-7, 3],
        [1, -6],
        [9, 2],
      ],
    },
    sand: [
      { at: T(248, -19), size: [5.5, 5.5] },
      { at: T(270, 19), size: [7, 5.5] },
      { at: G(-17, 12), size: [7, 5.5], depth: 1.2 },
      { at: G(0, -19), size: [8, 4.5], depth: 1.2 },
      { at: G(15, 8), size: [5.5, 4.5], depth: 1 },
    ],
    trees: [{ from: 140, to: 330, near: -32, far: -50, count: 14 }],
    tip: 'A strong hole to end the first nine. The green has an upper level at the back.',
  },
  {
    name: 'Tideline',
    par: 4,
    tee: [758, 492],
    via: [[772, 690]],
    green: [800, 852],
    fairway: [
      [100, 14],
      [240, 16],
      [280, 13],
      [-30, 10],
    ],
    shape: {
      size: [13, 13],
      tilt: [-0.9, 0.5],
      humps: [[-4, -4, 6, 0.08]],
      pins: [
        [-5, 3],
        [3, -5],
        [7, 4],
      ],
    },
    sand: [
      { at: T(246, 20), size: [7, 5.5] },
      { at: T(264, -19), size: [5.5, 5.5] },
      { at: G(-16, -13), size: [7, 4.5], depth: 1.1 },
      { at: G(2, 18), size: [7, 4.5], depth: 1.1 },
    ],
    trees: [{ from: 120, to: 300, near: -34, far: -54, count: 15 }],
    tip: 'The green runs away from you, toward the sea. Land it short and let it roll on.',
  },
  {
    name: 'Kelp',
    par: 3,
    tee: [840, 880],
    green: [990, 874],
    fairway: [
      [-30, 8],
      [-18, 10],
    ],
    shape: {
      size: [12, 15],
      tilt: [1.5, 1],
      humps: [[0, -6, 6, 0.08]],
      pins: [
        [-4, 6],
        [2, -7],
        [6, 2],
      ],
    },
    sand: [
      { at: G(-17, -8), size: [5.5, 5.5], depth: 1.3 },
      { at: G(2, 21), size: [7, 4.5], depth: 1.1 },
      { at: G(14, -6), size: [5.5, 4.5], depth: 1 },
    ],
    tip: 'The inlet cuts in on the right. The wind off the sea decides the club.',
  },
  {
    name: 'Temptation',
    par: 4,
    tee: [1024, 890],
    green: [1270, 802],
    fairway: [
      [80, 14],
      [180, 16],
      [214, 9],
      [-24, 8],
    ],
    shape: {
      size: [10, 11],
      tilt: [1.2, 0.6],
      raise: 0.9,
      pins: [
        [-3, -4],
        [3, 4],
        [5, -2],
      ],
    },
    sand: [
      { at: G(-24, -9), size: [5.5, 5.5], depth: 1.4 },
      { at: G(-17, 12), size: [5.5, 4.5], depth: 1.4 },
      { at: G(0, -16), size: [7, 4], depth: 1.2 },
      { at: G(4, 16), size: [7, 4], depth: 1.2 },
      { at: G(15, 0), size: [5.5, 4], depth: 1.1 },
    ],
    tip: 'You can reach this green from the tee. Five bunkers hope you try.',
  },
  {
    name: 'Longshore',
    par: 5,
    tee: [1285, 756],
    via: [[1262, 500]],
    green: [1268, 258],
    fairway: [
      [105, 13],
      [250, 15],
      [302, 12],
      [400, 14],
      [-40, 10],
    ],
    shape: {
      size: [14, 12],
      tilt: [1.9, 0.3],
      humps: [[4, 4, 6, 0.05]],
      pins: [
        [-6, -3],
        [2, 5],
        [8, -2],
      ],
    },
    sand: [
      { at: T(258, -20), size: [7, 5.5] },
      { at: T(276, 18), size: [5.5, 5.5] },
      { at: T(420, -17), size: [5.5, 5.5] },
      { at: G(-24, 10), size: [5.5, 5.5], depth: 1.3 },
      { at: G(-4, -18), size: [7, 4.5], depth: 1.2 },
      { at: G(9, 16), size: [7, 4.5], depth: 1.1 },
    ],
    trees: [
      { from: 120, to: 470, near: -30, far: -52, count: 30 },
      { from: 60, to: 500, near: 28, far: 36, count: 22 },
    ],
    tip: 'Uphill all the way, with the fence on the right. It plays longer than the card says.',
  },
  {
    name: "Crow's Nest",
    par: 3,
    tee: [1262, 216],
    green: [1250, 52],
    fairway: [
      [-32, 8],
      [-18, 10],
    ],
    shape: {
      size: [13, 13],
      tilt: [1.8, -0.7],
      humps: [[3, 5, 6, 0.08]],
      pins: [
        [-6, 2],
        [2, -6],
        [7, 4],
      ],
    },
    sand: [
      { at: G(-19, -9), size: [5.5, 5.5], depth: 1.5 },
      { at: G(-15, 12), size: [5.5, 4.5], depth: 1.4 },
      { at: G(6, -19), size: [7, 4.5], depth: 1.1 },
    ],
    trees: [
      { from: 20, to: 150, near: -24, far: -44, count: 14 },
      { from: 20, to: 170, near: 24, far: 44, count: 14 },
    ],
    tip: 'Up to the highest point of the course. Take one club more, two into the wind.',
  },
  {
    name: 'Tumble',
    par: 4,
    tee: [1200, 30],
    via: [[1040, 22]],
    green: [870, 48],
    fairway: [
      [100, 14],
      [230, 17],
      [276, 12],
      [-30, 9],
    ],
    shape: {
      size: [14, 12],
      tilt: [1, -1.3],
      humps: [[-3, 4, 6, 0.07]],
      pins: [
        [-6, -3],
        [3, 5],
        [8, -3],
      ],
    },
    sand: [
      { at: T(240, -19), size: [5.5, 5.5] },
      { at: T(268, 17), size: [5.5, 5.5] },
      { at: G(-16, 13), size: [7, 4.5], depth: 1.2 },
      { at: G(-2, -18), size: [7, 4.5], depth: 1.2 },
      { at: G(14, -4), size: [5.5, 4.5], depth: 1 },
    ],
    trees: [
      { from: 60, to: 250, near: -30, far: -52, count: 20 },
      { from: 60, to: 200, near: 30, far: 48, count: 12 },
    ],
    tip: 'Downhill with the whole course below you. The ball flies far and runs farther.',
  },
  {
    name: 'Mirror',
    par: 5,
    tee: [840, 84],
    via: [[1000, 268]],
    green: [1150, 446],
    fairway: [
      [105, 14],
      [250, 17],
      [300, 13],
      [380, 15],
      [-40, 10],
    ],
    shape: {
      size: [13, 14],
      tilt: [1.5, 1.2],
      humps: [[-3, -5, 6, 0.08]],
      pins: [
        [-5, 5],
        [3, -6],
        [6, 3],
      ],
    },
    sand: [
      { at: T(262, -20), size: [7, 5.5] },
      { at: T(282, 19), size: [5.5, 5.5] },
      { at: G(-19, -14), size: [7, 5.5], depth: 1.2 },
      { at: G(3, -19), size: [8, 4.5], depth: 1.2 },
    ],
    trees: [
      { from: 130, to: 420, near: -30, far: -50, count: 24 },
      { from: 110, to: 250, near: 32, far: 50, count: 10 },
    ],
    tip: 'The lake waits on the right of the green. Go for it in two only from the left half.',
  },
  {
    name: 'Narrows',
    par: 4,
    tee: [1186, 526],
    via: [[1128, 702]],
    green: [935, 790],
    fairway: [
      [110, 12],
      [235, 14],
      [282, 11],
      [-32, 9],
    ],
    shape: {
      size: [14, 12],
      tilt: [1.4, -0.8],
      humps: [[5, -3, 6, 0.08]],
      pins: [
        [-6, -3],
        [1, 5],
        [8, -2],
      ],
    },
    sand: [
      { at: T(244, 18), size: [7, 5.5] },
      { at: G(-16, -14), size: [7, 4.5], depth: 1.2 },
      { at: G(-11, 14), size: [5.5, 4.5], depth: 1.2 },
      { at: G(14, 3), size: [5.5, 4.5], depth: 1 },
    ],
    trees: [
      { from: 60, to: 330, near: -26, far: -46, count: 22 },
      { from: 60, to: 300, near: 28, far: 48, count: 20 },
    ],
    tip: 'Pines on both sides and a turn to the right. Position first, then a long second.',
  },
  {
    name: 'Homeward',
    par: 4,
    tee: [890, 836],
    via: [[872, 640]],
    green: [800, 466],
    fairway: [
      [105, 13],
      [240, 16],
      [286, 13],
      [-32, 10],
    ],
    shape: {
      size: [16, 14],
      tilt: [1.8, 0.5],
      humps: [
        [6, 2, 8, 0.13],
        [-6, -5, 6, -0.06],
      ],
      pins: [
        [-8, 4],
        [0, -6],
        [10, 1],
      ],
    },
    sand: [
      { at: T(250, -19), size: [5.5, 5.5] },
      { at: T(272, 19), size: [7, 5.5] },
      { at: G(-18, 13), size: [7, 5.5], depth: 1.2 },
      { at: G(-6, -19), size: [8, 4.5], depth: 1.2 },
      { at: G(12, 13), size: [5.5, 4.5], depth: 1 },
    ],
    trees: [
      { from: 120, to: 320, near: 30, far: 50, count: 16 },
      { from: 150, to: 300, near: -34, far: -50, count: 8 },
    ],
    tip: 'Home. The clubhouse is behind the green, and the green has two levels.',
  },
];
