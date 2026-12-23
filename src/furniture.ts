// 家具の形。簡単な箱の組み合わせで作る。
// ローカル座標: 中心が原点、x = 幅、z = 奥行き（+z が正面）、y = 高さ（床が 0）。単位は mm。
// 照明器具は光源も持つ。光源には userData.fixture、光る部分の材質には userData.glow を付ける。

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

// 線の光（テープライト・間接照明）に使う面光源の準備
RectAreaLightUniformsLib.init();
import { getMaterial, getMaterialDef } from './materials';
import type { Furniture } from './types';
import { WEB } from './env';

/**
 * 施主支給の物（買って置く・持ち込む物）の種類。「家具を表示」のチェックを外すと、これだけ消える
 * （ワンダーハウスが作る造作の棚・カウンター・キッチン・建具・照明・スイッチ・コンセント・設備は消さない）。box などは家具の loose: true で施主支給にできる
 */
export const LOOSE_FURNITURE_TYPES = new Set([
  'sofa', 'sofa-l', 'dining-table', 'dining-table-frame', 'ceramic-ext-table', 'low-table', 'chair', 'dining-chair', 'curve-back-chair', 'stool',
  'bed', 'bed-wood', 'tv-board', 'desk', 'gaming-desk', 'extension-desk', 'gaming-chair', 'office-chair-mesh', 'pc-desk-lexia', 'side-rack', 'iron-fence-rods', 'cpu-stand-l',
  'rug', 'clear-mat', 'rail-fan', 'plant', 'silk-jasmine', 'umbellata', 'digital-piano', 'piano-bench', 'pet-cage', 'chinchilla', 'wall-bass', 'wall-guitar',
  'monitor-arm', 'mic-arm', 'robot-vacuum-base', 'fridge', 'washer', 'caster-base', 'car', 'window-mirror', 'storage',
  'hanging-clothes', 'shoe-row', 'hat', 'bag', 'perfume-tray', 'golf-bag', 'wifi-router', 'wifi-ap', 'network-hub', 'smart-speaker', 'indoor-camera', 'desk-monitor', 'xmas-tree', 'exercise-bike',
  'toothbrush-sterilizer', 'microwave', 'rice-cooker', 'electric-kettle',
  'hat-box', 'cap-case', 'magnet-dispenser', 'racket-bag', 'baseball-glove', 'suitcase',
  'mop', 'hand-ironing-board', 'towel-hook', 'wire-basket', 'towel-stack', 'cosmetic-tub', 'pump-bottle', 'trash-bin', 'solar-ground-light', 'exhaust-cover',
  'camera', 'e-bike', 'umbrella', 'cardboard-bundle', 'drawstring-bag', 'holdin-paper-holder', 'star-pendant', 'roll-screen', 'vertical-blind',
  'washer-hose', 'step-stool', 'color-box', 'outdoor-unit-shade', 'pet-fence', 'cable', 'onu',
]);

/**
 * 小さい物（家電以外の小物・服・靴など）。軽さを優先して、形を簡単にし（角の丸み・曲面の細かさを減らす）、影を落とさない
 */
export const SMALL_ITEM_TYPES = new Set([
  'hanging-clothes', 'shoe-row', 'hat', 'bag', 'perfume-tray', 'golf-bag', 'hat-box', 'cap-case', 'racket-bag', 'baseball-glove', 'suitcase',
  'magnet-dispenser', 'towel-stack', 'cosmetic-tub', 'pump-bottle', 'wire-basket', 'towel-hook', 'mop', 'hand-ironing-board', 'trash-bin',
  'exhaust-cover', 'solar-ground-light', 'xmas-tree', 'shower-hook', 'cardboard-bundle', 'drawstring-bag', 'umbrella', 'under-shelf-pipe', 'toilet-remote',
  'washer-hose', 'cable', 'step-stool', 'washer-faucet', 'floor-drain', 'pet-fence', 'wifi-ap', 'network-hub', 'smart-speaker', 'indoor-camera',
]);

/** クリックで自分の照明をつけ消しする家具（時間帯や回路に関係なく、クリックしたときだけつく） */
export const CLICK_LIGHT_TYPES = new Set(['range-hood']);

/**
 * 鏡の面。PC 版は映り込みを描く Reflector（家全体をもう 1 回描くので重い）。
 * Web 版（スマホ・iPad）は、映り込みのない、つやのある銀色の板にする
 */
function mirrorSurface(geo: THREE.BufferGeometry, opts: ConstructorParameters<typeof Reflector>[1]): THREE.Mesh {
  if (!WEB) return new Reflector(geo, opts);
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#c9ced3', metalness: 1, roughness: 0.08 }));
}

const WARM = '#ffcf94';

/** 色温度（K）から光の色。電球色 2700K・温白色 3500K・昼白色 5000K などの間を補う */
function kelvinColor(k?: number): string {
  if (!k) return WARM;
  const table: [number, string][] = [[2700, '#ffc489'], [3000, '#ffcd9c'], [3500, '#ffd9b4'], [4000, '#ffe3c8'], [5000, '#fff0e2'], [6500, '#f6f4ff']];
  for (const [t, c] of table) if (k <= t) return c;
  return table[table.length - 1][1];
}

/**
 * 全光束（lm）と光の広がり（度）から、真下の光度（cd）を出す。広がりの中に光が均一に出るとみなす。
 * 画面の明るさは実物の明るさを測ったものではないので、CAL で全体を合わせる（60W 相当のダウンライトが自然に見える値）
 */
const CAL = 0.75;
function candela(lm: number, beam: number): number {
  const sr = 2 * Math.PI * (1 - Math.cos(THREE.MathUtils.degToRad(Math.min(beam, 179) / 2)));
  return (lm / sr) * CAL;
}
/** 面光源の幅・高さは m で指定する */
const MM_LIGHT = 0.001;

export interface FurnitureType {
  type: string;
  label: string;
  /** 新しく追加するときの初期値 */
  defaults: { w: number; d: number; h: number; color: string };
  build: (f: Furniture, mat: THREE.MeshStandardMaterial, sub: THREE.MeshStandardMaterial) => THREE.Object3D[];
  /** 照明器具の光源（ローカル座標、mm） */
  lights?: (f: Furniture) => THREE.Object3D[];
  /** 正面の向きを気にしなくてよい物、壁に付ける物などの説明（パネルに出す） */
  hint?: string;
}

/** 光る部分の材質。照明を消すと光らなくなる */
function glow(color = WARM, intensity = 2): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#fff8ee', emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
  m.userData.glow = intensity;
  return m;
}

const black = new THREE.MeshStandardMaterial({ color: '#1c1c1d', roughness: 0.45, metalness: 0.6 });
/** LIXIL ラフィスのドアストッパーの色（商品コードの頭 2 文字 → 名前・3D の色）。カタログ p.192 の写真から */
export const STOPPER_COLORS: Record<string, [string, string]> = {
  YY: ['プレシャスホワイト／クリエアイボリー', '#e6e3dc'],
  AC: ['クリエオーク', '#c49c6e'],
  AD: ['クリエチェリー', '#b98b6b'],
  MM: ['クリエモカ', '#6b4632'],
  DD: ['クリエダーク', '#3d2a21'],
  RA: ['コージーライトグレー', '#c8c8c6'],
  BD: ['シャインニッケル', '#b6a88f'],
  BE: ['アイアンブラック', '#1f1f1f'],
};
const nickel = new THREE.MeshStandardMaterial({ color: '#c3c5c7', roughness: 0.25, metalness: 0.9 });
const whiteHandle = new THREE.MeshStandardMaterial({ color: '#eeede9', roughness: 0.4, metalness: 0.2 });
/** 扉の取手・引手の色（家具の handle。省略時はアイアンブラック） */
const handleMat = (h: Furniture['handle']) => (h === 'nickel' ? nickel : h === 'white' ? whiteHandle : black);

/**
 * ラフィスの扉の板（幅 w・高さ h・下端 y0）。design が rgv / rgx なら取手の側（s）にガラスの穴をあける。
 * 位置と大きさは公式のデザイン画像（扉 約 780×2400）から読んだおおよそ: RGV は端から 190 の所に幅 30 の縦のスリット（上 105・下 135 残す）、
 * RGX は端から 150・上から 155 の所に 40 角の小さな窓。ガラスは型板（くもり）として描く
 */
function raffisPanel(w: number, h: number, d: number, y0: number, mat: THREE.Material, s: number, design: Furniture['doorDesign']): THREE.Object3D[] {
  const hole =
    design === 'rgv' ? { cx: s * (w / 2 - 190), hw: 30, bottom: 135, top: h - 105 } :
    design === 'rgx' ? { cx: s * (w / 2 - 150), hw: 40, bottom: h - 175, top: h - 135 } : null;
  if (!hole) return [box(w, h, d, 0, y0, 0, mat)];
  const x0 = hole.cx - hole.hw / 2;
  const x1 = hole.cx + hole.hw / 2;
  const glass = new THREE.MeshPhysicalMaterial({ color: '#eef1f1', roughness: 0.6, metalness: 0, transparent: true, opacity: 0.55 });
  return [
    box(x0 + w / 2, h, d, (-w / 2 + x0) / 2, y0, 0, mat),
    box(w / 2 - x1, h, d, (x1 + w / 2) / 2, y0, 0, mat),
    box(hole.hw, hole.bottom, d, hole.cx, y0, 0, mat),
    box(hole.hw, h - hole.top, d, hole.cx, y0 + hole.top, 0, mat),
    box(hole.hw, hole.top - hole.bottom, 5, hole.cx, y0 + hole.bottom, 0, glass),
  ];
}

/** 表示錠: 正面（+z）の側に丸い座とサムターン、背面の側に丸い座と表示窓（赤 = 使用中） */
function displayLock(x: number, y: number, d: number, mat: THREE.Material): THREE.Object3D[] {
  const red = new THREE.MeshStandardMaterial({ color: '#c8322d', roughness: 0.5 });
  const out: THREE.Object3D[] = [];
  for (const z of [1, -1]) {
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 6, 20), mat);
    rose.rotation.x = Math.PI / 2;
    rose.position.set(x, y, z * (d / 2 + 3));
    out.push(rose);
  }
  out.push(box(10, 34, 14, x, y - 17, d / 2 + 13, mat)); // サムターン
  out.push(box(16, 8, 1, x, y + 4, -(d / 2 + 6.5), red)); // 表示窓
  return out;
}
black.userData.shared = true;

/** 下向き（dir）のスポットライト。intensity はカンデラ、angle は度、distance は光が届く距離（m） */
function spot(x: number, y: number, z: number, dir: [number, number, number], intensity: number, angle: number, shadow: boolean, distance = 8, color = WARM): THREE.Object3D[] {
  const l = new THREE.SpotLight(color, intensity, distance, THREE.MathUtils.degToRad(angle / 2), 0.6, 2);
  l.position.set(x, y, z);
  l.target.position.set(x + dir[0] * 1000, y + dir[1] * 1000, z + dir[2] * 1000);
  l.castShadow = shadow;
  l.shadow.mapSize.set(1024, 1024);
  l.shadow.bias = -0.0002;
  l.shadow.camera.near = 0.05;
  l.userData.fixture = true;
  return [l, l.target];
}


/** 真横から見た外形（[奥行き z, 高さ y] の点）を、x の向きに厚み t の板にする（掛けた服・ハンガーなど） */
function sideSheet(pts: [number, number][], t: number, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  geo.translate(0, 0, -t / 2);
  // 形の x（奥行き）を z へ、押し出しの z を x へ
  geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * キャップ（野球帽）。頭の丸いクラウン（幅 w・前後 w×1.1・高さ h）と、前（+z）へ 75 出る少し下がったつば、てっぺんのボタン。
 * 大人のキャップは w 190・h 115 くらい
 */
function capShape(w: number, h: number, mat: THREE.Material): THREE.Mesh[] {
  const r = w / 2;
  const crown = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  crown.scale.set(1, h / r, 1.1);
  // つば: 半円を前へ平たくのばし、先を少し下げる
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 5, 24, 1, false, -Math.PI / 2, Math.PI), mat);
  visor.scale.z = (75 + r * 0.25) / (r * 0.95);
  visor.position.set(0, 6, r * 0.85);
  visor.rotation.x = 0.12;
  const button = new THREE.Mesh(new THREE.SphereGeometry(9, 10, 6), mat);
  button.position.y = h - 2;
  return [crown, visor, button];
}

const CAP_COLORS = ['#1f2a3a', '#c9b79c', '#2b2c2e', '#8b2f2f', '#e9e8e4', '#4d5b45', '#6b6f75', '#b8a58a'];

function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  // クリックを受けるだけの見えない板（opacity 0）は影を落とさない（ロールスクリーンを上げると床に黒い帯が出ていた）
  const hidden = (mat as THREE.MeshBasicMaterial).transparent && (mat as THREE.MeshBasicMaterial).opacity === 0;
  m.castShadow = !hidden;
  m.receiveShadow = !hidden;
  return m;
}

/**
 * 角の丸い長方形の平面形（中心が原点）。rBack は奥（−z）の角、rFront は手前（+z）の角の丸み。
 * prism() で立ち上げる（shape の y は −z になる）
 */
function roundRect(w: number, d: number, rBack: number, rFront = rBack): THREE.Shape {
  const s = new THREE.Shape();
  const [x0, x1] = [-w / 2, w / 2];
  // shape の y = −z。手前（+z）は y = −d/2
  const [yf, yb] = [-d / 2, d / 2];
  s.moveTo(x0 + rFront, yf);
  s.lineTo(x1 - rFront, yf);
  s.quadraticCurveTo(x1, yf, x1, yf + rFront);
  s.lineTo(x1, yb - rBack);
  s.quadraticCurveTo(x1, yb, x1 - rBack, yb);
  s.lineTo(x0 + rBack, yb);
  s.quadraticCurveTo(x0, yb, x0, yb - rBack);
  s.lineTo(x0, yf + rFront);
  s.quadraticCurveTo(x0, yf, x0 + rFront, yf);
  return s;
}

/** 平面形を y0 から高さ h だけ立ち上げる。bevel で上下の角を丸める。z は前後の位置 */
function prism(shape: THREE.Shape, h: number, y0: number, mat: THREE.Material, bevel = 0, z = 0): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1, h - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 16 });
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, y0 + bevel, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function legs(w: number, d: number, h: number, size: number, inset: number, mat: THREE.Material): THREE.Mesh[] {
  const xs = [-w / 2 + inset + size / 2, w / 2 - inset - size / 2];
  const zs = [-d / 2 + inset + size / 2, d / 2 - inset - size / 2];
  return xs.flatMap((x) => zs.map((z) => box(size, h, size, x, 0, z, mat)));
}

export const FURNITURE_TYPES: FurnitureType[] = [
  {
    type: 'sofa',
    label: 'ソファ',
    defaults: { w: 2000, d: 850, h: 800, color: '#8c8478' },
    build: ({ w, d, h }, mat) => {
      const arm = 180;
      const seatH = 420;
      return [
        box(w, seatH, d, 0, 0, 0, mat),
        box(w, h - seatH, 200, 0, seatH, -d / 2 + 100, mat),
        box(arm, 600 - seatH, d, -w / 2 + arm / 2, seatH, 0, mat),
        box(arm, 600 - seatH, d, w / 2 - arm / 2, seatH, 0, mat),
      ];
    },
  },
  {
    type: 'dining-table',
    label: 'ダイニングテーブル',
    defaults: { w: 1600, d: 850, h: 720, color: '#a77d52' },
    build: ({ w, d, h }, mat) => [box(w, 30, d, 0, h - 30, 0, mat), ...legs(w, d, h - 30, 50, 60, mat)],
  },
  {
    type: 'low-table',
    label: 'ローテーブル',
    defaults: { w: 1000, d: 500, h: 380, color: '#a77d52' },
    build: ({ w, d, h }, mat) => [box(w, 30, d, 0, h - 30, 0, mat), ...legs(w, d, h - 30, 40, 40, mat)],
  },
  {
    type: 'chair',
    label: 'チェア',
    defaults: { w: 450, d: 500, h: 800, color: '#a77d52' },
    build: ({ w, d, h }, mat) => [
      box(w, 30, d, 0, 420, 0, mat),
      ...legs(w, d, 420, 35, 20, mat),
      box(w, h - 450, 25, 0, 450, -d / 2 + 12, mat),
    ],
  },
  {
    type: 'bed',
    label: 'ベッド',
    defaults: { w: 1400, d: 2000, h: 450, color: '#e8e4dc' },
    build: ({ w, d, h }, mat, sub) => [
      box(w, 250, d, 0, 0, 0, sub),
      box(w - 20, h - 250, d - 20, 0, 250, 0, mat),
      box(w, 900, 60, 0, 0, -d / 2 + 30, sub),
    ],
  },
  {
    type: 'tv-board',
    label: 'テレビボード',
    defaults: { w: 1800, d: 400, h: 400, color: '#5e4030' },
    build: ({ w, d, h }, mat, sub) => [
      box(w, h, d, 0, 0, 0, mat),
      box(1230, 720, 60, 0, h + 30, -d / 2 + 100, sub), // 55型テレビ
      box(300, 30, 200, 0, h, -d / 2 + 100, sub),
    ],
  },
  {
    type: 'storage',
    label: '収納・棚',
    defaults: { w: 900, d: 400, h: 1800, color: '#d9cdb8' },
    build: ({ w, d, h }, mat) => [box(w, h, d, 0, 0, 0, mat)],
  },
  {
    type: 'kitchen',
    label: 'キッチン',
    defaults: { w: 2550, d: 650, h: 850, color: '#f0eeea' },
    build: ({ w, d, h }, mat, sub) => [
      box(w, h - 30, d, 0, 0, 0, mat),
      box(w, 30, d, 0, h - 30, 0, sub),
      box(750, 5, d - 150, -w / 2 + 600, h, 0, sub), // シンク
    ],
  },
  {
    type: 'island-kitchen',
    label: 'アイランドキッチン',
    defaults: { w: 2550, d: 1000, h: 850, color: '#f0eeea' },
    build: ({ w, d, h }, mat, sub) => [box(w, h - 30, d - 100, 0, 0, -50, mat), box(w, 30, d, 0, h - 30, 0, sub)],
  },
  {
    type: 'desk',
    label: 'デスク',
    defaults: { w: 1200, d: 600, h: 720, color: '#c9a26f' },
    build: ({ w, d, h }, mat) => [box(w, 30, d, 0, h - 30, 0, mat), box(30, h - 30, d, -w / 2 + 15, 0, 0, mat), box(30, h - 30, d, w / 2 - 15, 0, 0, mat)],
  },
  {
    type: 'rug',
    label: 'ラグ',
    defaults: { w: 2000, d: 1400, h: 10, color: '#c8bba6' },
    build: ({ w, d, h }, mat) => {
      const m = box(w, h, d, 0, 0, 0, mat);
      m.castShadow = false;
      return [m];
    },
  },
  {
    type: 'plant',
    label: '観葉植物',
    defaults: { w: 450, d: 450, h: 1400, color: '#4f6b3a' },
    build: ({ w, h }, mat, sub) => {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.35, w * 0.28, 350, 20), sub);
      pot.position.y = 175;
      const leaves = new THREE.Mesh(new THREE.SphereGeometry(w / 2, 16, 12), mat);
      leaves.scale.y = (h - 350) / w;
      leaves.position.y = 350 + (h - 350) / 2;
      for (const m of [pot, leaves]) m.castShadow = m.receiveShadow = true;
      return [pot, leaves];
    },
  },
  {
    type: 'silk-jasmine',
    label: '観葉植物（シルクジャスミン・グレーのストーン調の鉢・土）',
    hint: '床に置く。w は葉の広がり、h は鉢の下から葉の上まで。1 本の幹から細い枝が上へ広がり、小さなつやのある葉がたくさん付く（てっぺんに白いつぼみ）。鉢は上が広いグレーのストーン調、上は土',
    defaults: { w: 750, d: 750, h: 1650, color: '#2f5a2a' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.35;
      mat.side = THREE.DoubleSide;
      const potMat = new THREE.MeshStandardMaterial({ color: '#7d7d79', roughness: 0.9 });
      const coco = new THREE.MeshStandardMaterial({ color: '#3b2e24', roughness: 1 });
      const bark = new THREE.MeshStandardMaterial({ color: '#c9b48a', roughness: 0.8 });
      const bud = new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.6 });
      const potH = 420;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(200, 155, potH, 32), potMat);
      pot.position.y = potH / 2;
      const mulch = new THREE.Mesh(new THREE.CylinderGeometry(192, 192, 40, 32), coco);
      mulch.position.y = potH - 10;
      const out: THREE.Object3D[] = [pot, mulch];
      let seed = 11;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      // 幹（土から 250 上で枝分かれ）
      const fork: [number, number, number] = [0, potH + 230, 0];
      out.push(rod([0, potH, 0], fork, 26, bark));
      const crownH = h - fork[1];
      const leafPos: number[] = [];
      const buds: THREE.Object3D[] = [];
      // 葉 1 枚 = 細長いひし形（先がとがる）。枝のまわりにまとめて 1 つの形にする
      const addLeaf = (p: THREE.Vector3) => {
        const len = 42 + 20 * rnd();
        const wid = len * 0.45;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2));
        const v = [new THREE.Vector3(0, 0, len), new THREE.Vector3(wid / 2, 0, len * 0.35), new THREE.Vector3(0, 0, 0), new THREE.Vector3(-wid / 2, 0, len * 0.35)].map((a) => a.applyQuaternion(q).add(p));
        for (const i of [0, 1, 2, 0, 2, 3]) leafPos.push(v[i].x, v[i].y, v[i].z);
      };
      const branch = (from: THREE.Vector3, dir: THREE.Vector3, len: number, thick: number, depth: number) => {
        const to = from.clone().addScaledVector(dir, len);
        out.push(rod([from.x, from.y, from.z], [to.x, to.y, to.z], thick, bark));
        // 葉は枝の先 6 割に
        const n = Math.round(len / (depth ? 3 : 4.5));
        for (let i = 0; i < n; i++) {
          const t = 0.22 + 0.78 * Math.sqrt(rnd());
          const p = from.clone().addScaledVector(dir, len * t);
          // 枝の先ほど葉の房を大きく（丸い樹冠になるように）
          const r = 90 + 150 * t;
          p.x += (rnd() - 0.5) * r;
          p.y += (rnd() - 0.5) * r * 1.2;
          p.z += (rnd() - 0.5) * r;
          addLeaf(p);
        }
        if (to.y > h - 140 && rnd() < 0.7) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(7, 6, 4), bud);
          b.position.set(to.x + (rnd() - 0.5) * 40, to.y + 20, to.z + (rnd() - 0.5) * 40);
          buds.push(b);
        }
        if (depth) return;
        // 枝の途中から小枝を 2 本
        for (const t of [0.45, 0.7]) {
          const p = from.clone().addScaledVector(dir, len * t);
          const a = rnd() * Math.PI * 2;
          const d2 = new THREE.Vector3(Math.cos(a) * 0.8, 0.7, Math.sin(a) * 0.8).normalize();
          branch(p, d2, len * (0.35 + 0.15 * rnd()), thick * 0.6, 1);
        }
      };
      // 主な枝 8 本（花瓶のように上へ広がる。外側ほど傾く）
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + rnd() * 0.5;
        const tilt = 0.2 + 0.3 * rnd();
        const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(a) * (w / 750), Math.cos(tilt), Math.sin(tilt) * Math.sin(a) * (w / 750)).normalize();
        branch(new THREE.Vector3(...fork), dir, crownH * (0.85 + 0.12 * rnd()), 8, 0);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(leafPos, 3));
      geo.computeVertexNormals();
      const leaves = new THREE.Mesh(geo, mat);
      leaves.castShadow = true;
      out.push(leaves, ...buds);
      for (const m of [pot, mulch]) m.castShadow = m.receiveShadow = true;
      return out;
    },
  },
  {
    type: 'umbellata',
    label: '観葉植物（フィカス・ウンベラータ・背の高い鉢）',
    hint: '床に置く。w は葉の広がり、h は鉢の下から葉の上まで。鉢はチャコールの背の高い円筒（色は sub）。大きなハート形の葉が細い幹の上に広がる',
    defaults: { w: 800, d: 800, h: 1700, color: '#4e7a3a' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.55;
      mat.side = THREE.DoubleSide;
      const potMat = new THREE.MeshStandardMaterial({ color: '#3b3b3c', roughness: 0.85 });
      const soil = new THREE.MeshStandardMaterial({ color: '#3a2d22', roughness: 1 });
      const bark = new THREE.MeshStandardMaterial({ color: '#8a7a66', roughness: 0.9 });
      const potH = 480;
      const potR = 190;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(potR, potR * 0.9, potH, 28), potMat);
      pot.position.y = potH / 2;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(potR - 15, potR - 15, 6, 28), soil);
      top.position.y = potH - 30;
      const out: THREE.Object3D[] = [pot, top];
      // 決まった並びの乱数（毎回同じ形になる）
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      // 幹 3 本（少し傾けて、上で葉を広げる）
      const trunks: [number, number, number][] = [[0.0, 0.08, 1], [0.28, -0.15, 0.82], [-0.3, -0.05, 0.7]];
      for (const [ax, az, hk] of trunks) {
        const len = (h - potH - 150) * hk;
        const t = new THREE.Mesh(new THREE.CylinderGeometry(9, 14, len, 8), bark);
        const g = new THREE.Group();
        g.position.y = potH - 30;
        g.rotation.z = ax;
        g.rotation.x = az;
        t.position.y = len / 2;
        g.add(t);
        // 葉: 幹の上 45% に、大きなハート形（平たい楕円）を向きを変えて付ける
        const n = Math.round(9 * hk + 4);
        for (let i = 0; i < n; i++) {
          const y = len * (0.55 + 0.45 * rnd());
          const ang = rnd() * Math.PI * 2;
          const size = (w / 2) * (0.32 + 0.18 * rnd());
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat);
          leaf.scale.set(size * 0.95, size, size * 0.06);
          const stem = size * 0.9;
          leaf.position.set(Math.cos(ang) * stem, y + size * 0.1, Math.sin(ang) * stem);
          leaf.rotation.y = -ang + Math.PI / 2;
          leaf.rotation.x = -0.5 - 0.4 * rnd();
          leaf.castShadow = true;
          g.add(leaf);
        }
        out.push(g);
      }
      for (const m of out) m.castShadow = true;
      return out;
    },
  },
  {
    type: 'stairs',
    label: '階段（踏板のみ・ストリップ）',
    hint: '幅 w、奥行き d（上る方向の長さ）、高さ h（上の階までの高さ）。正面が上り口',
    defaults: { w: 800, d: 3640, h: 2990, color: '#c9a26f' },
    build: ({ w, d, h }, mat) => {
      const steps = Math.max(2, Math.round(h / 200));
      const rise = h / steps;
      const tread = d / steps;
      // 踏板の下に隠れた細い鉄骨のささら桁
      const len = Math.hypot(d, h);
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(12, 120, len), black);
      stringer.position.set(0, h / 2 - 80, 0);
      stringer.rotation.x = Math.atan2(h, d);
      stringer.castShadow = true;
      const treads = Array.from({ length: steps - 1 }, (_, i) => box(w, 40, tread + 30, 0, rise * (i + 1) - 40, d / 2 - tread * (i + 0.5), mat));
      return [stringer, ...treads];
    },
  },
  {
    type: 'stairs-box',
    label: '階段（箱型）',
    hint: '幅 w、奥行き d（上る方向の長さ）、高さ h（上の階までの高さ）。正面が上り口',
    defaults: { w: 800, d: 3640, h: 2990, color: '#c9a26f' },
    build: ({ w, d, h }, mat) => {
      const steps = Math.max(2, Math.round(h / 200));
      const rise = h / steps;
      const tread = d / steps;
      return Array.from({ length: steps }, (_, i) => box(w, rise * (i + 1), tread, 0, 0, d / 2 - tread * (i + 0.5), mat));
    },
  },
  {
    type: 'car',
    label: '車',
    defaults: { w: 1800, d: 4700, h: 1500, color: '#e9e9ea' },
    hint: '正面が車の前。コンパクトなハッチバック（トヨタ アクアなど）の形。w 全幅・d 全長・h 全高',
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.3;
      mat.metalness = 0.4;
      const L = d;
      const b = 70; // 角の丸み
      // 横から見た形（z = 前後、y = 高さ）を、幅方向に押し出す。+z が前
      const side = (pts: [number, number][], width: number, material: THREE.Material, bevel: number) => {
        const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
        const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
        geo.rotateY(-Math.PI / 2);
        geo.translate((width - bevel * 2) / 2, 0, 0);
        const m = new THREE.Mesh(geo, material);
        m.castShadow = m.receiveShadow = true;
        return m;
      };
      const belt = h * 0.64; // 窓の下端の高さ
      // 下半分（ボンネット・ドア・バンパー）
      const lower = side(
        [
          [-L / 2 + 140, 240], [L / 2 - 140, 240], [L / 2 - b, 380], [L / 2 - b, 600], [L / 2 - 200, 800],
          [L / 2 - 950, belt - 10], [-L / 2 + 200, belt + 60], [-L / 2 + b, 860], [-L / 2 + b, 460],
        ],
        w, mat, b,
      );
      // 窓（キャビン）。屋根に向かって少しすぼめる
      // 窓は少し青みのある濃いガラス。映り込みで車体の黒と見分けられるようにする
      const glassMat = new THREE.MeshStandardMaterial({ color: '#3a4652', roughness: 0.12, metalness: 0.35 });
      const cabin = side(
        [
          [L / 2 - 950, belt - 20], [L / 2 - 1900, h - 45], [-L / 2 + 650, h - 65], [-L / 2 + 210, h - 330], [-L / 2 + 210, belt + 50],
        ],
        w * 0.88, glassMat, 0,
      );
      // 屋根
      const roof = box(w * 0.82, 40, L - 2600, 0, h - 60, -L / 2 + 680 + (L - 2600) / 2, mat);
      // タイヤとホイール（前輪は前から 760、後輪は後ろから 690）
      const tire = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
      const rim = new THREE.MeshStandardMaterial({ color: '#b9bcc0', roughness: 0.3, metalness: 0.8 });
      const wheels = [L / 2 - 760, -L / 2 + 690].flatMap((z) =>
        [-1, 1].flatMap((sx) => {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(310, 310, 190, 28), tire);
          t.rotation.z = Math.PI / 2;
          t.position.set(sx * (w / 2 - 105), 310, z);
          t.castShadow = true;
          const r = new THREE.Mesh(new THREE.CylinderGeometry(200, 200, 196, 20), rim);
          r.rotation.z = Math.PI / 2;
          r.position.copy(t.position);
          return [t, r];
        }),
      );
      // ライト・グリル
      const head = new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.1, metalness: 0.3 });
      const tail = new THREE.MeshStandardMaterial({ color: '#7a0e12', roughness: 0.2 });
      const lamps = [-1, 1].flatMap((s) => [box(380, 70, 60, s * (w / 2 - 270), 700, L / 2 - 150, head), box(300, 90, 40, s * (w / 2 - 210), 860, -L / 2 + 120, tail)]);
      const grille = box(w * 0.55, 160, 30, 0, 330, L / 2 - 40, new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.5 }));
      return [lower, cabin, roof, ...wheels, ...lamps, grille];
    },
  },
  {
    type: 'rod-screen',
    label: 'ロッド手すり・格子',
    hint: '幅に沿って細い棒が並ぶ。奥行きは棒の太さ。levels に棒ごとの下端の高さ（階段の踏板の上など）',
    defaults: { w: 2700, d: 25, h: 2400, color: '#1c1c1d' },
    build: ({ w, d, h, count, levels }, mat) => {
      const n = Math.max(2, count ?? Math.round(w / 300) + 1);
      return Array.from({ length: n }, (_, i) => {
        // levels があれば、棒ごとの下端の高さ（階段の踏板の上から立てる）
        const bottom = levels?.[i] ?? 0;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, h - bottom, 12), mat);
        m.position.set(-w / 2 + (w * i) / (n - 1), bottom + (h - bottom) / 2, 0);
        m.castShadow = true;
        return m;
      });
    },
  },
  {
    type: 'open-shelf',
    label: '可動棚（オープン棚）',
    hint: '背面を壁に付ける。「棚板の枚数」で段数を決める。一番上の棚板が高さ h',
    defaults: { w: 1200, d: 450, h: 1800, color: '#4a4b4d' },
    build: ({ w, d, h, count }, mat) => {
      const n = Math.max(1, count ?? Math.round(h / 300));
      const boards = Array.from({ length: n }, (_, i) => box(w, 21, d, 0, (h * (i + 1)) / n - 21, 0, mat));
      // 前側の黒い支柱と、壁側の棚柱
      const poles = [-1, 1].flatMap((sx) => [
        box(20, h, 20, sx * (w / 2 - 15), 0, d / 2 - 15, black),
        box(15, h, 15, sx * (w / 2 - 15), 0, -d / 2 + 10, black),
      ]);
      return [...boards, ...poles];
    },
  },
  {
    type: 'wall-shelf',
    label: '可動棚（壁付けレール・支柱なし）',
    hint: '背面を壁に付ける。壁の棚柱（レール）に棚受けで載せる棚で、前の支柱はない。「棚板の枚数」で段数を決める（棚板の高さは等分。1 枚ずつ決めるときはファイルの levels に上面の高さを下から書く）',
    defaults: { w: 900, d: 300, h: 1800, color: '#4a4b4d' },
    build: ({ w, d, h, count, levels }, mat) => {
      // 棚板の上面の高さ。levels があればその通り（パネルで枚数を変えたら等分に戻る）、なければ h を等分
      const tops = levels?.length && (count === undefined || count === levels.length) ? levels : Array.from({ length: Math.max(1, count ?? Math.round(h / 300)) }, (_, i) => (h * (i + 1)) / Math.max(1, count ?? Math.round(h / 300)));
      const n = tops.length;
      const boards = tops.map((t) => box(w, 20, d, 0, t - 20, 0, mat));
      // 壁の棚柱。幅が広いときは真ん中にも入れる
      const rails = w > 1000 ? [-1, 0, 1] : [-1, 1];
      const out = rails.map((s) => box(16, h + 60, 12, s * (w / 2 - 60), 0, -d / 2 + 6, black));
      // 棚受け（棚板の下、壁から前へ）
      for (let i = 0; i < n; i++) for (const s of rails) out.push(box(6, 30, d * 0.8, s * (w / 2 - 60), tops[i] - 50, -d / 2 + d * 0.4, black));
      return [...boards, ...out];
    },
  },
  {
    type: 'resin-shelf',
    label: '樹脂棚板（南海プライウッド アームハング棚柱SS）',
    hint: '背面を壁に付ける。壁の棚柱に黒いアーム（棚受）を掛け、厚さ 12mm の樹脂棚板（前に小さな立ち上がり、両端にエンドキャップ）を載せる。幅 800 ごとに板と棚柱が分かれる',
    defaults: { w: 800, d: 290, h: 1800, color: '#3d3e40' },
    build: ({ w, d, h, count, boards }, mat) => {
      const n = Math.max(1, count ?? Math.round(h / 300));
      const pieces = Math.max(1, boards ?? Math.ceil(w / 800));
      const pw = w / pieces;
      const cap = new THREE.MeshStandardMaterial({ color: '#5d5e61', roughness: 0.6 });
      // 棚柱は板の継ぎ目と両端の少し内側
      const railX = Array.from({ length: pieces + 1 }, (_, k) => -w / 2 + pw * k + (k === 0 ? 60 : k === pieces ? -60 : 0));
      const out: THREE.Object3D[] = railX.map((x) => box(18, h + 80, 14, x, -20, -d / 2 + 7, black));
      for (let i = 0; i < n; i++) {
        const y = (h * (i + 1)) / n - 12;
        for (let p = 0; p < pieces; p++) {
          const xc = -w / 2 + pw * (p + 0.5);
          const bw = pw - 20;
          out.push(box(bw, 12, d - 10, xc, y, 5, mat)); // 棚板
          out.push(box(bw, 16, 6, xc, y + 12, d / 2 - 3, mat)); // 前の立ち上がり
          for (const s of [-1, 1]) out.push(box(8, 30, d, xc + s * (bw / 2 + 4), y - 4, 0, cap)); // エンドキャップ
        }
        for (const x of railX) out.push(box(8, 34, d * 0.85, x, y - 34, -d / 2 + d * 0.425, black)); // アーム（棚受）
      }
      return out;
    },
  },
  {
    type: 'winder-stairs',
    label: '回り階段（三角の段）',
    hint: '幅 w の正方形の中で 90° 曲がる段。正面（南）から上り始めて右（東）へ曲がる。h は回り部分の高さの合計、「段数」は回り部分の段の数',
    defaults: { w: 850, d: 850, h: 598, color: '#3a3b3d' },
    build: ({ w, h, count }, mat) => {
      const n = Math.max(1, count ?? 3);
      const rise = h / n;
      const s = w / 2;
      // 回る中心は正面右の角。正面の辺（−x 向き）から右の辺（−z 向き）へ 90° を n 等分する
      const P: [number, number] = [s, s];
      const hit = (deg: number): [number, number] => {
        const a = (deg * Math.PI) / 180;
        const dx = -Math.cos(a);
        const dz = -Math.sin(a);
        const t = Math.min(dx < -1e-6 ? w / -dx : Infinity, dz < -1e-6 ? w / -dz : Infinity);
        return [P[0] + dx * t, P[1] + dz * t];
      };
      const out: THREE.Object3D[] = [];
      for (let k = 0; k < n; k++) {
        const a0 = (90 * k) / n;
        const a1 = (90 * (k + 1)) / n;
        const pts: [number, number][] = [P, hit(a0)];
        if (a0 < 45 && a1 > 45) pts.push([-s, -s]);
        pts.push(hit(a1));
        const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 40, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const tread = new THREE.Mesh(geo, mat);
        tread.position.y = rise * (k + 1) - 40;
        tread.castShadow = tread.receiveShadow = true;
        out.push(tread);
      }
      return out;
    },
  },
  {
    type: 'toilet',
    label: 'トイレ（タンクレス・一体形）',
    hint: '背面を壁に付ける。正面が便座の前。TOTO ネオレスト NJ1/NJ2（CES9210）の形: 上から見ると前が丸い卵形の一体の本体で、足元に向かって少しすぼまる。ふたは本体の上面いっぱいに載り、閉めると上面がほぼ平ら（奥 515・前へ少し下がる）。便座の高さは約 380',
    defaults: { w: 400, d: 700, h: 515, color: '#f7f7f5' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.1;
      const plan = (sw: number, sd: number) => roundRect(sw, sd, 120, sw / 2);
      const seat = 375;
      // 本体: 卵形の平面を立ち上げ、足元で 0.8 倍まですぼめる
      const body = prism(plan(w, d), seat, 0, mat, 0);
      const pos = body.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        // 回転の誤差で y がわずかに負になると、べき乗が NaN になる（クリックの判定がすべてこの形に当たる）ので 0 で止める
        const k = 0.8 + 0.2 * Math.min(1, Math.max(0, pos.getY(i) / seat)) ** 0.6;
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * (0.92 + 0.08 * (k - 0.8) / 0.2));
      }
      body.geometry.computeVertexNormals();
      // 便座の縁（本体とふたの間の細い線）
      const line = prism(plan(w * 0.985, d * 0.985), 10, seat, new THREE.MeshStandardMaterial({ color: '#d4d5d3', roughness: 0.4 }), 0);
      // ふた: 本体の上面いっぱい。角を丸め、前へ 25 下がる
      const lidH = h - seat - 10;
      const lid = prism(plan(w * 0.97, d * 0.97), lidH, seat + 10, mat, 22);
      const lp = lid.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < lp.count; i++) if (lp.getY(i) > lidH * 0.5) lp.setY(i, lp.getY(i) - 25 * ((lp.getZ(i) + d / 2) / d));
      lid.geometry.computeVertexNormals();
      return [body, line, lid];
    },
  },
  {
    type: 'stick-remote',
    label: 'スティックリモコン（トイレ・横長のバー）',
    hint: '壁付け。背面を壁に付け、「床からの高さ」で下端の高さを決める。TOTO のスティックリモコン（シルバー）は横に長いバーで、手前にボタンが並ぶ',
    defaults: { w: 360, d: 24, h: 34, color: '#c5c8cb' },
    build: ({ w, d, h }, mat) => {
      mat.metalness = 0.75;
      mat.roughness = 0.3;
      const dark = new THREE.MeshStandardMaterial({ color: '#4a4d50', roughness: 0.4 });
      const bar = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 6), mat);
      bar.position.y = h / 2;
      const out: THREE.Object3D[] = [bar];
      // 手前の面のボタン（流す・止・おしり・ビデ・強弱）
      for (let i = 0; i < 6; i++) out.push(box(26, 10, 2, -w / 2 + 40 + i * ((w - 80) / 5), h * 0.35, d / 2 + 1, i === 0 ? glow('#9fd7ff', 0.4) : dark));
      return out;
    },
  },
  {
    type: 'framed-glass-door',
    label: '開き戸（黒枠・くもりガラス）',
    hint: '開口部の中心に置く（閉めた状態）。正面が開く側。吊元は正面から見て左（−x）、flip で右',
    defaults: { w: 750, d: 40, h: 2000, color: '#1c1c1d' },
    build: ({ w, d, h, swing, flip, towelBar }, mat) => {
      const hs = flip ? -1 : 1;
      const fr = 45;
      const frost = new THREE.MeshStandardMaterial({ color: '#e7ebed', roughness: 0.95, transparent: true, opacity: 0.88 });
      const parts = [
        box(fr, h, d, -w / 2 + fr / 2, 0, 0, mat),
        box(fr, h, d, w / 2 - fr / 2, 0, 0, mat),
        box(w, fr, d, 0, h - fr, 0, mat),
        box(w, fr, d, 0, 0, 0, mat),
        // 厚さ 10。両面を壁芯から 5 離す（lightRegions の部屋の箱の境（壁芯 ± 3）に面があると、点ごとに光が入れ替わって横縞にちらつく）
        box(w - fr * 2, h - fr * 2, 10, 0, fr, 0, frost),
        box(20, 300, 30, hs * (w / 2 - 90), 900, d / 2 + 15, mat), // 取手（吊元の反対の側）
      ];
      // 開く側と反対の面（浴室の外）のタオルハンガー。枠の間いっぱいの横棒と両端の受け（大きさは仮）
      if (towelBar) {
        const barW = w - fr * 2;
        parts.push(box(barW, 16, 16, 0, 1100, -(d / 2 + 42), mat));
        for (const k of [1, -1]) parts.push(box(16, 16, 50, k * (barW / 2 - 8), 1100, -(d / 2 + 25), mat));
      }
      return [swingLeaf(parts, -hs * (w / 2), -hs * (swing ?? 1) * (Math.PI / 2))];
    },
  },
  {
    type: 'kitchen-cabinet',
    label: 'キッチンの下台（引出し）',
    hint: '正面が引出し側。hinged で開き戸。modules に左から幅を並べる（正の数は上下 2 段の引出し、負の数は 1 枚扉（食洗機の扉面材など）、60 未満はフィラー）。省略時は 900 ごと。取手は各段の上端のライン取手（ブラック）',
    defaults: { w: 1800, d: 650, h: 880, color: '#4c4b4a' },
    build: (f, mat) => {
      if (f.fronts?.length) return cabinetByFronts(f, mat);
      const { w, d, h, modules, hinged } = f;
      const plinth = 80;
      const ft = 20;
      const carcass = new THREE.MeshStandardMaterial({ color: '#1d1d1e', roughness: 0.8 });
      const rack = new THREE.MeshStandardMaterial({ color: '#8d9096', roughness: 0.5, metalness: 0.3 });
      const out: THREE.Object3D[] = [
        box(w, h - plinth, d - ft, 0, plinth, -ft / 2, carcass),
        // 台輪（足元のくぼみ）
        box(w - 20, plinth, d - 70, 0, 0, -35, carcass),
      ];
      const n = Math.max(1, Math.round(w / 900));
      const list = modules?.length ? modules : Array.from({ length: n }, () => w / n);
      const sum = list.reduce((a, b) => a + Math.abs(b), 0);
      const k = w / sum;
      const g = 3;
      const z = d / 2 - ft / 2;
      const split = h - 250;
      let x = -w / 2;
      for (const [mi, m] of list.entries()) {
        const mw = Math.abs(m) * k;
        const xc = x + mw / 2;
        x += mw;
        if (mw < 60) {
          // 開き戸の箱の両端は床までの側板（横から見える面も扉と同じ面材）
          out.push(hinged ? box(mw, h, d, xc, 0, 0, mat) : box(mw - g, h - plinth - g, ft, xc, plinth + g / 2, z, mat));
          continue;
        }
        if (hinged) {
          // 開き戸（中に棚板 1 枚）。吊元は hingeSides の指定か外側の縁、取手は上端のライン取手
          out.push(box(mw - 40, 18, d - ft - 30, xc, plinth + (h - plinth) / 2, -ft / 2, carcass));
          const side = f.hingeSides?.[mi];
          const left = side === 'l' ? true : side === 'r' ? false : xc < 0;
          const hx = left ? xc - mw / 2 + g / 2 : xc + mw / 2 - g / 2;
          const leaf = new THREE.Group();
          leaf.position.set(hx, 0, z);
          leaf.add(box(mw - g, h - plinth - g, ft, xc - hx, plinth + g / 2, 0, mat));
          leaf.add(box(mw - g - 2, 12, 6, xc - hx, h - g - 22, ft / 2 + 1, black));
          leaf.userData.door = { type: 'swing', angle: (left ? -1 : 1) * THREE.MathUtils.degToRad(100), t: 0, part: true };
          out.push(leaf);
          continue;
        }
        const fronts: [number, number][] = m < 0 ? [[plinth, h]] : [[plinth, split], [split, h]];
        for (const [y0, y1] of fronts) {
          // 引出し（食洗機はスライドオープンのかご）。クリックでその引出しだけ KITCHEN_PULL 前へ出る
          const dr = new THREE.Group();
          dr.add(box(mw - g, y1 - y0 - g, ft, xc, y0 + g / 2, z, mat));
          // ライン取手（上端の黒い溝）
          dr.add(box(mw - g - 2, 12, 6, xc, y1 - g - 22, d / 2 + 1, black));
          dr.add(...tray(mw - 60, y1 - y0 - 70, d - ft - 80, xc, y0 + 25, d / 2 - ft, m < 0 ? rack : carcass));
          dr.userData.door = { type: 'slide', dz: KITCHEN_PULL, z0: 0, t: 0, part: true };
          out.push(dr);
        }
      }
      return out;
    },
  },
  {
    type: 'kitchen-sink-bowl',
    label: 'キッチンのシンク（天板の下に付く鉢）',
    hint: 'z は鉢の底（天板の上面 − 深さ）。天板はシンクの穴をあけて置く。w × d が穴の大きさ、h が深さ。トクラス H2 シンク（奥に段差のある 2 段のシンク）',
    defaults: { w: 760, d: 470, h: 200, color: '#9aa0a3' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.45;
      const t = 6;
      const out: THREE.Object3D[] = [
        box(w, t, d, 0, 0, 0, mat),
        box(w, h, t, 0, 0, -d / 2 + t / 2, mat),
        box(w, h, t, 0, 0, d / 2 - t / 2, mat),
        box(t, h, d, -w / 2 + t / 2, 0, 0, mat),
        box(t, h, d, w / 2 - t / 2, 0, 0, mat),
        // H2 シンクの奥の段（プレートやまな板を渡せる 2 段目の縁）
        box(w - 2 * t, t, 70, 0, h - 70, -d / 2 + t + 35, mat),
        box(w - 2 * t, 70, t, 0, h - 70, -d / 2 + t + 70, mat),
      ];
      // 排水口（右寄りの奥）
      const drain = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, 4, 32), new THREE.MeshStandardMaterial({ color: '#c7cacd', roughness: 0.3, metalness: 0.8 }));
      drain.position.set(w * 0.25, t + 1, 40);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 5, 24), new THREE.MeshStandardMaterial({ color: '#1a1a1a' }));
      hole.position.set(w * 0.25, t + 2, 40);
      out.push(drain, hole);
      return out;
    },
  },
  {
    type: 'ih-cooktop',
    label: 'IH クッキングヒーター（3 口）',
    hint: '天板の上に置く。「床からの高さ」を天板の上面に。黒いガラスのトッププレートに 3 つの加熱部の円、手前に操作部',
    defaults: { w: 600, d: 510, h: 8, color: '#101112' },
    build: ({ w, d, h, variant, frontGap }, mat) => {
      mat.roughness = 0.05;
      mat.metalness = 0.3;
      const line = new THREE.MeshStandardMaterial({ color: '#7d8084', roughness: 0.5 });
      const grill: THREE.Object3D[] = [];
      if (variant === 'grill') {
        // グリルの扉（下の台の前面。黒いガラスと横の取手）。クリックで手前へ引き出す
        const gz = d / 2 + (frontGap ?? 50) + 3;
        const door = new THREE.Group();
        door.add(box(w * 0.78, 165, 6, 0, -195, gz, new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 0.08, metalness: 0.3 })));
        door.add(box(w * 0.6, 14, 18, 0, -50, gz + 10, new THREE.MeshStandardMaterial({ color: '#2b2c2e', roughness: 0.3, metalness: 0.7 })));
        door.add(box(w * 0.7, 1, 4, 0, -185, gz + 3, line));
        door.userData.door = { type: 'slide', dz: 320, t: 0, z0: 0, part: true };
        grill.push(door);
      }
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat), box(w + 4, h - 2, d + 4, 0, 0, 0, new THREE.MeshStandardMaterial({ color: '#2a2b2c', roughness: 0.4, metalness: 0.6 }))];
      for (const [x, z, r] of [[-w * 0.25, d * 0.08, 95], [w * 0.25, d * 0.08, 95], [0, -d * 0.27, 70]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 2, 4, 48), line);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, h + 1, z);
        out.push(ring);
      }
      // 手前の操作部（細い線と小さな印）
      out.push(box(w - 60, 1, 2, 0, h + 0.5, d / 2 - 55, line));
      for (let i = 0; i < 5; i++) out.push(box(14, 1, 14, -w / 2 + 120 + i * 90, h + 0.5, d / 2 - 32, line));
      return [...out, ...grill];
    },
  },
  {
    type: 'glass-panel',
    label: '油はね防止のガラスパネル（クリア）',
    hint: '天板の上に立てる。「床からの高さ」を天板の上面に。w 長さ・h 高さ・d 厚み。下に小さな金具',
    defaults: { w: 600, d: 6, h: 450, color: '#dfe9ec' },
    build: ({ w, d, h }, mat) => {
      const glass = new THREE.MeshPhysicalMaterial({ color: mat.color, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, side: THREE.DoubleSide });
      const steel = new THREE.MeshStandardMaterial({ color: '#c7cacd', roughness: 0.3, metalness: 0.8 });
      return [box(w, h, d, 0, 0, 0, glass), box(40, 30, 30, -w / 2 + 60, 0, 0, steel), box(40, 30, 30, w / 2 - 60, 0, 0, steel)];
    },
  },
  {
    type: 'cooktop',
    label: 'ガスコンロ（ガラストップ 3口）',
    hint: '天板の上に置く。「床からの高さ」を天板の上面に',
    defaults: { w: 600, d: 500, h: 10, color: '#141516' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.08;
      mat.metalness = 0.4;
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat)];
      const iron = new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.5, metalness: 0.6 });
      // 左右手前に大きいバーナー、奥の真ん中に小さいバーナー
      for (const [x, z, r] of [[-w * 0.27, d * 0.12, 95], [w * 0.27, d * 0.12, 95], [0, -d * 0.22, 70]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 8, 6, 24), iron);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, h + 14, z);
        out.push(ring);
      }
      out.push(box(w - 40, 6, 40, 0, h, d / 2 - 30, iron)); // 操作部
      return out;
    },
  },
  {
    type: 'range-hood',
    label: 'レンジフード',
    hint: '背面を壁に付ける。「床からの高さ」はフードの下端。h は天井（下がり天井）までの高さ。ARIAFINA Federica（フェデリカ）のような、薄さ 35mm の板のフードと天井までのダクトカバー。手前の下面に LED（昼白色）。ウォークスルーでクリックすると照明がつく・消える',
    defaults: { w: 900, d: 600, h: 700, color: '#1d1d1e' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.6;
      mat.metalness = 0.25;
      const bodyH = 35;
      return [
        // 薄さ 35mm の板（フード本体）
        box(w, bodyH, d, 0, 0, 0, mat),
        // 天井までのダクトカバー（奥）と、板の上の斜めのファンの部分
        box(w * 0.4, h - bodyH, d * 0.42, 0, bodyH, -d / 2 + d * 0.21, mat),
        box(w * 0.55, 60, d * 0.55, 0, bodyH, -d / 2 + d * 0.3, mat),
        // 下面の整流板と、手前の LED
        box(w - 80, 2, d - 120, 0, -1, -30, new THREE.MeshStandardMaterial({ color: '#2a2a2b', roughness: 0.5, metalness: 0.4 })),
        box(w * 0.5, 2, 24, 0, -2, d / 2 - 45, glow('#f6f8ff', 1.6)),
      ];
    },
    lights: ({ d }) => spot(0, -6, d / 2 - 45, [0, -1, 0], candela(300, 110), 110, false, 3, kelvinColor(5000)),
  },
  {
    type: 'sliding-door',
    label: '吊り引き戸（上吊り）',
    hint: '開口部の横の壁に沿って置く。上のレールから吊るので床にレールはなく、下は少し空く。h は天井（レール）までの高さ',
    defaults: { w: 800, d: 36, h: 2400, color: '#efeeea' },
    build: (f, mat) => hungDoor(f, mat, 'none'),
  },
  {
    type: 'mirror-sliding-door',
    label: '吊り引き戸（上吊り・全面ミラー）',
    hint: '正面が全面ミラー（フルハイトドア fit など）。開口部の横の壁に沿って置く。上のレールから吊るので床にレールはなく、下は少し空く。取手の側は「左右反転」で変える',
    defaults: { w: 800, d: 36, h: 2400, color: '#2a2a2b' },
    build: (f, mat) => hungDoor(f, mat, 'full'),
  },
  {
    type: 'mirror-sheet-door',
    label: '吊り引き戸（上吊り・ミラーシート貼り）',
    hint: '普通のハイドアの正面に、全身鏡くらいのミラーシートを貼った戸。取手の側は「左右反転」で変える',
    defaults: { w: 800, d: 36, h: 2400, color: '#efeeea' },
    build: (f, mat) => hungDoor(f, mat, 'sheet'),
  },
  {
    type: 'swing-door',
    label: '開き戸（扉）',
    hint: '開口部（ドア）の中心に置く（閉めた状態）。取手の側は「左右反転」で変える',
    defaults: { w: 720, d: 36, h: 2000, color: '#efeeea' },
    build: ({ w, d, h, flip, swing, handle, doorSeries, doorDesign, lock, stopper, stopperColor, foldStopper, openAngle }, mat) => {
      const s = flip ? -1 : 1;
      const open = THREE.MathUtils.degToRad(openAngle ?? 90);
      const parts: THREE.Object3D[] = raffisPanel(w, h - 10, d, 0, mat, s, doorDesign);
      // ドアストッパー: 床の丸い部品（直径 36.4）は、開いた（90°）ときの扉の先から 60 の所。シリンダー式は扉の下に箱（W36・H40・D35）
      const extra: THREE.Object3D[] = [];
      // 吊元は、開く側の面の角（開いた扉が枠や壁にめり込まない）
      const hz = Math.sign(swing ?? 1) * (d / 2);
      if (stopper) {
        const sm = new THREE.MeshStandardMaterial({ color: STOPPER_COLORS[stopperColor ?? 'BE']?.[1] ?? '#1f1f1f', roughness: 0.4, metalness: 0.3 });
        const a = -s * (swing ?? 1) * open;
        // 扉の厚みの真ん中・扉の先から 60 の点を、吊元のまわりに開く角度だけ回した所
        const dx = s * (w - 60);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(18.2, 18.2, 4, 24), sm);
        disc.position.set(-s * (w / 2) + dx * Math.cos(a) - hz * Math.sin(a), 2, hz - dx * Math.sin(a) - hz * Math.cos(a));
        extra.push(disc);
        if (stopper === 'cylinder') parts.push(box(36, 40, 35, s * (w / 2 - 60), 0, Math.sign(swing ?? 1) * (d / 2 + 17.5), sm));
      }
      if (foldStopper) {
        // 折りたたみのドアストッパー（扉の下の端・開く側と反対の面に貼る座と、たたんで立てた脚）。扉といっしょに動く。自分で貼る物
        const fm = new THREE.MeshStandardMaterial({ color: foldStopper, roughness: 0.35, metalness: 0.6 });
        const zs = -Math.sign(swing ?? 1);
        const plate = box(40, 80, 6, s * (w / 2 - 90), 20, zs * (d / 2 + 3), fm);
        const leg = box(30, 70, 6, s * (w / 2 - 90), 25, zs * (d / 2 + 9), fm);
        for (const o of [plate, leg]) o.userData.looseItem = true;
        parts.push(plate, leg);
      }
      if (doorSeries === 'calm') {
        // CALM 専用のグレモン錠（ステンレスの角い座に L 字のレバー、下に鍵。ほかのハンドルは選べない）
        const steel = new THREE.MeshStandardMaterial({ color: '#c9ccce', roughness: 0.3, metalness: 0.9 });
        for (const z of [1, -1]) {
          parts.push(box(42, 150, 8, s * (w / 2 - 60), 880, z * (d / 2 + 4), steel));
          parts.push(box(18, 18, 45, s * (w / 2 - 60), 990, z * (d / 2 + 22), steel), box(120, 18, 18, s * (w / 2 - 110), 990, z * (d / 2 + 40), steel));
          parts.push(box(22, 22, 6, s * (w / 2 - 60), 900, z * (d / 2 + 10), steel));
        }
        return [swingLeaf(parts, -s * (w / 2), -s * (swing ?? 1) * open, hz), ...extra];
      }
      const black = handleMat(handle);
      // レバーハンドル（両面）
      for (const z of [1, -1]) parts.push(box(16, 16, 40, s * (w / 2 - 70), 950, z * (d / 2 + 20), black), box(130, 14, 14, s * (w / 2 - 120), 950, z * (d / 2 + 38), black));
      if (lock) parts.push(...displayLock(s * (w / 2 - 70), 820, d, black));
      return [swingLeaf(parts, -s * (w / 2), -s * (swing ?? 1) * open, hz), ...extra];
    },
  },
  {
    type: 'floor-hatch',
    label: '床下点検口（枠なし・フチネ）',
    hint: '床に置く（z は床の高さ）。蓋に「面材」で床と同じ素材を貼ると、周りの 3mm の目地だけが見える（城東テクノ フチネ SPF-FN6060 など）',
    defaults: { w: 600, d: 600, h: 2, color: '#8e8b87' },
    build: ({ w, d, h }, mat) => {
      const joint = new THREE.MeshStandardMaterial({ color: '#2b2b2c', roughness: 0.6 });
      const j = 3;
      return [
        box(w - 2 * j, h, d - 2 * j, 0, 0, 0, mat),
        box(w, 1, j, 0, 0, -d / 2 + j / 2, joint),
        box(w, 1, j, 0, 0, d / 2 - j / 2, joint),
        box(j, 1, d - 2 * j, -w / 2 + j / 2, 0, 0, joint),
        box(j, 1, d - 2 * j, w / 2 - j / 2, 0, 0, joint),
      ];
    },
  },
  {
    type: 'bifold-door',
    label: '折れ戸（クローゼット・両開き）',
    hint: '開口部の中心に置く（閉めた状態）。w は開口の幅で、左右の吊元から 2 枚ずつ折れて正面の側へ開く。取手なし（LIXIL ラフィスのクローゼットの折戸は手掛けのデザイン）。クリックした側だけ開く',
    defaults: { w: 1600, d: 30, h: 2390, color: '#cfccc5' },
    build: ({ w, d, h }, mat) => {
      const out: THREE.Object3D[] = [];
      const leaf = w / 4;
      const gap = 3;
      for (const s of [-1, 1] as const) {
        // 吊元（開口の端）の板。板は吊元から開口の真ん中へ向かう
        const g1 = new THREE.Group();
        g1.position.set(s * (w / 2), 0, 0);
        g1.add(box(leaf - gap, h - 10, d, -s * (leaf / 2), 5, 0, mat));
        // 先の板（折れる所が軸）。手掛けの細い溝
        const g2 = new THREE.Group();
        g2.position.set(-s * leaf, 0, 0);
        g2.add(box(leaf - gap, h - 10, d, -s * (leaf / 2), 5, 0, mat));
        g2.add(box(6, 400, 2, -s * (leaf - 20), 850, d / 2 + 1, black), box(6, 400, 2, -s * (leaf - 20), 850, -d / 2 - 1, black));
        g2.userData.foldInner = true;
        g1.add(g2);
        // 正面（+z）の側へ開く: 左（s = −1）は −、右（s = 1）は ＋ に回す
        g1.userData.door = { type: 'fold', angle: s * THREE.MathUtils.degToRad(80), t: 0, part: true };
        out.push(g1);
      }
      // 上のレール
      out.push(box(w, 20, 40, 0, h, 0, black));
      return out;
    },
  },
  {
    type: 'ecocute-tank',
    label: 'エコキュートの貯湯タンク（角型）',
    hint: '外の地面に置く（z は地面の高さ）。背面を外壁に付ける。370L の角型（幅 630・奥行 730・高さ 1810 くらい）。正面の下に配管カバー',
    defaults: { w: 630, d: 730, h: 1810, color: '#e9e8e3' },
    build: ({ w, d, h }, mat) => {
      const dark = new THREE.MeshStandardMaterial({ color: '#8d8f91', roughness: 0.6 });
      return [
        box(w - 20, 40, d - 20, 0, 0, 0, dark),
        roundBox(w, h - 40, d, 0, 40, 0, 20, mat),
        // 正面の下の配管カバーと銘板
        box(w - 80, 300, 10, 0, 60, d / 2 + 5, mat),
        box(160, 40, 2, 0, h - 300, d / 2 + 1, dark),
      ];
    },
  },
  {
    type: 'outdoor-unit',
    label: '室外機（エアコン・エコキュートのヒートポンプ）',
    hint: '外の地面に置く（z は地面の高さ）。背面を外壁に向ける。正面の右寄りに丸いファンの吹出し口',
    defaults: { w: 800, d: 300, h: 640, color: '#e9e8e3' },
    build: ({ w, d, h }, mat) => {
      const grille = new THREE.MeshStandardMaterial({ color: '#3a3b3d', roughness: 0.7 });
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.36, h * 0.36, 6, 32), grille);
      fan.rotation.x = Math.PI / 2;
      fan.position.set(-w * 0.16, 40 + (h - 40) / 2, d / 2 + 2);
      return [
        box(w - 60, 40, d - 40, 0, 0, 0, grille),
        box(w, h - 40, d, 0, 40, 0, mat),
        fan,
        // 右の側面の通風口（縦のスリット）
        box(6, h * 0.6, d * 0.7, w / 2 + 1, h * 0.25, 0, grille),
      ];
    },
  },
  {
    type: 'desk-monitor',
    label: 'ディスプレイ（スタンド付き・机に置く）',
    hint: '机の上に置き、「床からの高さ」を天板の高さに。w・h は画面の幅・高さ、d はスタンドの台の奥行き。正面（+z）が画面',
    defaults: { w: 715, d: 220, h: 420, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      const screen = new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 0.2, metalness: 0.1 });
      // 台・首・画面（下端は天板から 100）。画面は台の後ろ寄り
      const bottom = 100;
      const out = [box(Math.min(260, w * 0.4), 15, d, 0, 0, 0, mat), box(50, bottom + h / 2, 25, 0, 0, -d / 2 + 40, mat)];
      out.push(box(w, h, 20, 0, bottom, -d / 2 + 62, mat), box(w - 16, h - 16, 1, 0, bottom + 8, -d / 2 + 72.5, screen));
      for (const m of out) m.castShadow = true;
      return out;
    },
  },
  {
    type: 'monitor-arm',
    label: 'モニターアーム（机の奥にクランプ・ディスプレイ付き）',
    hint: '机（デスク）の奥の端に置き、「床からの高さ」を机の天板の高さに。w・h はディスプレイ 1 枚の幅・高さ、count はディスプレイの数（2 なら上下に並べるデュアルアーム）。d はポールからディスプレイの面までの手前への出。armX でディスプレイを左右へずらす（正面から見て右が +）',
    defaults: { w: 540, d: 260, h: 320, color: '#1c1c1d' },
    build: ({ w, d, h, count, armX }, mat) => {
      mat.roughness = 0.4;
      mat.metalness = 0.4;
      const n = Math.max(1, count ?? 1);
      const gap = 12;
      // ディスプレイの真ん中の高さ（天板から）: 1 枚なら 380、上下 2 枚ならその並びの真ん中が 400
      const mid = n === 1 ? 380 : 400;
      const total = n * h + (n - 1) * gap;
      const pole = mid + total / 2 - 60;
      const sx = armX ?? 0;
      const screen = new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 0.2, metalness: 0.1 });
      const out: THREE.Object3D[] = [box(70, 30, 90, 0, -30, 0, mat), box(60, 10, 60, 0, 0, 0, mat)];
      const p = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, pole, 16), mat);
      p.position.set(0, pole / 2, 0);
      out.push(p);
      for (let i = 0; i < n; i++) {
        const cy = mid + total / 2 - h / 2 - i * (h + gap);
        // ポールから前（手前）へ伸びる 2 本の腕と、ディスプレイの裏の取付板
        const ay = Math.min(cy, pole - 20);
        const reach = Math.hypot(sx, d - 30);
        const arm = box(24, 24, reach, 0, ay - 12, 0, mat);
        arm.geometry.translate(0, 0, reach / 2);
        arm.position.set(0, ay - 12 + 12, 0);
        arm.rotation.y = Math.atan2(sx, d - 30);
        out.push(arm);
        out.push(box(100, 100, 20, sx, cy - 50, d - 30, mat));
        // ディスプレイ（薄い板・前が画面）
        out.push(box(w, h, 18, sx, cy - h / 2, d - 11, mat), box(w - 16, h - 16, 1, sx, cy - h / 2 + 8, d - 1.5, screen));
      }
      for (const m of out) m.castShadow = true;
      return out;
    },
  },
  {
    type: 'mic-arm',
    label: 'マイクアーム（机の端にクランプ・マイク付き）',
    hint: '机の端に置き、「床からの高さ」を天板の高さに。正面（マイクが向く側）を座る人に向ける。d がマイクまでの手前への出、h がマイクの高さ（天板から）、armX でマイクを左右へずらす',
    defaults: { w: 60, d: 450, h: 380, color: '#1c1c1d' },
    build: ({ d, h, armX }, mat) => {
      mat.roughness = 0.45;
      mat.metalness = 0.3;
      const sx = armX ?? 250;
      const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 10), mat);
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        m.castShadow = true;
        return m;
      };
      // クランプ → 立ち上がり → 肘（高い所）→ マイク（手前へ下がる）
      const base = new THREE.Vector3(0, 40, 0);
      const elbow = new THREE.Vector3(sx * 0.4, h + 180, d * 0.35);
      const tip = new THREE.Vector3(sx, h + 40, d);
      const out: THREE.Object3D[] = [box(50, 40, 70, 0, -40, 0, mat), seg(base, elbow, 9), seg(base.clone().add(new THREE.Vector3(0, 0, 18)), elbow.clone().add(new THREE.Vector3(0, -20, 0)), 4), seg(elbow, tip, 9)];
      // マイク（ショックマウントに付いた筒・下向きに吊る）
      const mic = new THREE.Mesh(new THREE.CylinderGeometry(26, 24, 150, 20), mat);
      mic.position.set(sx, h - 50, d);
      mic.castShadow = true;
      const grill = new THREE.Mesh(new THREE.SphereGeometry(26, 16, 10), new THREE.MeshStandardMaterial({ color: '#3a3b3d', roughness: 0.5, metalness: 0.5 }));
      grill.position.set(sx, h - 125, d);
      out.push(mic, grill, seg(tip, new THREE.Vector3(sx, h + 25, d), 6));
      return out;
    },
  },
  {
    type: 'wall-bass',
    label: '壁掛けのベース（HERCULES GSP38WBK PLUS のハンガー付き）',
    hint: '背面を壁に向けて置く（中心は壁の面から 110 ＋ 厚みの半分）。z はボディの下端。h は全長、w はボディの幅、d はボディの厚み',
    defaults: { w: 340, d: 45, h: 1170, color: '#1d1d1f' },
    build: (f, mat) => hungInstrument(f, mat, 'bass'),
  },
  {
    type: 'wall-guitar',
    label: '壁掛けのギター（HERCULES GSP38WBK PLUS のハンガー付き）',
    hint: '背面を壁に向けて置く（中心は壁の面から 110 ＋ 厚みの半分）。z はボディの下端。h は全長、w はボディの幅、d はボディの厚み',
    defaults: { w: 330, d: 45, h: 990, color: '#e9e6df' },
    build: (f, mat) => hungInstrument(f, mat, 'guitar'),
  },
  {
    type: 'piano-bench',
    label: 'ピアノ椅子（背もたれなし・四角）',
    hint: '座面 幅 550・奥行 330・高さ 480 くらい。正面（座る人が向く側）をピアノに向ける',
    defaults: { w: 550, d: 330, h: 480, color: '#3b2620' },
    build: ({ w, d, h }, mat) => {
      const cushion = new THREE.MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.7 });
      const out: THREE.Object3D[] = [roundBox(w, 60, d, 0, h - 60, 0, 12, cushion), box(w - 20, 70, d - 20, 0, h - 130, 0, mat)];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(40, h - 130, 40, sx * (w / 2 - 35), 0, sz * (d / 2 - 35), mat));
      return out;
    },
  },
  {
    type: 'pet-cage',
    label: 'ペットのケージ（金網・多段・キャスター付き）',
    hint: '背面を壁に付ける。チンチラなどの背の高いケージ。中に棚板（count 枚）、下は引出しのトレー、キャスター付き',
    defaults: { w: 800, d: 500, h: 1200, color: '#1d1d1f' },
    build: ({ w, d, h, count, coverSides, coverColor }, mat) => {
      mat.metalness = 0.4;
      mat.roughness = 0.5;
      const tray = new THREE.MeshStandardMaterial({ color: '#2a2a2b', roughness: 0.6 });
      const board = new THREE.MeshStandardMaterial({ color: '#c9a77c', roughness: 0.7 });
      const base = 100;
      const out: THREE.Object3D[] = [box(w, 120, d, 0, base - 60, 0, tray)];
      // キャスター
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(25, 25, 20, 12), tray);
        c.rotation.z = Math.PI / 2;
        c.position.set(sx * (w / 2 - 40), 25, sz * (d / 2 - 40));
        out.push(c);
      }
      // 金網: 角の柱、上下の枠、縦の細い線（約 25 間隔）
      const top = h;
      const hh = top - base - 60;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(12, hh, 12, sx * (w / 2 - 6), base + 60, sz * (d / 2 - 6), mat));
      for (const y of [base + 60, top - 8, base + 60 + hh / 2]) {
        out.push(box(w, 8, 8, 0, y, d / 2 - 4, mat), box(w, 8, 8, 0, y, -d / 2 + 4, mat), box(8, 8, d, -w / 2 + 4, y, 0, mat), box(8, 8, d, w / 2 - 4, y, 0, mat));
      }
      const step = 25;
      for (let x = -w / 2 + step; x < w / 2 - 1; x += step) out.push(box(3, hh, 3, x, base + 60, d / 2 - 4, mat), box(3, hh, 3, x, base + 60, -d / 2 + 4, mat));
      for (let z = -d / 2 + step; z < d / 2 - 1; z += step) out.push(box(3, hh, 3, -w / 2 + 4, base + 60, z, mat), box(3, hh, 3, w / 2 - 4, base + 60, z, mat));
      // 天井の網と、中の棚板（左右交互）・正面の扉の枠
      out.push(box(w, 3, d, 0, top - 4, 0, mat));
      const n = count ?? 3;
      for (let i = 0; i < n; i++) {
        const y = base + 60 + ((i + 1) * hh) / (n + 1);
        out.push(box(w * 0.45, 18, d - 40, (i % 2 ? 1 : -1) * w * 0.25, y, 0, board));
      }
      out.push(box(w * 0.5, 8, 6, 0, base + 60 + hh * 0.7, d / 2, mat), box(w * 0.5, 8, 6, 0, base + 120, d / 2, mat));
      // 上から掛けた布（天井と、垂らした面。下は床から少し上まで、ゆるいひだ付き）
      if (coverSides?.length) {
        const cloth = new THREE.MeshStandardMaterial({ color: coverColor ?? '#b9b3a8', roughness: 0.95, side: THREE.DoubleSide });
        const o = 15;
        const drop = top - 60;
        out.push(box(w + 2 * o, 4, d + 2 * o, 0, top + 2, 0, cloth));
        const pleats = (len: number, along: 'x' | 'z', pos: number) => {
          const n = Math.max(3, Math.round(len / 120));
          for (let i = 0; i < n; i++) {
            const c = -len / 2 + (len * (i + 0.5)) / n;
            const off = i % 2 ? 6 : 0;
            out.push(along === 'x' ? box(len / n + 2, drop, 4, c, top - drop + 2, pos + Math.sign(pos) * off, cloth) : box(4, drop, len / n + 2, pos + Math.sign(pos) * off, top - drop + 2, c, cloth));
          }
        };
        if (coverSides.includes('back')) pleats(w + 2 * o, 'x', -d / 2 - o);
        if (coverSides.includes('left')) pleats(d + 2 * o, 'z', -w / 2 - o);
        if (coverSides.includes('right')) pleats(d + 2 * o, 'z', w / 2 + o);
      }
      return out;
    },
  },
  {
    type: 'rail-fan',
    label: 'ダクトレールに付けるファン（シーリングファン）',
    hint: 'ライティングレールの下に吊るす。「床からの高さ」はファンの下端（天井 − h）。w が羽根の直径、h がレールからの全体の高さ',
    defaults: { w: 500, d: 500, h: 175, color: '#1c1c1d' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.45;
      mat.metalness = 0.2;
      // 上からレールに差すプラグ、細いパイプ、モーターの丸い本体、4 枚の羽根
      const out: THREE.Object3D[] = [box(36, 30, 70, 0, h - 30, 0, mat)];
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h - 80, 10), mat);
      rod.position.y = 50 + (h - 80) / 2;
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(60, 70, 50, 20), mat);
      motor.position.y = 25;
      out.push(rod, motor);
      const r = w / 2;
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Group();
        const b = box(r - 55, 3, 80, 55 + (r - 55) / 2, 0, 0, mat);
        b.rotation.x = 0.18;
        blade.add(b);
        blade.position.y = 20;
        blade.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
        out.push(blade);
      }
      return out;
    },
  },
  {
    type: 'clear-mat',
    label: '透明の床のシート（傷防止のチェアマットなど）',
    hint: '床に敷く透明のシート。w・d が大きさ、h が厚み',
    defaults: { w: 1200, d: 900, h: 1.5, color: '#e9eef1' },
    build: ({ w, d, h, color }) => [box(w, Math.max(h, 1), d, 0, 0, 0, new THREE.MeshStandardMaterial({ color, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false }))],
  },
  {
    type: 'chinchilla',
    label: 'チンチラ',
    hint: '床や棚板の上に置く（z は足元の高さ）。正面が顔の向き。色はバイオレット（青みのある薄い紫がかった灰色・おなかは白）。体長（しっぽを除く）約 250',
    defaults: { w: 130, d: 300, h: 170, color: '#a7a1ad' },
    build: (_f, mat) => {
      mat.roughness = 0.95;
      const belly = new THREE.MeshStandardMaterial({ color: '#ecebef', roughness: 0.95 });
      const ear = new THREE.MeshStandardMaterial({ color: '#c8b6bc', roughness: 0.8 });
      const eye = new THREE.MeshStandardMaterial({ color: '#0d0d0e', roughness: 0.15 });
      const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material) => {
        const o = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), m);
        o.scale.set(sx, sy, sz);
        o.position.set(x, y, z);
        o.castShadow = true;
        return o;
      };
      const out: THREE.Object3D[] = [
        // 丸い体（後ろが太い）と、白いおなか
        ball(70, 0.95, 1.0, 1.35, 0, 75, -20, mat),
        ball(60, 0.85, 0.7, 1.1, 0, 45, 0, belly),
        // 頭・ほお・鼻・目
        ball(52, 1.0, 0.95, 1.0, 0, 115, 70, mat),
        ball(28, 1.0, 0.9, 1.0, 0, 100, 105, belly),
        ball(5, 1, 1, 1, 0, 112, 120, ear),
        ball(10, 1, 1.1, 0.8, -25, 126, 111, eye),
        ball(10, 1, 1.1, 0.8, 25, 126, 111, eye),
      ];
      // 大きな丸い耳（少し外へ開く）
      for (const sx of [-1, 1]) {
        const e = ball(26, 1.0, 1.3, 0.35, sx * 30, 170, 55, ear);
        e.rotation.z = -sx * 0.35;
        out.push(e);
        // 前足・後ろ足
        out.push(ball(12, 1, 0.8, 1.2, sx * 22, 10, 55, belly), ball(18, 1, 0.7, 1.6, sx * 35, 10, -55, mat));
      }
      // ふさふさのしっぽ（後ろで上へ巻く）
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(22, 14, 130, 14), mat);
      tail.position.set(0, 60, -125);
      tail.rotation.x = -0.9;
      tail.castShadow = true;
      out.push(tail);
      return out;
    },
  },
  {
    type: 'floor-hatch-framed',
    label: '点検口（アルミ枠・床下／天井）',
    hint: '床に置く（z は床の高さ）。アルミの枠の中に床と同じ素材の蓋（「面材」で指定）。天井点検口は z を天井の高さ − h にして、蓋に天井のクロスを貼る',
    defaults: { w: 600, d: 600, h: 2, color: '#8e8b87' },
    build: ({ w, d, h }, mat) => {
      const frame = new THREE.MeshStandardMaterial({ color: '#a9abad', roughness: 0.35, metalness: 0.8 });
      const k = 15;
      return [
        box(w - 2 * k, h, d - 2 * k, 0, 0, 0, mat),
        box(w, h + 1, k, 0, 0, -d / 2 + k / 2, frame),
        box(w, h + 1, k, 0, 0, d / 2 - k / 2, frame),
        box(k, h + 1, d - 2 * k, -w / 2 + k / 2, 0, 0, frame),
        box(k, h + 1, d - 2 * k, w / 2 - k / 2, 0, 0, frame),
      ];
    },
  },
  {
    type: 'fire-roll-screen',
    label: '防火ロールスクリーン（三協アルミ FIRECUT-RS）',
    hint: '窓の室内側の壁に、窓を囲むように付ける（背面を壁に）。w・h は枠の外の大きさ、z は枠の下端。上にスクリーンを巻き込むケース、左右にガイドレール、下に受け。色（color）は枠の色: シャンパングレイ UC・ブラック KC・ホワイト WH・サンシルバー SLC。screen はスクリーン色（shut シャットホワイト 遮光率 99.9%・mesh メッシュホワイト 80.3%・frost フロストホワイト 69%）。クリックで下ろす・巻き上げる',
    defaults: { w: 910, d: 70, h: 2130, color: '#f2f2f0' },
    build: ({ w, d, h, screen }, mat) => {
      mat.roughness = 0.45;
      mat.metalness = 0.3;
      const head = 110;
      const rail = 40;
      const sill = 30;
      const kind = screen ?? 'frost';
      // シャットは光を通さない、メッシュ・フロストは少し透ける（フロストのほうが明るく透ける）
      const cloth = new THREE.MeshStandardMaterial({
        color: kind === 'shut' ? '#f4f4f2' : '#fbfbf9',
        roughness: 0.95,
        side: THREE.DoubleSide,
        transparent: kind !== 'shut',
        opacity: kind === 'shut' ? 1 : kind === 'mesh' ? 0.82 : 0.72,
        emissive: new THREE.Color(kind === 'shut' ? '#000000' : '#3a3a38'),
      });
      const out: THREE.Object3D[] = [
        // 上のケース、左右のガイドレール、下の受け
        box(w, head, d, 0, h - head, 0, mat),
        box(rail, h - head - sill, d, -w / 2 + rail / 2, sill, 0, mat),
        box(rail, h - head - sill, d, w / 2 - rail / 2, sill, 0, mat),
        box(w, sill, d, 0, 0, 0, mat),
      ];
      // スクリーン（ケースの下から下へ伸びる。巻き上げた状態から始める）
      const drop = h - head - sill - 20;
      const sc = new THREE.Group();
      sc.position.y = h - head;
      const c = box(w - 2 * rail + 10, drop, 2, 0, -drop, 0, cloth);
      sc.add(c);
      // 最初は下ろした（閉じた）状態。クリックで巻き上げる
      sc.userData.door = { type: 'roll', roll: 0.02, t: 1, open: true };
      // 下のバー（スクリーンと一緒に下りる）
      const bar = new THREE.Group();
      bar.add(box(w - 2 * rail + 6, 30, 16, 0, h - head - 30 - drop * 0.02, 0, mat));
      bar.position.y = -drop * 0.98;
      bar.userData.door = { type: 'slide', dy: -drop * 0.98, y0: 0, t: 1, open: true };
      // 窓の前の見えない板（巻き上げていても、窓をクリックすれば下ろせるように）
      const hit = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      out.push(sc, bar, box(w - 2 * rail, h - head - sill, 1, 0, sill, d / 2 - 6, hit));
      return out;
    },
  },
  {
    type: 'vertical-blind',
    label: '縦型ブラインド（バーチカルブラインド）',
    hint: '窓の上の壁に付ける（窓を覆う幅）。z は羽根の下端、h は羽根の下端から上のレールの上まで。クリックで羽根が回って開く・閉じる。色は羽根の色',
    defaults: { w: 700, d: 70, h: 2000, color: '#e9e7e1' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.85;
      mat.side = THREE.DoubleSide;
      const rail = new THREE.MeshStandardMaterial({ color: mat.color.clone().multiplyScalar(0.9), roughness: 0.5 });
      const over = mat.clone();
      over.polygonOffset = true;
      over.polygonOffsetFactor = -1;
      over.polygonOffsetUnits = -1;
      const out: THREE.Object3D[] = [box(w, 40, d, 0, h - 40, 0, rail)];
      // 羽根は幅 89、80 間隔で少し重なる。閉じた状態（窓と平行）から、クリックで 75° 回る
      const n = Math.max(2, Math.round((w - 20) / 80));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 10 + ((w - 20) * (i + 0.5)) / n;
        const g = new THREE.Group();
        g.position.set(x, 0, 0);
        // 厚みのない板にして、重なる所は 1 枚おきに描く順を変える（同じ面だとちらつき、前後にずらすと継ぎ目の線がちらつく）
        const slat = new THREE.Mesh(new THREE.PlaneGeometry(89, h - 50), i % 2 ? over : mat);
        slat.position.y = (h - 50) / 2;
        slat.castShadow = true;
        g.add(slat);
        g.userData.door = { type: 'swing', angle: THREE.MathUtils.degToRad(75), t: 0 };
        out.push(g);
      }
      return out;
    },
  },
  {
    type: 'roll-screen',
    label: 'ロールスクリーン',
    hint: '窓の上の壁に付ける（窓を覆う幅）。z は下ろしたときの生地の下端（窓の下端）、h は生地の下端から上のケースの上までの長さ。最初は下ろした状態で、クリックで巻き上げる・下ろす。色は生地の色',
    defaults: { w: 1700, d: 60, h: 600, color: '#4a4b4d' },
    build: ({ w, d, h }, mat) => {
      const caseMat = new THREE.MeshStandardMaterial({ color: mat.color.clone().multiplyScalar(0.85), roughness: 0.5 });
      const cloth = new THREE.MeshStandardMaterial({ color: mat.color, roughness: 0.95, side: THREE.DoubleSide });
      const drop = h - 70;
      const sc = new THREE.Group();
      sc.position.y = h - 70;
      sc.add(box(w - 30, drop, 2, 0, -drop, d / 2 - 10, cloth));
      // 最初は下ろした（閉じた）状態。クリックで巻き上げる
      sc.userData.door = { type: 'roll', roll: 0.03, t: 1, open: true };
      const bar = new THREE.Group();
      bar.add(box(w - 30, 18, 12, 0, h - 70 - drop * 0.03 - 18, d / 2 - 10, caseMat)); // ウエイトバー
      bar.position.y = -drop * 0.97;
      bar.userData.door = { type: 'slide', dy: -drop * 0.97, y0: 0, t: 1, open: true };
      return [box(w, 70, d, 0, h - 70, 0, caseMat), sc, bar, box(w - 30, drop, 1, 0, 0, d / 2 - 4, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))];
    },
  },
  {
    type: 'fridge',
    label: '冷蔵庫（5ドア）',
    hint: '背面を壁に付ける。上が右開きの冷蔵室、その下に製氷室と切替室（左右）、野菜室、冷凍室（東芝 ベジータ GR-V450GT は 幅600・奥行649・高さ1850、色はフロストグレージュ／フロストホワイト）',
    defaults: { w: 600, d: 649, h: 1850, color: '#6c6966' },
    build: ({ w, d, h, doorAngles }, mat) => {
      mat.metalness = 0.45;
      mat.roughness = 0.38;
      const body = mat.clone();
      body.color.offsetHSL(0, 0, -0.05);
      body.metalness = 0.2;
      body.roughness = 0.6;
      const dark = new THREE.MeshStandardMaterial({ color: '#1e1e1f', roughness: 0.7 });
      const fd = 28;
      const zf = d / 2 - fd / 2;
      const g = 3;
      const out: THREE.Object3D[] = [box(w, h - 30, d - fd, 0, 30, -fd / 2, body), box(w - 40, 30, 20, 0, 0, d / 2 - 40, dark)];
      // 扉の高さ（下から。公式の寸法図の側面から読んだ値）: 下段冷凍室 30〜483、製氷室（左）・上段冷凍室（右）483〜631、
      // 野菜室 631〜985（寸法図で引き出した段の上端が 985）、冷蔵室 985〜1850
      const cuts = [30, 483, 631, 985, h];
      const panel = (x: number, bw: number, y0: number, y1: number) => box(bw - g, y1 - y0 - g, fd, x, y0 + g / 2, zf, mat);
      const liner = new THREE.MeshStandardMaterial({ color: '#e9ecee', roughness: 0.5 });
      // 引出し: クリックでその段だけ前へ。野菜室は公式の寸法図（引き出したときの奥行 1,065 − 本体 652）で 413
      const drawer = (x: number, bw: number, y0: number, y1: number, pull: number) => {
        const gp = new THREE.Group();
        gp.add(panel(x, bw, y0, y1), box(bw - 40, 6, 3, x, y1 - 16, d / 2 + 1, dark));
        gp.add(...tray(bw - 50, y1 - y0 - 70, d - fd - 90, x, y0 + 30, d / 2 - fd, liner));
        gp.userData.door = { type: 'slide', dz: pull, z0: 0, t: 0, part: true };
        return gp;
      };
      out.push(drawer(0, w, cuts[0], cuts[1], 413), drawer(-w / 4, w / 2, cuts[1], cuts[2], 350), drawer(w / 4, w / 2, cuts[1], cuts[2], 350), drawer(0, w, cuts[2], cuts[3], 413));
      // 冷蔵室の中（扉を開けると見える）: 白い内箱・棚・明かり
      out.push(box(w - 50, cuts[4] - cuts[3] - 80, 4, 0, cuts[3] + 40, d / 2 - fd + 2, liner));
      for (const y of [1250, 1480, 1680]) out.push(box(w - 60, 6, d - fd - 120, 0, y, -fd / 2 - 40, new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: 0.1, transparent: true, opacity: 0.5 })));
      // 冷蔵室の扉（右開き = 吊元は右の前の角）。公式の寸法図では約 128° まで開く（扉を開いたときの奥行 1,213）。
      // 右に壁があるなどで開く角度が違うときは doorAngles[0]（度）
      const door = new THREE.Group();
      door.position.set(w / 2, 0, d / 2);
      for (const p of [
        panel(0, w, cuts[3], cuts[4]),
        // 取手は冷蔵室の左端の縦の溝、タッチ操作部
        box(6, 500, 3, -w / 2 + 14, cuts[3] + 250, d / 2 + 1, dark),
        box(60, 14, 2, w / 2 - 70, cuts[3] + 420, d / 2 + 1, glow('#cfe6ff', 0.3)),
      ]) {
        p.position.x -= w / 2;
        p.position.z -= d / 2;
        door.add(p);
      }
      door.userData.door = { type: 'swing', angle: THREE.MathUtils.degToRad(doorAngles?.[0] ?? 128), t: 0, part: true };
      out.push(door);
      return out;
    },
  },
  {
    type: 'pc-desk-lexia',
    label: 'パソコンデスク（引出し 2 杯・木目の天板＋黒いスチール脚）',
    hint: 'YM WORLD レクシア 00-146（幅 900・奥行 450・高さ 720）。正面が座る側。天板の下に引出し（左が小・右が大）、脚は黒い角パイプで、横と背面に補強のバー',
    defaults: { w: 900, d: 450, h: 720, color: '#5b3f2e' },
    build: ({ w, d, h }, mat) => {
      const top = 25;
      const steel = new THREE.MeshStandardMaterial({ color: '#1b1b1c', roughness: 0.55, metalness: 0.4 });
      const p = 25;
      const out: THREE.Object3D[] = [box(w, top, d, 0, h - top, 0, mat)];
      // 天板の下の引出し（幕板と一体の箱）。正面に引出しの目地
      const dh = 110;
      out.push(box(w - 2 * p - 10, dh, d - 30, 0, h - top - dh, 0, mat));
      const split = -w / 2 + p + (w - 2 * p) * 0.36;
      out.push(box(4, dh - 10, 2, split, h - top - dh + 5, (d - 30) / 2 + 1, steel));
      for (const [x0, x1] of [[-w / 2 + p + 5, split], [split, w / 2 - p - 5]]) out.push(box(80, 8, 6, (x0 + x1) / 2, h - top - 35, (d - 30) / 2 + 3, steel));
      // 脚（4 本の角パイプ）と、両横の下のバー・背面の X の補強
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) out.push(box(p, h - top, p, sx * (w / 2 - p / 2), 0, sz * (d / 2 - p / 2), steel));
        out.push(box(p, 20, d - 2 * p, sx * (w / 2 - p / 2), 120, 0, steel));
      }
      out.push(rod([-w / 2 + p, 120, -d / 2 + 12], [w / 2 - p, h - top - dh, -d / 2 + 12], 14, steel), rod([w / 2 - p, 120, -d / 2 + 12], [-w / 2 + p, h - top - dh, -d / 2 + 12], 14, steel));
      return out;
    },
  },
  {
    type: 'office-chair-mesh',
    label: 'オフィスチェア（メッシュ・肘なし・キャスター）',
    hint: '楽天 singlelife 19-001（幅 550・奥行 585・高さ 870〜980）。正面（座る人が向く側）を机に向ける',
    defaults: { w: 550, d: 585, h: 930, color: '#1d1d1f' },
    build: ({ w, d, h }, mat) => {
      const seat = 450;
      const out: THREE.Object3D[] = [...starBase(w / 2, 60), box(50, seat - 120, 50, 0, 90, 0, black)];
      out.push(roundBox(w - 80, 70, d - 120, 0, seat - 70, 20, 30, mat));
      // 背もたれ（メッシュ。少し後ろへ倒す）と、座面の後ろからの支柱
      const back = roundBox(w - 120, h - seat - 60, 25, 0, 0, 0, 40, mat);
      const bg = new THREE.Group();
      bg.add(back);
      bg.position.set(0, seat + 40, -d / 2 + 70);
      bg.rotation.x = -0.12;
      out.push(bg, box(40, 200, 25, 0, seat - 60, -d / 2 + 60, black));
      return out;
    },
  },
  {
    type: 'gaming-chair',
    label: 'ゲーミングチェア（AKRacing Pro-X V2）',
    hint: '座面幅 390・座面奥行 545・背もたれ高さ 950・全高 1270〜1340・アームレスト（床から 585〜725）。色はレッド（黒地に赤のサイド）。正面（座る人が向く側）を机に向ける',
    defaults: { w: 700, d: 700, h: 1300, color: '#b3121b' },
    build: ({ w, d, h }, mat) => {
      const pu = new THREE.MeshStandardMaterial({ color: '#151516', roughness: 0.5 });
      const seatTop = 480;
      const out: THREE.Object3D[] = [...starBase(w / 2 - 20, 70), box(55, seatTop - 200, 55, 0, 110, 0, black)];
      // 座面（真ん中は黒、両側の盛り上がりは赤）
      out.push(roundBox(390, 110, 545, 0, seatTop - 110, 20, 40, pu));
      for (const sx of [-1, 1]) out.push(roundBox(70, 150, 520, sx * 230, seatTop - 120, 20, 30, mat));
      // 背もたれ（全体を後ろへ少し倒す）: 真ん中は黒、両側の羽根と肩は赤。上に頭の当たる所の穴の黒
      const bh = 950;
      const bg = new THREE.Group();
      bg.add(roundBox(380, bh, 110, 0, 0, 0, 50, pu));
      for (const sx of [-1, 1]) {
        bg.add(roundBox(90, bh - 260, 150, sx * 225, 60, -10, 35, mat));
        bg.add(roundBox(110, 200, 120, sx * 170, bh - 230, 0, 40, mat));
      }
      bg.add(box(70, 120, 4, -110, bh - 210, 58, black), box(70, 120, 4, 110, bh - 210, 58, black));
      bg.position.set(0, seatTop - 60, -d / 2 + 120);
      bg.rotation.x = -0.18;
      out.push(bg);
      // 4D アームレスト（黒）。床から約 650
      for (const sx of [-1, 1]) {
        out.push(box(40, 220, 60, sx * 280, seatTop - 70, 30, black));
        out.push(roundBox(90, 30, 260, sx * 285, 650 - 30, 40, 12, pu));
      }
      void h;
      return out;
    },
  },
  {
    type: 'gaming-desk',
    label: 'ゲーミングデスク（Bauhutte BHD-1200M・昇降式）',
    hint: '幅 1200・奥行 600・高さ 510〜800（h で天板の高さ。BHD-1000M は幅 1000・高さ 590〜800）。黒い天板と、チェアの脚が入る形の脚（後ろ寄りの柱＋床の横バー）、天板の下の補強パイプ。正面が座る側',
    defaults: { w: 1200, d: 600, h: 720, color: '#1a1a1b' },
    build: ({ w, d, h }, mat) => {
      const steel = new THREE.MeshStandardMaterial({ color: '#141415', roughness: 0.55, metalness: 0.35 });
      const top = 25;
      const out: THREE.Object3D[] = [box(w, top, d, 0, h - top, 0, mat)];
      for (const sx of [-1, 1]) {
        const x = sx * (w / 2 - 70);
        // 柱（後ろ寄り。パンチングの板付き）、床の脚（前後に長い）、天板の下の受け
        out.push(box(70, h - top - 40, 50, x, 40, -d / 2 + 140, steel));
        out.push(box(60, 40, d - 40, x, 0, -10, steel));
        out.push(box(50, 30, d - 80, x, h - top - 30, 0, steel));
        out.push(box(4, 300, 120, x + sx * 37, 250, -d / 2 + 140, steel));
      }
      // 補強パイプ（後ろ）とハンギングバー
      out.push(box(w - 140, 30, 30, 0, h - top - 60, -d / 2 + 60, steel));
      return out;
    },
  },
  {
    type: 'side-rack',
    label: 'デスクサイドラック（Bauhutte BHS-700SM ラージ）',
    hint: '幅 704・奥行 360・高さ 1513。黒いスチールの枠に、パンチングの棚板（下・上段・天）と、デスクと同じ高さ（約 720）の木の天板。背板は取り外しできるスチール',
    defaults: { w: 704, d: 360, h: 1513, color: '#1a1a1b' },
    build: ({ w, d, h }, mat) => {
      const steel = new THREE.MeshStandardMaterial({ color: '#151516', roughness: 0.6, metalness: 0.35 });
      const p = 25;
      const out: THREE.Object3D[] = [];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(p, h, p, sx * (w / 2 - p / 2), 0, sz * (d / 2 - p / 2), steel));
      // パンチングの棚板（下・上段・天）と、デスクの高さの木の天板（MDF・黒）
      for (const y of [70, 1110, h - 20]) out.push(box(w - 2 * p, 20, d - 2 * p, 0, y, 0, steel));
      out.push(box(w - 2 * p, 25, d - 10, 0, 695, 5, mat));
      // 背板（下の段の後ろ）とコの字の落下防止バー
      out.push(box(w - 2 * p, 500, 3, 0, 120, -d / 2 + 4, steel), box(w - 2 * p, 15, 15, 0, 1110 + 120, d / 2 - 8, steel));
      return out;
    },
  },
  {
    type: 'cpu-stand-l',
    label: 'L 字デスク・PC スタンド（Bauhutte BHD-820H ラージ）',
    hint: '幅 390・奥行 820・高さ 570〜780（h で天板の高さ）。天板の下にパソコンを入れる所（幅 295）。左右はパンチングボード、下にキャスター。デスクの横に、奥行の向きをデスクと同じにして置く',
    defaults: { w: 390, d: 820, h: 700, color: '#1a1a1b' },
    build: ({ w, d, h }, mat) => {
      const steel = new THREE.MeshStandardMaterial({ color: '#151516', roughness: 0.6, metalness: 0.35 });
      const t = 18;
      const out: THREE.Object3D[] = [box(w, t, d, 0, h - t, 0, mat)];
      // 左右のパンチングボード（キャスターの上から天板の下まで）と底板・後ろの落下防止バー
      for (const sx of [-1, 1]) out.push(box(20, h - t - 60, d - 40, sx * (w / 2 - 25), 60, 0, steel));
      out.push(box(w - 70, 15, d - 40, 0, 60, 0, steel), box(w - 70, 15, 15, 0, 120, -d / 2 + 30, steel));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 40, 10), steel);
        c.rotation.z = Math.PI / 2;
        c.position.set(sx * (w / 2 - 35), 22, sz * (d / 2 - 50));
        out.push(c);
      }
      return out;
    },
  },
  {
    type: 'extension-desk',
    label: 'エクステンションデスク（Bauhutte BHC-1200H）',
    hint: '幅 1200・奥行 250・高さ 590〜800（h で天板の高さ）。天板の下にパンチングの棚（ケーブル・電源タップ）、中段と下段の棚。黒い脚',
    defaults: { w: 1200, d: 250, h: 700, color: '#1a1a1b' },
    build: ({ w, d, h }, mat) => {
      const steel = new THREE.MeshStandardMaterial({ color: '#151516', roughness: 0.6, metalness: 0.35 });
      const out: THREE.Object3D[] = [box(w, 20, d, 0, h - 20, 0, mat)];
      for (const sx of [-1, 1]) {
        out.push(box(30, h - 20, 30, sx * (w / 2 - 20), 0, -d / 2 + 20, steel), box(30, h - 20, 30, sx * (w / 2 - 20), 0, d / 2 - 20, steel));
        out.push(box(40, 25, d, sx * (w / 2 - 20), 0, 0, steel));
      }
      for (const y of [h - 110, Math.round(h / 2) - 20, 80]) out.push(box(w - 70, 15, d - 20, 0, y, 0, steel));
      return out;
    },
  },
  {
    type: 'trash-niche-storage',
    label: '壁面収納（壁埋め込み・ゴミ箱のニッチ付き）',
    hint: '正面を壁の仕上げ面にそろえて、壁の中に埋め込む。上は黒い扉付きの収納（棚板 3 枚、一番下の段の真ん中に逆さのティッシュ）、カウンターの高さ（800）に四角い投入口の棚、その下は薄型のゴミ箱を置くニッチ（奥と両側は TH34190）',
    defaults: { w: 550, d: 160, h: 2050, color: '#1f1f20' },
    build: ({ w, d, h, doorAngles }, mat) => {
      const counter = 800; // 洗面台のカウンターの上の面（AICA・2026-12-22 に 850 → 800）
      const cab = 1080;
      const lining = getMaterial('cross-th34190');
      const lined = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => {
        const m = box(bw, bh, bd, x, y, z, lining);
        boxUVsInMm(m.geometry as THREE.BoxGeometry);
        return m;
      };
      const steel = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.25, metalness: 0.9 });
      const out: THREE.Object3D[] = [
        // 下のニッチ（奥と両側を壁と同じ木目調に）
        lined(w, cab, 6, 0, 0, -d / 2 + 3),
        lined(6, cab, d, -w / 2 + 3, 0, 0),
        lined(6, cab, d, w / 2 - 3, 0, 0),
      ];
      // 投入口の棚（カウンターと同じ高さ）。四角い穴にステンレスの縁
      const hw = Math.min(320, w - 120);
      const hd = d - 50;
      const side = (w - hw) / 2;
      out.push(
        box(side, 20, d, -w / 2 + side / 2, counter - 20, 0, mat),
        box(side, 20, d, w / 2 - side / 2, counter - 20, 0, mat),
        box(hw, 20, (d - hd) / 2, 0, counter - 20, -d / 2 + (d - hd) / 4, mat),
        box(hw, 20, (d - hd) / 2, 0, counter - 20, d / 2 - (d - hd) / 4, mat),
        box(hw + 8, 3, 4, 0, counter, -hd / 2, steel),
        box(hw + 8, 3, 4, 0, counter, hd / 2, steel),
        box(4, 3, hd, -hw / 2, counter, 0, steel),
        box(4, 3, hd, hw / 2, counter, 0, steel),
      );
      // 薄型の四角いゴミ箱（投入口の真下）
      const bin = box(hw + 60, counter - 70, hd - 10, 0, 0, 0, new THREE.MeshStandardMaterial({ color: '#3c3d3f', roughness: 0.5 }));
      bin.userData.looseItem = true;
      out.push(bin);
      // 上の収納: 黒い箱に棚板 3 枚。扉は両開き（クリックで開く）
      const inner = d - 22;
      out.push(
        box(w, 20, d, 0, cab, 0, mat),
        box(20, h - cab, d, -w / 2 + 10, cab, 0, mat),
        box(20, h - cab, d, w / 2 - 10, cab, 0, mat),
        box(w, 20, d, 0, h - 20, 0, mat),
        box(w - 40, h - cab, 8, 0, cab, -d / 2 + 4, mat),
      );
      const bottom = 240;
      for (const y of [cab + bottom, cab + bottom + 245, cab + bottom + 490]) out.push(box(w - 40, 16, inner, 0, y, -11 + 2, mat));
      // 扉は両開き（左右 2 枚）。クリックで開く（開いた角度は doorAngles、省略時 105°）
      const dw = (w - 6) / 2;
      for (const side of [1, -1]) {
        const door = new THREE.Group();
        door.position.set(side * (w / 2 - 2), cab + 22, d / 2);
        const deg = (side === 1 ? doorAngles?.[1] : doorAngles?.[0]) ?? 105;
        door.userData.door = { type: 'swing', angle: side * THREE.MathUtils.degToRad(deg), t: 0 };
        door.add(box(dw, h - cab - 24, 20, -side * (dw / 2), 0, -10, mat), box(10, 120, 14, -side * (dw - 30), (h - cab) / 2 - 60, 6, black));
        out.push(door);
      }
      // 一番下の段の真ん中: 逆さに置いたティッシュの箱。底板の穴から 1 枚垂れて、下から引き出せる
      const white = new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.8 });
      const tx = 0;
      const tissue = [box(240, 60, 115, tx, cab + 20, -d / 2 + 8 + 70, white), box(190, 22, 16, tx, cab - 1, -d / 2 + 8 + 70, new THREE.MeshStandardMaterial({ color: '#0d0d0d' }))];
      const sheet = box(110, 80, 1, tx, cab - 80, -d / 2 + 8 + 74, white);
      sheet.rotation.x = 0.12;
      tissue.push(sheet);
      // ティッシュとゴミ箱は買って置く物（「家具を表示」で消える）
      for (const m of tissue) m.userData.looseItem = true;
      out.push(...tissue);
      return out;
    },
  },
  {
    type: 'shelf-unit',
    label: '造作棚（オープン）',
    hint: '背面を壁に付ける。側板と天板・地板の箱に、「棚板の枚数」だけ棚板が入る',
    defaults: { w: 900, d: 450, h: 1800, color: '#dcdad6' },
    build: ({ w, d, h, count }, mat) => {
      const n = Math.max(1, count ?? 4);
      const out: THREE.Object3D[] = [box(20, h, d, -w / 2 + 10, 0, 0, mat), box(20, h, d, w / 2 - 10, 0, 0, mat), box(w, 20, d, 0, h - 20, 0, mat), box(w, 60, d, 0, 0, 0, mat), box(w - 40, h, 8, 0, 0, -d / 2 + 4, mat)];
      for (let i = 1; i <= n; i++) out.push(box(w - 40, 20, d - 10, 0, 60 + ((h - 80) * i) / (n + 1), 5, mat));
      // 一番下に洗濯かご
      const basket = new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.4, metalness: 0.6, wireframe: true });
      for (const x of [-w / 4, w / 4]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(w / 6, w / 7, 300, 16, 4, true), basket);
        b.position.set(x, 60 + 150, 0);
        out.push(b);
      }
      return out;
    },
  },
  {
    type: 'iron-bar',
    label: 'アイアンバー（L字・タオル干し）',
    hint: '横の棒の長さが w、天井までの吊り下げが h。左端は壁に付き、右端を天井から吊る',
    defaults: { w: 600, d: 16, h: 450, color: '#1c1c1d' },
    build: ({ w, d, h, variant }) => {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, w, 12), black);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 0;
      // variant 'u': U 型（両端を天井から吊る室内物干し）
      if (variant === 'u') {
        const out: THREE.Object3D[] = [bar];
        for (const sx of [-1, 1]) {
          const drop = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, h, 12), black);
          drop.position.set((sx * w) / 2, h / 2, 0);
          out.push(drop, box(60, 6, 60, (sx * w) / 2, h - 6, 0, black));
        }
        for (const m of out) m.castShadow = true;
        return out;
      }
      const drop = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, h, 12), black);
      drop.position.set(w / 2, h / 2, 0);
      for (const m of [bar, drop]) m.castShadow = true;
      return [bar, drop, box(10, 60, 60, -w / 2, -30, 0, black), box(60, 6, 60, w / 2, h - 6, 0, black)];
    },
  },
  {
    type: 'aj-wall-lamp',
    label: 'ブラケットライト（AJ ウォールランプ型・斜めの円すいの傘）',
    hint: '壁付け。背面を壁に付ける。beaubelle チボリ bbw-009（W258×D165×H276、傘 直径 165×高さ 282、壁の丸い台座 直径 90）。「床からの高さ」は器具の下端。傘は下向きに斜めに付き、開いた口が下を向く。flip で傘の口を壁の側（真下のアートなど）へ向ける',
    defaults: { w: 258, d: 165, h: 276, color: '#1c1c1d' },
    build: ({ d, h, flip }, mat) => {
      mat.roughness = 0.4;
      mat.metalness = 0.3;
      mat.side = THREE.DoubleSide;
      // 傘の傾き。ふつうは口が下・手前（部屋の側）、flip は口が下・壁の側（壁の下のアートを照らす）
      const tilt = flip ? 0.3 : -0.6;
      // 壁の丸い台座
      const base = new THREE.Mesh(new THREE.CylinderGeometry(45, 45, 28, 32), mat);
      base.rotation.x = Math.PI / 2;
      base.position.set(0, h * 0.75, -d / 2 + 14);
      // 斜めの円すいの傘（細い方が上・台座側、太い口が下前）
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(22, 82, 282, 32, 1, true), mat);
      // 細い方を壁側の上に、太い口を下・手前（部屋の側）へ傾ける
      shade.rotation.x = tilt;
      shade.position.set(0, h * 0.5, flip ? 30 : 10);
      shade.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 4, 16), mat);
      cap.rotation.x = tilt;
      cap.position.set(0, h * 0.5 + Math.cos(tilt) * 141, (flip ? 30 : 10) + Math.sin(tilt) * 141);
      // 傘の中の電球
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(26, 12, 8), glow());
      bulb.position.set(0, h * 0.4, flip ? 20 : 30);
      return [base, shade, cap, bulb];
    },
    lights: ({ h, flip }) => (flip ? spot(0, h * 0.25, 30, [0, -1, -0.12], 40, 90, true) : spot(0, h * 0.25, 60, [0, -1, 0.55], 40, 90, true)),
  },
  {
    type: 'bracket-light',
    label: 'ブラケットライト',
    hint: '壁付け。背面（奥）を壁に付け、「床からの高さ」で取付高さを決める',
    defaults: { w: 200, d: 300, h: 300, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      const arm = box(20, 20, d, 0, h - 40, 0, mat);
      mat.side = THREE.DoubleSide;
      const shade = new THREE.Mesh(new THREE.ConeGeometry(w / 2, h * 0.6, 24, 1, true), mat);
      shade.position.set(0, h - h * 0.3, d / 2 - w / 2);
      shade.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(w * 0.18, 12, 8), glow());
      bulb.position.set(0, h * 0.42, d / 2 - w / 2);
      const plate = box(80, 120, 15, 0, h - 100, -d / 2 + 8, mat);
      return [arm, shade, bulb, plate];
    },
    lights: ({ d, h, w }) => spot(0, h * 0.4, d / 2 - w / 2, [0, -1, 0.15], 40, 100, true),
  },
  {
    type: 'wall-light',
    label: 'ウォールライト（上下配光）',
    hint: '壁付け。背面を壁に付け、「床からの高さ」で取付高さを決める',
    defaults: { w: 100, d: 100, h: 100, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => [box(w, h, d, 0, 0, 0, mat), box(w * 0.8, 4, d * 0.8, 0, h, 0, glow()), box(w * 0.8, 4, d * 0.8, 0, -4, 0, glow())],
    // 上下に約 90° の光（コイズミ arkia AB54807 などの壁面を照らすブラケット）
    // 光束の半分ずつを上下へ（省略時は 250lm くらいの小さなブラケット）
    lights: ({ h, lumen, beam, kelvin }) => {
      const b = beam ?? 90;
      const cd = candela((lumen ?? 250) / 2, b);
      const c = kelvinColor(kelvin);
      return [...spot(0, h + 10, 20, [0, 1, 0.12], cd, b, false, 8, c), ...spot(0, -10, 20, [0, -1, 0.12], cd, b, false, 8, c)];
    },
  },
  {
    type: 'sensor-bracket',
    label: '人感センサー付きブラケット（縦リブの角形）',
    hint: '壁付け。背面を壁に付ける。「床からの高さ」は器具の下端。縦のリブの黒い本体で、上下へ光り、下の真ん中にセンサー（オーデリック OG254865LCR は W143×H144×出 98）',
    defaults: { w: 143, d: 98, h: 144, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      const ribs = Array.from({ length: 11 }, (_, i) => box(w / 22, h, 3, (i - 5) * (w / 11), 0, d / 2 + 1.5, mat));
      const sensor = new THREE.Mesh(new THREE.SphereGeometry(13, 10, 6), new THREE.MeshStandardMaterial({ color: '#d8d8d4', roughness: 0.5 }));
      sensor.position.set(0, -2, d * 0.15);
      return [box(w, h, d, 0, 0, 0, mat), ...ribs, box(w * 0.86, 3, d * 0.8, 0, h, 0, glow()), box(w * 0.86, 3, d * 0.8, 0, -3, 0, glow()), sensor];
    },
    lights: ({ h, lumen, beam, kelvin }) => {
      const b = beam ?? 90;
      const cd = candela((lumen ?? 152) / 2, b);
      const col = kelvinColor(kelvin);
      return [...spot(0, h + 10, 20, [0, 1, 0.12], cd, b, false, 8, col), ...spot(0, -10, 20, [0, -1, 0.12], cd, b, false, 8, col)];
    },
  },
  {
    type: 'downlight',
    label: 'ダウンライト',
    hint: '天井付け。「床からの高さ」を天井高（2400 など）にする',
    defaults: { w: 100, d: 100, h: 20, color: '#f4f4f4' },
    build: ({ w }) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 6, 24), glow(WARM, 3));
      m.position.y = -4;
      return [m];
    },
    // 明るさは家具の lumen（製品の定格光束）と beam（広がり）から。省略時は一般的な 60W 相当（700lm・90°）。
    // 影は付けない（影を付ける光源ごとに GPU のテクスチャの枠を使い、線の光の分と合わせると上限 16 を超えて壁が描けなくなる）
    lights: ({ lumen, beam, kelvin }) => spot(0, -15, 0, [0, -1, 0], candela(lumen ?? 700, beam ?? 90), beam ?? 90, false, 8, kelvinColor(kelvin)),
  },
  {
    type: 'lighting-rail',
    label: 'ライティングレール（＋スポットライト）',
    hint: '天井付け。「床からの高さ」を天井（下がり天井ならその板の下面）の高さに。w がレールの長さ（向きは回転で）。count 個のスポットライトを等間隔に吊るす（黒い筒・下向き。0 ならレールだけ）。lumen・beam は 1 灯あたり',
    defaults: { w: 2000, d: 40, h: 20, color: '#1c1c1d' },
    build: ({ w, count, fixture }, mat) => {
      mat.roughness = 0.45;
      mat.metalness = 0.4;
      const n = Math.max(0, count ?? 3);
      const out: THREE.Object3D[] = [box(w, 20, 36, 0, -20, 0, mat)];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n;
        if (fixture === 'pendant') {
          // ペンダントライト: アダプターから 650 のコード、下に黒いドームの笠（直径 300）
          const first = out.length;
          out.push(box(30, 20, 30, x, -40, 0, mat), box(4, 650, 4, x, -690, 0, mat));
          mat.side = THREE.DoubleSide;
          const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2.2), mat);
          dome.position.set(x, -850, 0);
          dome.castShadow = true;
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(35, 16, 10), glow(WARM, 3));
          bulb.position.set(x, -800, 0);
          out.push(dome, bulb);
          // レールはワンダーハウス、器具は施主支給
          for (const o of out.slice(first)) o.userData.looseItem = true;
          continue;
        }
        if (fixture === 'bar') {
          // 横長のバーライト（EDISON SMART LINE LIGHT 800: 806×33×48.5）。レールの下にアダプターで吊り、下面が光る
          const parts = [box(30, 20, 30, x, -40, 0, mat), box(806, 48.5, 33, x, -100, 0, mat), box(790, 2, 24, x, -101, 0, glow(WARM, 2))];
          for (const o of parts) o.userData.looseItem = true;
          out.push(...parts);
          continue;
        }
        if (fixture === 'mini') {
          // 小さなスポットライト（EDISON SMART TREO ミニ: 直径 45・高さ 約 97）
          const can = new THREE.Mesh(new THREE.CylinderGeometry(22.5, 22.5, 75, 16), mat);
          can.position.set(x, -100, 0);
          const lens = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 3, 16), glow(WARM, 3));
          lens.position.set(x, -139, 0);
          const parts = [box(30, 20, 30, x, -40, 0, mat), box(8, 25, 8, x, -62, 0, mat), can, lens];
          for (const o of parts) o.userData.looseItem = true;
          out.push(...parts);
          continue;
        }
        if (fixture === 'e26') {
          // E26 電球の入る大きめの筒（直径 92・長さ 235。SenMeiGuang のダクトレール用スポットライト）。少し斜め下を向く
          const g = new THREE.Group();
          g.position.set(x, -60, 0);
          g.rotation.x = 0.35;
          const tube = new THREE.Mesh(new THREE.CylinderGeometry(46, 46, 235, 24, 1, true), mat);
          mat.side = THREE.DoubleSide;
          tube.position.y = -120;
          tube.castShadow = true;
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(46, 46, 4, 24), mat);
          cap.position.y = -2;
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(32, 16, 10), glow(WARM, 3));
          bulb.position.y = -200;
          g.add(tube, cap, bulb);
          const parts = [box(30, 20, 30, x, -40, 0, mat), box(10, 30, 10, x, -60, 0, mat), g];
          for (const o of parts) o.userData.looseItem = true;
          out.push(...parts);
          continue;
        }
        // アダプター・アーム・筒
        out.push(box(30, 20, 30, x, -40, 0, mat));
        out.push(box(10, 50, 10, x, -90, 0, mat));
        const can = new THREE.Mesh(new THREE.CylinderGeometry(32, 32, 130, 20), mat);
        can.position.set(x, -140, 0);
        can.castShadow = true;
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 4, 20), glow(WARM, 3));
        lens.position.set(x, -207, 0);
        out.push(can, lens);
      }
      return out;
    },
    lights: ({ w, count, lumen, beam, kelvin, fixture }) => {
      const n = Math.max(0, count ?? 3);
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n;
        if (fixture === 'pendant') out.push(...spot(x, -830, 0, [0, -1, 0], candela(lumen ?? 500, beam ?? 100), beam ?? 100, false, 8, kelvinColor(kelvin)));
        else if (fixture === 'bar') out.push(...spot(x, -105, 0, [0, -1, 0], candela(lumen ?? 2200, beam ?? 120), beam ?? 120, false, 8, kelvinColor(kelvin)));
        else if (fixture === 'mini') out.push(...spot(x, -142, 0, [0, -1, 0], candela(lumen ?? 480, beam ?? 40), beam ?? 40, false, 8, kelvinColor(kelvin)));
        else if (fixture === 'e26') out.push(...spot(x, -250, 70, [0, -1, 0.36], candela(lumen ?? 1080, Math.min(beam ?? 150, 120)), Math.min(beam ?? 150, 120), false, 8, kelvinColor(kelvin)));
        else out.push(...spot(x, -215, 0, [0, -1, 0], candela(lumen ?? 600, beam ?? 35), beam ?? 35, false, 8, kelvinColor(kelvin)));
      }
      return out;
    },
  },
  {
    type: 'ceiling-light',
    label: 'シーリングライト',
    hint: '天井付け。「床からの高さ」を天井高にする。施工会社の標準は DAIKO DCL-42121（丸い薄型・3,699lm・6 畳まで・調光調色）',
    defaults: { w: 560, d: 560, h: 90, color: '#f6f6f4' },
    build: ({ w, d, h }, mat) => {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2 - 20, h, 48), mat);
      body.position.y = -h / 2;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 - 22, w / 2 - 22, 4, 48), glow(WARM, 2));
      lens.position.y = -h - 2;
      // w と d が違えば楕円（STARIY の 90×50cm など）
      body.scale.z = lens.scale.z = d / w;
      return [body, lens];
    },
    // 部屋全体に広がる光（真下の光度は 全光束 / π くらい）。省略時は 6 畳用（3,700lm）
    lights: ({ h, lumen, kelvin }) => spot(0, -h - 10, 0, [0, -1, 0], ((lumen ?? 3700) / Math.PI) * CAL, 170, false, 8, kelvinColor(kelvin)),
  },
  {
    type: 'spot-light',
    label: 'スポットライト（壁付け・外）',
    hint: '壁付け。背面を壁に付け、「床からの高さ」で取付高さを決める。施工会社の標準は DAIKO DOL-4824YB（黒い筒形・300lm）',
    defaults: { w: 70, d: 150, h: 120, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, d - 30, 20), mat);
      can.rotation.x = Math.PI / 2 - 0.6;
      can.position.set(0, h / 2, 10);
      can.castShadow = true;
      return [box(60, 90, 20, 0, h / 2 - 45, -d / 2 + 10, mat), box(14, 14, 50, 0, h / 2 - 7, -d / 2 + 40, mat), can];
    },
    lights: ({ h, lumen, beam, kelvin }) => spot(0, h / 2 - 30, 40, [0, -1, 0.7], candela(lumen ?? 300, beam ?? 50), beam ?? 50, false, 8, kelvinColor(kelvin)),
  },
  {
    type: 'outlet',
    label: 'コンセント',
    hint: '壁付け。背面を壁に付け、「床からの高さ」でプレートの下端を決める（中心が FL+250 なら 190）。施工会社の標準のプレートはコスモワイド スクエア。名前に種類（2 口・アース付・専用・エアコン用・テレビなど）を書く',
    defaults: { w: 70, d: 8, h: 120, color: '#f7f7f5' },
    build: ({ w, d, h, count, lan, sideways, tv, inWall }, mat) => {
      if (inWall) return [];
      const slot = new THREE.MeshStandardMaterial({ color: '#4b4b4b', roughness: 0.6 });
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat)];
      // テレビ端子は丸い口。2 連（幅 120 以上）は右の列に LAN とテレビ端子、左の列にコンセント
      const wide = w >= 120;
      const sx = wide ? -w / 4 : 0;
      const coax = (x: number, y: number) => {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 3, 12), new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.6, roughness: 0.4 }));
        c.rotation.x = Math.PI / 2;
        c.position.set(x, y, d / 2 + 1);
        return c;
      };
      // 差し込み口（count 個、上下に並べる）。LAN 付きは上に詰めて、下に LAN のポート（四角い口）
      const n = count ?? 2;
      const low = (lan || tv) && !wide;
      const pitch = low ? 26 : 34;
      const top = low ? h - 30 : h / 2 + ((n - 1) / 2) * 34 - 9;
      for (let i = 0; i < n; i++) {
        const y = top - i * pitch;
        out.push(box(4, 12, 2, sx - 7, y, d / 2 + 1, slot), box(4, 12, 2, sx + 7, y, d / 2 + 1, slot));
      }
      if (wide) {
        if (lan) out.push(box(18, 16, 2, w / 4, h * 0.62, d / 2 + 1, slot));
        if (tv) out.push(coax(w / 4, h * 0.3));
      } else {
        if (lan) out.push(box(18, 16, 2, 0, 14, d / 2 + 1, slot));
        if (tv) out.push(coax(0, 22));
      }
      if (!sideways) return out;
      // 横向き: プレートの真ん中を中心に 90° 回す（差し込み口が左右に並ぶ）
      const inner = new THREE.Group();
      inner.add(...out);
      inner.position.y = -h / 2;
      const turn = new THREE.Group();
      turn.add(inner);
      turn.position.y = h / 2;
      turn.rotation.z = Math.PI / 2;
      return [turn];
    },
  },
  {
    type: 'floor-outlet',
    label: 'フロアコンセント（床・丸）',
    hint: '床に埋め込む丸いコンセント（Panasonic フロアコンラウンドなど）。w がプレートの直径。ふたを閉じた姿',
    defaults: { w: 110, d: 110, h: 4, color: '#8e8f91' },
    build: ({ w, h }, mat) => {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 24), mat);
      plate.position.y = h / 2;
      // ふたの合わせ目（細い溝）
      const slot = new THREE.MeshStandardMaterial({ color: '#3a3a3a', roughness: 0.7 });
      const lid = new THREE.Mesh(new THREE.RingGeometry(w * 0.34, w * 0.36, 24), slot);
      lid.rotation.x = -Math.PI / 2;
      lid.position.y = h + 0.5;
      return [plate, lid];
    },
  },
  {
    type: 'switch',
    label: 'スイッチ',
    hint: '壁付け。背面を壁に付け、「床からの高さ」でプレートの下端を決める（中心が FL+1200 なら 1140）。count はスイッチの数。施工会社の標準はコスモワイド スクエア（ネームなし・ホタルあり）',
    defaults: { w: 70, d: 8, h: 120, color: '#f7f7f5' },
    build: ({ w, d, h, count, sideways, sensor }, mat) => {
      const n = Math.max(1, count ?? 1);
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat)];
      // センサー付き（パナソニック かってにスイッチ 壁取付）: 上の半分に黒い半球のセンサー、下に手動のボタン
      const top = sensor ? h * 0.5 : 0;
      if (sensor) {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(w * 0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2a2b2d', roughness: 0.3 }));
        lens.rotation.x = Math.PI / 2;
        lens.position.set(0, h * 0.72, d / 2);
        out.push(lens);
      }
      const kh = (h - 24 - top) / n;
      const hotaru = glow('#7fd17f', 1.2);
      // ボタンは上から 0, 1, 2…（クリックしたボタンで回路を選ぶ）
      for (let i = 0; i < n; i++) {
        const y = 12 + (n - 1 - i) * kh;
        const key = box(w - 18, kh - 4, 4, 0, y + 2, d / 2 + 2, mat);
        key.userData.button = i;
        out.push(key, box(6, 3, 2, w / 2 - 18, y + kh / 2, d / 2 + 4, hotaru));
      }
      if (!sideways) return out;
      // 横向き: プレートの真ん中を中心に 90° 回す
      const inner = new THREE.Group();
      inner.add(...out);
      inner.position.y = -h / 2;
      const turn = new THREE.Group();
      turn.add(inner);
      turn.position.y = h / 2;
      turn.rotation.z = Math.PI / 2;
      return [turn];
    },
  },
  {
    type: 'remote-panel',
    label: 'リモコン・モニター（壁付け）',
    hint: '壁付け。インターホンの親機、給湯器のリモコン、換気（熱交換器）のリモコンなど。名前に種類を書く',
    defaults: { w: 120, d: 20, h: 120, color: '#f2f2f0' },
    build: ({ w, d, h }, mat) => [box(w, h, d, 0, 0, 0, mat), box(w - 24, h * 0.45, 2, 0, h * 0.45, d / 2 + 1, new THREE.MeshStandardMaterial({ color: '#202224', roughness: 0.3 }))],
  },
  {
    type: 'foot-light',
    label: 'フットライト（足元灯・壁埋込）',
    hint: '壁付け。横長のプレート（w が幅、h が高さ）の下半分が光り、床を照らす。「床からの高さ」はプレートの下端（Panasonic SLBJ71002 は 162×60）',
    defaults: { w: 162, d: 8, h: 60, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => [box(w, h, d, 0, 0, 0, mat), box(w - 30, h * 0.35, 2, 0, 6, d / 2 + 1, glow(WARM, 1.6))],
    // 足元を照らす弱い光（明るさセンサーで暗い時だけつく）
    lights: ({ d }) => spot(0, 10, d / 2 + 20, [0, -1, 1.2], 1.5, 60, false, 1.5),
  },
  {
    type: 'line-light',
    label: '間接照明（ライン）',
    hint: '幅の長さで光る。天井や壁際に置き、「床からの高さ」で取付高さを決める',
    defaults: { w: 1800, d: 60, h: 40, color: '#f4f4f4' },
    build: ({ w, d, h }) => [box(w, h, d, 0, 0, 0, glow(WARM, 2.5))],
    // テープライトは線の光にする（細長い面光源）。光る向きは下。「左右反転」で上向き（下がり天井の上に置いて天井を照らす）。
    // 縦に長いもの（縦ラインの間接照明）は正面へ光る
    lights: ({ w, d, h, flip }) => {
      const vertical = h > w * 3;
      const len = (vertical ? h : w) * MM_LIGHT;
      const thick = 0.05;
      // 1m あたり 20cd くらい（以前の点の光と同じくらいの明るさ）になる輝度
      const l = new THREE.RectAreaLight(WARM, 20 / thick, vertical ? thick : len, vertical ? len : thick);
      if (vertical) {
        l.position.set(0, h / 2, d / 2 + 5);
        l.rotation.y = Math.PI;
      } else {
        l.position.set(0, flip ? h + 5 : -5, 0);
        l.rotation.x = flip ? Math.PI / 2 : -Math.PI / 2;
      }
      l.userData.fixture = true;
      return [l];
    },
  },
  {
    type: 'pendant-light',
    label: 'ペンダントライト',
    hint: '「床からの高さ」はシェードの下端の高さ。h はコードを含む長さ',
    defaults: { w: 300, d: 300, h: 900, color: '#1c1c1d' },
    build: ({ w, h }, mat) => {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, h, 6), mat);
      cord.position.y = h / 2;
      mat.side = THREE.DoubleSide;
      const shade = new THREE.Mesh(new THREE.ConeGeometry(w / 2, w * 0.6, 32, 1, true), mat);
      shade.position.y = w * 0.3;
      shade.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(w * 0.15, 12, 8), glow());
      bulb.position.y = w * 0.15;
      return [cord, shade, bulb];
    },
    lights: ({ w }) => {
      const l = new THREE.PointLight(WARM, 20, 6, 2);
      l.position.set(0, w * 0.05, 0);
      l.userData.fixture = true;
      return [l];
    },
  },
  {
    type: 'art',
    label: 'アート・額縁',
    hint: '壁掛け。背面を壁に付け、「床からの高さ」で下端の高さを決める',
    defaults: { w: 600, d: 30, h: 800, color: '#111111' },
    build: ({ w, d, h, id }, mat) => {
      const frame = box(w, h, d, 0, 0, 0, mat);
      const art = new THREE.Mesh(new THREE.PlaneGeometry(w - 40, h - 40), new THREE.MeshStandardMaterial({ map: artTexture(id), roughness: 0.7 }));
      art.position.set(0, h / 2, d / 2 + 1);
      return [frame, art];
    },
  },
  {
    type: 'mirror',
    label: 'ミラー（鏡・ミラー扉）',
    hint: '背面を壁に付ける。ミラー扉なら高さを天井まで',
    defaults: { w: 800, d: 20, h: 2400, color: '#c8ccd0' },
    build: ({ w, d, h }, mat) => {
      const frame = box(w, h, d, 0, 0, 0, mat);
      // 周りが実際に映り込む鏡（解像度は控えめ）
      const mirror = mirrorSurface(new THREE.PlaneGeometry(w - 20, h - 20), {
        textureWidth: 512,
        textureHeight: Math.round((512 * h) / w),
        color: 0xb8bcc0,
        clipBias: 0.003,
      });
      mirror.position.set(0, h / 2, d / 2 + 1);
      // 断面表示で切れないので、俯瞰で壁を低く切るときは隠す
      mirror.userData.hideWhenCut = true;
      return [frame, mirror];
    },
  },
  {
    type: 'pitta-mirror',
    label: 'ピッタミラー（ミラタップ・LED なし）',
    hint: '背面を壁に付ける。幅 450〜2300 のオーダー（壁と壁の間なら壁の内のり −10）、高さ 600／800、厚み 40。正面から見たアルミのフレームは 1.5mm だけ、鏡はフレームより 1mm 前に出る。壁から浮いて見える形（裏は小さい）。色（color）はフレーム ホワイト／ブラック',
    defaults: { w: 1690, d: 40, h: 800, color: '#1f1f20' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      mat.metalness = 0.5;
      // 壁から浮いて見えるように、裏の取付部は一回り小さく奥まる
      const back = box(w - 120, h - 120, d - 20, 0, 60, -10, mat);
      // フレームの前面は鏡より 1mm 奥（同じ面に重なるとちらつく）
      const frame = box(w, h, d - 22, 0, 0, 10, mat);
      const mirror = mirrorSurface(new THREE.PlaneGeometry(w - 3, h - 3), {
        textureWidth: 512,
        textureHeight: Math.round((512 * h) / w),
        color: 0xc4c8ca,
        clipBias: 0.003,
      });
      mirror.position.set(0, h / 2, d / 2 + 0.5);
      mirror.userData.hideWhenCut = true;
      return [back, frame, mirror];
    },
  },
  {
    type: 'window-mirror',
    label: '窓枠風のウォールミラー（細い枠で 2×2 に区切った鏡）',
    hint: '壁掛け。背面を壁に付ける。w・h が外寸、「床からの高さ」で下端の高さ。マナベ家具 テュリス 70×65（幅 700・奥行 14・高さ 653、ミラー 3mm の飛散防止ガラス、枠と十字の桟、紐で 2 本のピンに掛ける）。色は枠の色',
    defaults: { w: 700, d: 14, h: 653, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.45;
      const fw = 28;
      const bar = 18;
      const out: THREE.Object3D[] = [];
      // 鏡（1 枚の鏡の前に枠と十字の桟）
      const mirror = mirrorSurface(new THREE.PlaneGeometry(w - 2 * fw + 4, h - 2 * fw + 4), { textureWidth: 512, textureHeight: 512, color: 0xb8bcc0, clipBias: 0.003 });
      mirror.position.set(0, h / 2, -d / 2 + 4);
      mirror.userData.hideWhenCut = true;
      out.push(mirror, box(w - 10, h - 10, 3, 0, 5, -d / 2 + 1.5, mat));
      out.push(box(w, fw, d, 0, 0, 0, mat), box(w, fw, d, 0, h - fw, 0, mat));
      out.push(box(fw, h - 2 * fw, d, -w / 2 + fw / 2, fw, 0, mat), box(fw, h - 2 * fw, d, w / 2 - fw / 2, fw, 0, mat));
      out.push(box(bar, h - 2 * fw, d - 2, 0, fw, 1, mat), box(w - 2 * fw, bar, d - 2, 0, h / 2 - bar / 2, 1, mat));
      return out;
    },
  },
  {
    type: 'round-mirror',
    label: '丸ミラー',
    hint: '壁掛け。w が直径。「床からの高さ」で下端の高さを決める',
    defaults: { w: 500, d: 20, h: 500, color: '#2a2a2a' },
    build: ({ w, d }, mat) => {
      const back = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, d, 48), mat);
      back.rotation.x = Math.PI / 2;
      back.position.set(0, w / 2, 0);
      const mirror = mirrorSurface(new THREE.CircleGeometry(w / 2 - 6, 48), { textureWidth: 512, textureHeight: 512, color: 0xb8bcc0, clipBias: 0.003 });
      mirror.position.set(0, w / 2, d / 2 + 1);
      mirror.userData.hideWhenCut = true;
      return [back, mirror];
    },
  },
  {
    type: 'halo-light',
    label: '丸ミラーの裏の間接照明（壁を丸く照らす）',
    hint: '丸ミラーの裏に置く光る輪。w がミラーの直径、d が壁からミラーまでの浮かせ（ミラーは壁から d だけ前に出す）。「床からの高さ」はミラーの下端と同じ',
    defaults: { w: 500, d: 30, h: 500, color: '#1c1c1d' },
    build: ({ w, d }, mat) => {
      // 壁から浮かせる黒い台座と、ミラーの縁の少し内側を回る光る輪（正面からはミラーに隠れる）
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 - 60, w / 2 - 60, d, 40), mat);
      base.rotation.x = Math.PI / 2;
      base.position.set(0, w / 2, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(w / 2 - 50, 5, 8, 64), glow(WARM, 3));
      ring.position.set(0, w / 2, 0);
      // 壁に映る光の輪（ミラーの縁から外へ 150 ほどぼやけて消える）。照明が消えているときは隠す
      const R = w / 2 + 150;
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      const r0 = (w / 2 - 40) / R;
      grad.addColorStop(0, 'rgba(255,196,120,0)');
      grad.addColorStop(r0, 'rgba(255,196,120,0.95)');
      grad.addColorStop(Math.min(0.99, (w / 2 + 25) / R), 'rgba(255,200,130,0.7)');
      grad.addColorStop(1, 'rgba(255,214,160,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      halo.position.set(0, w / 2, -d / 2 + 2);
      halo.userData.fixture = true;
      return [base, ring, halo];
    },
    // 壁とミラーのすき間から壁へ広がる光。ミラーの真ん中の後ろの点の光で、壁に丸い光の輪ができる
    lights: ({ w, d }) => {
      const l = new THREE.PointLight(WARM, 0.6, (w / 2 + 350) * MM_LIGHT, 2);
      l.position.set(0, w / 2, -d / 2 + 10);
      l.userData.fixture = true;
      return [l];
    },
  },
  {
    type: 'hanging-clothes',
    label: '掛けた服（ハンガーごと・数着の並び）',
    hint: 'ハンガーパイプに掛けた服。「床からの高さ」はパイプの中心の高さで、服はそこから下へ下がる。w は並べる長さ（パイプの向きが幅）、「数」は着数。種類（variant）: tops（シャツ・T シャツ）・slacks（スラックスハンガーのズボン）・dress（ワンピース）・coat（コート）・women（女性ものいろいろ）・men（男性ものいろいろ）',
    defaults: { w: 800, d: 450, h: 1000, color: '#8a8f96' },
    build: ({ w, count, variant }) => {
      const n = Math.max(1, count ?? 5);
      const kinds: Record<string, string[]> = {
        tops: ['shirt', 'tshirt', 'shirt', 'tshirt', 'shirt'],
        slacks: ['slacks'],
        dress: ['dress'],
        coat: ['coat'],
        women: ['dress', 'blouse', 'skirt', 'cardigan', 'dress'],
        men: ['shirt', 'jacket', 'shirt', 'jacket', 'tshirt'],
      };
      const list = kinds[variant ?? 'tops'] ?? kinds.tops;
      const colors: Record<string, string[]> = {
        shirt: ['#f2f2ef', '#a9bfd6', '#e9e4da', '#5f6f86', '#d8d8d4'],
        tshirt: ['#2b2c2e', '#e9e8e4', '#7a7f78', '#8b2f2f', '#2f4566'],
        slacks: ['#2c2e33', '#4a4a48', '#6d6457', '#1f2a3a', '#8a8378'],
        dress: ['#1f1f22', '#7a2e3a', '#c9b8a4', '#3b4e6b', '#e2dcd2'],
        coat: ['#3a3a3c', '#b49a78', '#1f2633'],
        blouse: ['#f3eee6', '#d9c4c8', '#e8e2f0'],
        skirt: ['#2b2d33', '#b8a58a', '#5a3d3a'],
        cardigan: ['#cdbfa9', '#8c9399', '#e7e0d3'],
        jacket: ['#2d3340', '#4b4b4b', '#6b5e4e'],
      };
      // 服の形（真横から見た外形 [奥行きの位置, 高さ]。高さ 0 がパイプ、下が負）と厚み
      const shapes: Record<string, { pts: [number, number][]; t: number }> = {
        shirt: { pts: [[-70, -70], [-215, -112], [-210, -840], [210, -840], [215, -112], [70, -70]], t: 34 },
        blouse: { pts: [[-70, -70], [-190, -108], [-185, -680], [185, -680], [190, -108], [70, -70]], t: 30 },
        tshirt: { pts: [[-80, -70], [-222, -108], [-240, -260], [-205, -272], [-200, -720], [200, -720], [205, -272], [240, -260], [222, -108], [80, -70]], t: 26 },
        dress: { pts: [[-60, -70], [-165, -100], [-150, -420], [-235, -1180], [235, -1180], [150, -420], [165, -100], [60, -70]], t: 30 },
        cardigan: { pts: [[-75, -70], [-225, -115], [-215, -760], [215, -760], [225, -115], [75, -70]], t: 42 },
        jacket: { pts: [[-85, -70], [-240, -112], [-232, -830], [232, -830], [240, -112], [85, -70]], t: 60 },
        coat: { pts: [[-90, -70], [-250, -118], [-245, -1130], [245, -1130], [250, -118], [90, -70]], t: 75 },
        // スラックスハンガーの横の棒に二つ折りで掛ける（棒の向きに幅、下へ垂れる）
        slacks: { pts: [[-150, -150], [150, -150], [158, -640], [-158, -640]], t: 36 },
        // スカートはクリップのハンガー（上が細い台形）
        skirt: { pts: [[-170, -120], [170, -120], [230, -720], [-230, -720]], t: 26 },
      };
      const hangerMat = new THREE.MeshStandardMaterial({ color: '#2a2a2b', roughness: 0.5, metalness: 0.3 });
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < n; i++) {
        const kind = list[i % list.length];
        const sh = shapes[kind];
        const palette = colors[kind];
        const cloth = new THREE.MeshStandardMaterial({ color: palette[(i * 2 + 1) % palette.length], roughness: 0.92 });
        const g = new THREE.Group();
        g.position.x = -w / 2 + (w * (i + 0.5)) / n;
        g.add(sideSheet(sh.pts, sh.t, cloth));
        if (kind === 'coat' || kind === 'jacket') {
          const half = kind === 'coat' ? 250 : 240;
          const len = kind === 'coat' ? 1060 : 760;
          const shade = cloth.clone();
          shade.color.multiplyScalar(0.72);
          // 袖（肩から下がる箱）と首まわり。細かい飾りは付けない（軽さ優先）
          for (const sz of [-1, 1]) {
            const sleeve = box(sh.t + 26, len * 0.58, 90, 6, -150 - len * 0.58, sz * (half - 50), cloth);
            g.add(sleeve);
          }
          g.add(box(sh.t + 20, 70, 190, 0, -165, 0, shade));
        }
        // ハンガー: パイプに掛けるフックと肩の三角（スラックス・スカートは横の棒）
        const hook = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 50, 8), nickel);
        hook.position.y = -25;
        g.add(hook);
        if (kind === 'slacks') {
          g.add(
            sideSheet([[-170, -60], [170, -60], [170, -72], [-170, -72]], 10, hangerMat),
            sideSheet([[-170, -140], [170, -140], [170, -152], [-170, -152]], 10, hangerMat),
            sideSheet([[-170, -60], [-160, -60], [-160, -152], [-170, -152]], 10, hangerMat),
            sideSheet([[160, -60], [170, -60], [170, -152], [160, -152]], 10, hangerMat),
          );
        } else if (kind === 'skirt') {
          g.add(sideSheet([[-190, -60], [190, -60], [190, -125], [-190, -125]], 10, hangerMat));
        } else {
          g.add(sideSheet([[0, -45], [-205, -100], [-205, -112], [0, -60], [205, -112], [205, -100]], 12, hangerMat));
        }
        // 少しずつ向きを揺らす（全部まっすぐだと作り物に見える）
        g.rotation.y = (((i * 37) % 7) - 3) * 0.02;
        out.push(g);
      }
      return out;
    },
  },
  {
    type: 'shoe-row',
    label: '靴の並び（棚の上など）',
    hint: '棚板の上などに、靴を左右 1 足ずつ並べる。「床からの高さ」は置く面の高さ、w は並べる長さ、d は奥行き（つま先が正面）、「数」は足数。スニーカー・革靴・パンプス・ローファーなどを順に混ぜる',
    defaults: { w: 900, d: 280, h: 130, color: '#333333' },
    build: ({ id, w, d, count }) => {
      const n = Math.max(1, count ?? 4);
      // 並びごとに違う靴から始める（家具の ID で決める）
      const seed = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
      const styles = [
        { upper: '#f1f0ec', sole: '#ffffff', h: 105, kind: 'sneaker' },
        { upper: '#1d1d1f', sole: '#2a2a2a', h: 90, kind: 'leather' },
        { upper: '#c9b39a', sole: '#3a2e25', h: 70, kind: 'pumps' },
        { upper: '#5b5f66', sole: '#e8e8e6', h: 110, kind: 'sneaker' },
        { upper: '#5a3a26', sole: '#2b1d14', h: 85, kind: 'leather' },
        { upper: '#1f2738', sole: '#e9e6e0', h: 100, kind: 'sneaker' },
        { upper: '#222222', sole: '#111111', h: 75, kind: 'pumps' },
        { upper: '#7a5a3c', sole: '#3a2a1c', h: 80, kind: 'loafer' },
      ];
      const len = Math.min(d - 20, 270);
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < n; i++) {
        const st = styles[(i * 5 + seed) % styles.length];
        const upper = new THREE.MeshStandardMaterial({ color: st.upper, roughness: st.kind === 'sneaker' ? 0.8 : 0.35 });
        const sole = new THREE.MeshStandardMaterial({ color: st.sole, roughness: 0.7 });
        const cx = -w / 2 + (w * (i + 0.5)) / n;
        for (const s of [-1, 1]) {
          const x = cx + s * 50;
          const sw = 88;
          // 底と甲の 2 つの箱だけ（軽さ優先）。パンプスは薄く、かかとを高く
          const soleH = st.kind === 'pumps' ? 10 : st.kind === 'sneaker' ? 26 : 16;
          out.push(box(sw, soleH, len, x, 0, 0, sole));
          if (st.kind === 'pumps') out.push(box(sw - 10, 34, len * 0.45, x, soleH, len * 0.25, upper), box(sw - 10, st.h - soleH, len * 0.25, x, soleH, -len * 0.35, upper));
          else out.push(box(sw - 6, st.h - soleH, len * 0.9, x, soleH, -len * 0.03, upper));
        }
      }
      return out;
    },
  },
  {
    type: 'hat',
    label: '帽子',
    hint: '棚の上などに置く。variant: fedora（中折れハット・つば付き）・cap（キャップ）・bucket（バケットハット）。w がつばを含む直径',
    defaults: { w: 320, d: 320, h: 130, color: '#3b3a37' },
    build: ({ w, h, variant }, mat) => {
      mat.roughness = 0.9;
      if (variant === 'cap') return capShape(Math.min(w, 200), h, mat);
      const band = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.6 });
      const bucket = variant === 'bucket';
      const brimR = w / 2;
      const crownR = bucket ? w * 0.33 : w * 0.3;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(bucket ? crownR * 1.25 : brimR, brimR, bucket ? 40 : 6, 32), mat);
      brim.position.y = bucket ? 20 : 3;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(crownR * 0.92, crownR, h - 10, 32), mat);
      crown.position.y = 6 + (h - 10) / 2;
      crown.castShadow = true;
      const out: THREE.Object3D[] = [brim, crown];
      if (!bucket) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(crownR + 1, crownR + 1, 22, 32), band);
        b.position.y = 17;
        out.push(b);
      }
      return out;
    },
  },
  {
    type: 'bag',
    label: 'バッグ',
    hint: '棚の上などに置く。variant: handbag（持ち手付きのハンドバッグ）・tote（トートバッグ）・backpack（リュック）・clutch（クラッチ）。w・d・h は本体の大きさ',
    defaults: { w: 300, d: 130, h: 220, color: '#5a3b2a' },
    build: ({ w, d, h, variant }, mat) => {
      mat.roughness = variant === 'tote' ? 0.9 : 0.4;
      const out: THREE.Object3D[] = [];
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(variant === 'backpack' ? 50 : 18, d / 2 - 1, h / 2 - 1)), mat);
      body.position.y = h / 2;
      body.castShadow = true;
      out.push(body);
      const strap = new THREE.MeshStandardMaterial({ color: variant === 'tote' ? mat.color.clone().multiplyScalar(0.7) : '#1c1c1c', roughness: 0.6 });
      if (variant === 'handbag' || variant === 'tote') {
        const r = variant === 'tote' ? w * 0.22 : w * 0.25;
        for (const z of variant === 'tote' ? [-d * 0.3, d * 0.3] : [0]) {
          const handle = new THREE.Mesh(new THREE.TorusGeometry(r, 6, 8, 24, Math.PI), strap);
          handle.position.set(0, h, z);
          out.push(handle);
        }
        if (variant === 'handbag') out.push(box(30, 18, 4, 0, h * 0.7, d / 2, nickel));
      } else if (variant === 'backpack-flat') {
        // 背中を下にして寝かせた大きなリュック（w が幅、d が長さ、h が厚み）。上にポケット、肩ひもは下
        const pocket = new THREE.Mesh(new RoundedBoxGeometry(w * 0.7, 50, d * 0.4, 3, 20), mat);
        pocket.position.set(0, h + 15, d * 0.18);
        const loop = new THREE.Mesh(new THREE.TorusGeometry(30, 5, 6, 16, Math.PI), strap);
        loop.rotation.x = -Math.PI / 2;
        loop.position.set(0, h * 0.6, -d / 2);
        out.push(pocket, loop, box(w * 0.9, 6, 20, 0, h, -d * 0.2, strap), box(w * 0.9, 6, 20, 0, h, d * 0.36, strap));
      } else if (variant === 'backpack') {
        const pocket = new THREE.Mesh(new RoundedBoxGeometry(w * 0.7, h * 0.4, 50, 3, 20), mat);
        pocket.position.set(0, h * 0.25, d / 2 + 15);
        const loop = new THREE.Mesh(new THREE.TorusGeometry(30, 5, 6, 16, Math.PI), strap);
        loop.position.set(0, h, -d * 0.2);
        out.push(pocket, loop);
        for (const s of [-1, 1]) out.push(box(50, h * 0.8, 10, s * w * 0.28, h * 0.1, -d / 2 - 5, strap));
      } else {
        out.push(box(w - 10, 4, 6, 0, h * 0.62, d / 2, nickel));
      }
      return out;
    },
  },
  {
    type: 'perfume-tray',
    label: '香水棚（ひな壇の台と香水の瓶）',
    hint: '棚の上などに置く。透明なひな壇（2 段）に香水の瓶を並べる。w・d が台の大きさ、「数」は瓶の数',
    defaults: { w: 400, d: 200, h: 220, color: '#e8e4dc' },
    build: ({ w, d, count }) => {
      const n = Math.max(1, count ?? 6);
      const acrylic = new THREE.MeshStandardMaterial({ color: '#f4f6f7', roughness: 0.1, transparent: true, opacity: 0.35 });
      const out: THREE.Object3D[] = [box(w, 10, d, 0, 0, 0, acrylic), box(w, 70, d / 2, 0, 10, -d / 4, acrylic)];
      const glass = ['#e9c98e', '#d9e4ef', '#f0d5dc', '#cfd9c6', '#efe7d6', '#c9b6d6', '#f3e1b6'];
      const caps = [nickel, black, new THREE.MeshStandardMaterial({ color: '#c8a45c', roughness: 0.3, metalness: 0.9 })];
      const back = Math.ceil(n / 2);
      for (let i = 0; i < n; i++) {
        const row = i < back ? 0 : 1;
        const k = row === 0 ? i : i - back;
        const m = row === 0 ? back : n - back;
        const x = -w / 2 + (w * (k + 0.5)) / m;
        const base = row === 0 ? 80 : 10;
        const z = row === 0 ? -d / 4 : d / 4;
        const bh = 70 + ((i * 29) % 4) * 15;
        const bw = 45 + ((i * 13) % 3) * 10;
        const bottle = new THREE.MeshStandardMaterial({ color: glass[i % glass.length], roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.75 });
        const b = i % 3 === 1 ? new THREE.Mesh(new THREE.CylinderGeometry(bw / 2, bw / 2, bh, 20), bottle) : new THREE.Mesh(new RoundedBoxGeometry(bw, bh, bw * 0.6, 2, 6), bottle);
        b.position.set(x, base + bh / 2, z);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(bw * 0.25, bw * 0.25, 22, 16), caps[i % caps.length]);
        cap.position.set(x, base + bh + 11, z);
        out.push(b, cap);
      }
      return out;
    },
  },
  {
    type: 'golf-bag',
    label: 'ゴルフバッグ（クラブ入り）',
    hint: '床に立てる。w が本体の直径、h はクラブのヘッドを含む高さ。正面にポケット、背面にストラップ',
    defaults: { w: 260, d: 260, h: 1250, color: '#1d1f24' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.5;
      const r = w / 2;
      const bodyH = h - 330;
      const trim = new THREE.MeshStandardMaterial({ color: '#e8e8e6', roughness: 0.5 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 0.92, bodyH, 28), mat);
      body.position.y = bodyH / 2;
      body.castShadow = true;
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.08, 90, 28), mat);
      cuff.position.y = bodyH - 45;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 40, 28), trim);
      ring.position.y = 20;
      const pocket = new THREE.Mesh(new RoundedBoxGeometry(r * 1.1, bodyH * 0.55, 60, 3, 20), mat);
      pocket.position.set(0, bodyH * 0.38, r * 0.9);
      const out: THREE.Object3D[] = [body, cuff, ring, pocket, box(r * 1.12, 20, 62, 0, bodyH * 0.6, r * 0.9, trim), box(50, bodyH * 0.6, 12, 0, bodyH * 0.25, -r - 6, black)];
      // クラブ: アイアンのシャフトとヘッド、ウッドのヘッドカバー
      const shaft = new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.25, metalness: 0.9 });
      const covers = ['#b8322c', '#f0efe9', '#26364f'];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const x = Math.cos(a) * r * 0.6;
        const z = Math.sin(a) * r * 0.6;
        const top = bodyH + 140 + (i % 3) * 40;
        const len = top - bodyH + 40;
        const s = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, len, 8), shaft);
        s.position.set(x, bodyH - 40 + len / 2, z);
        out.push(s);
        if (i < 3) {
          const c = new THREE.Mesh(new THREE.SphereGeometry(55, 16, 12), new THREE.MeshStandardMaterial({ color: covers[i], roughness: 0.85 }));
          c.scale.set(1, 1.3, 0.9);
          c.position.set(x, top + 40, z);
          out.push(c);
        } else {
          out.push(box(70, 45, 22, x, top, z, shaft));
        }
      }
      return out;
    },
  },
  {
    type: 'breaker-panel',
    label: '分電盤（住宅用）',
    hint: '壁付け。背面を壁に付け、「床からの高さ」で下端を決める。白いカバーの箱（住宅用分電盤は 幅 400〜600・高さ 350〜400・奥行き 100 くらい）',
    defaults: { w: 450, d: 100, h: 375, color: '#f1f1ee' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.5;
      const line = new THREE.MeshStandardMaterial({ color: '#c9c9c5', roughness: 0.6 });
      return [
        box(w, h, d, 0, 0, 0, mat),
        // カバーの合わせ目と、上ののぞき窓・取手
        box(w - 20, 2, 2, 0, h * 0.62, d / 2 + 1, line),
        box(w * 0.5, 30, 2, 0, h * 0.75, d / 2 + 1, new THREE.MeshStandardMaterial({ color: '#d9dcd9', roughness: 0.2 })),
        box(40, 12, 6, w / 2 - 40, h * 0.4, d / 2 + 3, line),
      ];
    },
  },
  {
    type: 'onu',
    label: '光回線終端装置（ONU）',
    hint: '棚の上に置く。縦置きの小さな箱（w が幅、d が奥行き、h が高さ）。光コンセントから光コードでつなぎ、LAN ケーブルでルーターへ',
    defaults: { w: 45, d: 160, h: 190, color: '#f4f4f2' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.45;
      const led = new THREE.MeshStandardMaterial({ color: '#7fd17f', emissive: '#4fd16f', emissiveIntensity: 1, roughness: 0.4 });
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat), box(w + 20, 8, d * 0.5, 0, 0, 0, mat)];
      for (let i = 0; i < 4; i++) out.push(box(3, 3, 2, w / 2 - 10, h * 0.85 - i * 10, d / 2 + 1, led));
      return out;
    },
  },
  {
    type: 'lan-outlet',
    label: 'LAN 端子（壁・モジュラージャック）',
    hint: '壁付け。count が口の数（2 口ずつ縦に並べ、4 口なら 2 連のプレート。幅 80 以下は 1 連で縦 1 列・3 口まで）。ルーターの近くに置く物は、ルーターから短い LAN ケーブルでつなぎ、壁内の LAN ケーブルで各部屋へ',
    defaults: { w: 140, d: 8, h: 120, color: '#f7f7f5' },
    build: ({ w, d, h, count }, mat) => {
      const jack = new THREE.MeshStandardMaterial({ color: '#3a3a3a', roughness: 0.6 });
      const n = Math.max(1, count ?? 4);
      const cols = Math.ceil(n / 2);
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat)];
      // 1 連のプレートは縦 1 列（3 口まで）
      if (w <= 80) {
        for (let i = 0; i < n; i++) out.push(box(16, 14, 2, 0, h / 2 - 7 + ((n - 1) / 2 - i) * 28, d / 2 + 1, jack));
        return out;
      }
      for (let i = 0; i < n; i++) {
        const cx = (Math.floor(i / 2) - (cols - 1) / 2) * (w / cols);
        out.push(box(16, 14, 2, cx, h / 2 + (i % 2 === 0 ? 14 : -28), d / 2 + 1, jack));
      }
      return out;
    },
  },
  {
    type: 'fiber-outlet',
    label: '光コンセント',
    hint: '壁付け。光回線の引き込み口（外から空配管で光ファイバーを通す）。ONU へ光コードでつなぐ',
    defaults: { w: 70, d: 12, h: 120, color: '#f7f7f5' },
    build: ({ w, d, h }, mat) => {
      const port = new THREE.MeshStandardMaterial({ color: '#2b5fa8', roughness: 0.5 });
      return [box(w, h, d, 0, 0, 0, mat), box(14, 10, 4, 0, h * 0.55, d / 2 + 2, port)];
    },
  },
  {
    type: 'cardboard-bundle',
    label: '段ボールの束（段ボールストッカーでまとめて壁に掛ける）',
    hint: '壁に掛ける。w・h は束の大きさ、d は厚み。上の真ん中に黒いストッカー（持ち手付き）と、壁のフック',
    defaults: { w: 600, d: 80, h: 450, color: '#b08d62' },
    build: ({ w, d, h }, mat) => {
      const tool = new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.6 });
      // 段ボールの束、黒いストッカー（170×110）、壁のフック
      return [box(w, h, d, 0, 0, 0, mat), box(170, 110, d + 8, 0, h - 90, 4, tool), box(30, 40, d / 2, 0, h + 20, -d / 4, tool)];
    },
  },
  {
    type: 'drawstring-bag',
    label: 'きんちゃく袋',
    hint: '棚などに置く。ふくらんだ袋と、口をしぼった所',
    defaults: { w: 300, d: 260, h: 230, color: '#1a1a1c' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.85;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), mat);
      body.scale.set(w, h * 0.78, d);
      body.position.y = h * 0.39;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.16, w * 0.09, h * 0.28, 10), mat);
      neck.position.y = h * 0.86;
      return [body, neck];
    },
  },
  {
    type: 'wifi-router',
    label: 'Wi-Fi ルーター',
    hint: '棚の上に置く。縦置きの本体（w が幅、d が奥行き、h が高さ）と、後ろに立つアンテナ',
    defaults: { w: 60, d: 180, h: 200, color: '#f2f2f0' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      const led = new THREE.MeshStandardMaterial({ color: '#7fd17f', emissive: '#4fd16f', emissiveIntensity: 1, roughness: 0.4 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(10, w / 2 - 1)), mat);
      body.position.y = h / 2;
      body.castShadow = true;
      const out: THREE.Object3D[] = [body, box(w + 30, 10, d * 0.6, 0, 0, 0, mat)];
      for (let i = 0; i < 3; i++) out.push(box(4, 4, 2, w / 2 - 12, h * 0.8 - i * 12, d / 2 + 1, led));
      for (const s of [-1, 1]) out.push(box(10, 150, 10, s * 15, h - 20, -d / 2 + 15, mat));
      return out;
    },
  },
  {
    type: 'wifi-ap',
    label: 'Wi-Fi 機器（AP）',
    hint: 'ニッチや棚の上に置く。w が幅、d が奥行き、h が高さの箱とランプ',
    defaults: { w: 180, d: 60, h: 190, color: '#f2f2f0' },
    build: ({ w, d, h }, mat) => [box(w, h, d, 0, 0, 0, mat), box(30, 4, 2, 0, h * 0.8, d / 2 + 1, glow('#7fd17f', 1.2))],
  },
  {
    type: 'network-hub',
    label: 'スイッチングハブ',
    hint: '棚の上に置く薄い箱。正面に LAN の口のランプ',
    defaults: { w: 200, d: 150, h: 40, color: '#2a2b2d' },
    build: ({ w, d, h }, mat) => [box(w, h, d, 0, 0, 0, mat), box(w * 0.6, 4, 2, 0, h * 0.6, d / 2 + 1, glow('#7fd17f', 1.2))],
  },
  {
    type: 'indoor-camera',
    label: '見守りカメラ（置き型・屋内）',
    hint: '台や窓枠の上に置く。正面（+z）がレンズ。丸い台と、首で少し上を向いた四角い本体',
    defaults: { w: 60, d: 60, h: 110, color: '#f2f2f0' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      const lens = new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.1, metalness: 0.3 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 12, 16), mat);
      base.position.y = 6;
      const head = new THREE.Group();
      head.add(box(w, h - 40, d * 0.8, 0, 0, 0, mat), box(w * 0.45, w * 0.45, 3, 0, (h - 40) / 2 - w * 0.22, d * 0.4 + 1, lens));
      head.position.y = 30;
      head.rotation.x = -0.08;
      return [base, box(14, 20, 14, 0, 12, 0, mat), head];
    },
  },
  {
    type: 'smart-speaker',
    label: 'スマートスピーカー（Google Home）',
    hint: '台の上に置く。下が布張りの円柱、上が白い本体（w が直径、h が高さ）',
    defaults: { w: 97, d: 97, h: 143, color: '#e9e7e3' },
    build: ({ w, h }, mat) => {
      const fabric = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h * 0.55, 16), new THREE.MeshStandardMaterial({ color: '#8d8f90', roughness: 0.95 }));
      fabric.position.y = h * 0.275;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h * 0.45, 16), mat);
      top.position.y = h * 0.775;
      return [fabric, top];
    },
  },
  {
    type: 'xmas-tree',
    label: 'ミニクリスマスツリー',
    hint: '床や台の上に置く。h が星を含む高さ、w が一番下の枝の直径。鉢・3 段の葉・オーナメント・小さな電球・てっぺんの星',
    defaults: { w: 380, d: 380, h: 600, color: '#2f5a3a' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.9;
      const potH = h * 0.16;
      const out: THREE.Object3D[] = [];
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.22, w * 0.18, potH, 20), new THREE.MeshStandardMaterial({ color: '#e8e2d6', roughness: 0.8 }));
      pot.position.y = potH / 2;
      out.push(pot);
      const treeH = h - potH - 50;
      for (let k = 0; k < 3; k++) {
        const ch = treeH * 0.45;
        const c = new THREE.Mesh(new THREE.ConeGeometry((w / 2) * (1 - k * 0.27), ch, 18), mat);
        c.position.y = potH + treeH * 0.05 + k * treeH * 0.27 + ch / 2;
        c.castShadow = true;
        out.push(c);
      }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(28), new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.3, metalness: 0.9 }));
      star.position.y = h - 28;
      star.rotation.z = Math.PI / 4;
      out.push(star);
      const balls = ['#b3262e', '#d4af37', '#e9e9ec', '#b3262e', '#2e5ea8'];
      const bulb = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffcf7a', emissiveIntensity: 1.5 });
      for (let i = 0; i < 18; i++) {
        const level = Math.floor(i / 6);
        const y = potH + treeH * (0.12 + level * 0.27 + ((i % 6) / 6) * 0.12);
        const rr = (w / 2) * (1 - (y - potH) / treeH) * 0.95;
        const a = i * 2.4;
        const m = i % 2 === 0 ? new THREE.MeshStandardMaterial({ color: balls[i % balls.length], roughness: 0.25, metalness: 0.5 }) : bulb;
        const s = new THREE.Mesh(new THREE.SphereGeometry(i % 2 === 0 ? 14 : 6, 10, 8), m);
        s.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
        out.push(s);
      }
      return out;
    },
  },
  {
    type: 'exercise-bike',
    label: 'エアロバイク（フィットネスバイク）',
    hint: '床に置く。正面（+z）がハンドルとモニターの側で、乗る人は正面を向く。w は脚の幅、d は前後の長さ、h はハンドルの高さ',
    defaults: { w: 500, d: 1000, h: 1300, color: '#2a2b2e' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      mat.metalness = 0.5;
      const grey = new THREE.MeshStandardMaterial({ color: '#9a9da1', roughness: 0.35, metalness: 0.6 });
      const pad = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.7 });
      // 管: 長さ len、中心 (x, y, z)。rx で前後に、rz で左右に傾ける
      const tube = (len: number, x: number, y: number, z: number, rx: number, rz = 0, r = 25, m: THREE.Material = mat) => {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), m);
        t.position.set(x, y, z);
        t.rotation.set(rx, 0, rz);
        t.castShadow = true;
        return t;
      };
      // 2 点 (y, z) の間をつなぐ管（真ん中の x = 0 の面の中）
      const strut = (y0: number, z0: number, y1: number, z1: number, r = 25) => tube(Math.hypot(y1 - y0, z1 - z0), 0, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(z1 - z0, y1 - y0), 0, r);
      const out: THREE.Object3D[] = [];
      // 前後の脚（横向きの管）
      for (const z of [d / 2 - 60, -d / 2 + 60]) out.push(tube(w, 0, 30, z, 0, Math.PI / 2, 30));
      // 本体の背骨（後ろの脚から前の脚へ）とはずみ車のカバー
      out.push(tube(d - 120, 0, 120, 0, Math.PI / 2, 0, 35));
      const fly = new THREE.Mesh(new THREE.CylinderGeometry(230, 230, 90, 32), grey);
      fly.rotation.z = Math.PI / 2;
      fly.position.set(0, 330, d * 0.18);
      out.push(fly);
      // サドル（後ろ寄り）
      const seatZ = -d * 0.22;
      out.push(strut(120, -d * 0.1, h * 0.58, seatZ - 20, 22));
      const seat = new THREE.Mesh(new RoundedBoxGeometry(180, 60, 270, 3, 25), pad);
      seat.position.set(0, h * 0.58, seatZ - 40);
      out.push(seat);
      // ハンドルの柱・ハンドル・モニター（前寄り）
      out.push(strut(120, d * 0.34, h - 40, d * 0.2, 25));
      out.push(tube(460, 0, h - 40, d * 0.2, 0, Math.PI / 2, 16, pad));
      const mon = box(200, 120, 40, 0, h - 10, d * 0.24, pad);
      mon.rotation.x = -0.6;
      out.push(mon);
      // ペダル
      for (const s of [-1, 1]) out.push(box(110, 20, 60, s * 120, 280 + s * 60, d * 0.05, pad), tube(170, s * 80, 330, d * 0.08, 0, 0.6 * s, 12, grey));
      return out;
    },
  },
  {
    type: 'toothbrush-sterilizer',
    label: '歯ブラシ除菌器（壁付け）',
    hint: '背面を壁に付ける（両面テープで貼る）。「床からの高さ」は歯ブラシの柄の下端。w・d・h は本体の大きさ（Iseebiz XDQ-0010 は 幅 183・奥行き 58・高さ 80）で、歯ブラシは本体の下から差し込み、柄が下へ 130 出る。「数」は歯ブラシの本数',
    defaults: { w: 183, d: 58, h: 80, color: '#1b1b1c' },
    build: ({ w, d, h, count }, mat) => {
      mat.roughness = 0.35;
      const hang = 130;
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 8), mat);
      body.position.set(0, hang + h / 2, 0);
      body.castShadow = true;
      // 正面の時刻の表示と、UV の窓（下の差し込み口のあたり）
      const screen = new THREE.MeshStandardMaterial({ color: '#0c0c0c', emissive: '#e9f2ff', emissiveIntensity: 0.25, roughness: 0.2 });
      const out: THREE.Object3D[] = [body, box(56, 18, 2, w / 2 - 45, hang + h - 34, d / 2, screen), box(w - 20, 6, d - 10, 0, hang - 6, 0, mat)];
      const brushColors = ['#f2f2f0', '#7fb3d5', '#f4b6c2', '#b8d8a8', '#f7d488'];
      const n = Math.max(1, count ?? 5);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 25 + ((w - 50) * i) / Math.max(1, n - 1);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(6, 5, hang, 10), new THREE.MeshStandardMaterial({ color: brushColors[i % brushColors.length], roughness: 0.4 }));
        m.position.set(x, hang / 2, 5);
        out.push(m);
      }
      return out;
    },
  },
  {
    type: 'microwave',
    label: '電子レンジ',
    hint: '台の上に置く。正面（+z）に扉（左の大きな窓）と右の操作部。w・d・h は本体の外寸',
    defaults: { w: 480, d: 390, h: 300, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.35;
      const glass = new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 0.08, metalness: 0.3 });
      const panel = new THREE.MeshStandardMaterial({ color: '#2a2b2d', roughness: 0.4 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h - 10, d, 3, 10), mat);
      body.position.y = 10 + (h - 10) / 2;
      body.castShadow = true;
      const out: THREE.Object3D[] = [body];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(30, 10, 30, sx * (w / 2 - 40), 0, sz * (d / 2 - 40), panel));
      const pw = w * 0.24;
      out.push(box(w - pw - 40, h - 70, 4, -pw / 2 - 5, 35, d / 2 + 1, glass));
      out.push(box(pw - 20, h - 70, 4, w / 2 - pw / 2 - 10, 35, d / 2 + 1, panel));
      // 操作部の表示とダイヤル
      out.push(box(pw - 50, 22, 2, w / 2 - pw / 2 - 10, h - 80, d / 2 + 3, new THREE.MeshStandardMaterial({ color: '#0c0c0c', emissive: '#9fd0ff', emissiveIntensity: 0.3 })));
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 14, 24), panel);
      dial.rotation.x = Math.PI / 2;
      dial.position.set(w / 2 - pw / 2 - 10, h * 0.42, d / 2 + 8);
      out.push(dial);
      return out;
    },
  },
  {
    type: 'rice-cooker',
    label: '炊飯器',
    hint: '台の上に置く。角の丸い本体と少し丸いふた、正面に操作パネル、上に持ち手。w・d・h は本体の外寸',
    defaults: { w: 250, d: 320, h: 210, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.3;
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h * 0.8, d, 4, Math.min(60, w / 2 - 1)), mat);
      body.position.y = (h * 0.8) / 2;
      body.castShadow = true;
      const lid = new THREE.Mesh(new RoundedBoxGeometry(w - 10, h * 0.22, d - 10, 4, Math.min(55, w / 2 - 6, (h * 0.22) / 2 - 1)), mat);
      lid.position.y = h * 0.8 + (h * 0.22) / 2 - 8;
      const panel = box(w * 0.5, h * 0.18, 4, 0, h * 0.45, d / 2 + 1, new THREE.MeshStandardMaterial({ color: '#0d0d0e', emissive: '#ffb347', emissiveIntensity: 0.03, roughness: 0.15 }));
      const handle = new THREE.Mesh(new THREE.TorusGeometry(w * 0.3, 7, 8, 24, Math.PI), new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.4 }));
      handle.rotation.y = Math.PI / 2;
      handle.rotation.z = 0;
      handle.scale.set(1, 0.25, 1);
      handle.position.set(0, h - 2, 0);
      return [body, lid, panel, handle];
    },
  },
  {
    type: 'electric-kettle',
    label: '電気ケトル（細い注ぎ口）',
    hint: '台の上に置く。丸い電源ベースの上に、細い注ぎ口（+x）と持ち手（−x）の付いた本体。w は注ぎ口と持ち手を含む幅、d はベースの奥行き、h はベースを含む高さ（BALMUDA The Pot は 269×142×194）',
    defaults: { w: 269, d: 142, h: 194, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.35;
      const baseH = 24;
      const r = Math.min(d / 2 - 6, 64);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, baseH, 32), mat);
      base.position.y = baseH / 2;
      const bodyH = h - baseH - 26;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, bodyH, 32), mat);
      body.position.y = baseH + bodyH / 2;
      body.castShadow = true;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.9, 10, 32), mat);
      lid.position.y = baseH + bodyH + 5;
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(12, 14, 16, 16), mat);
      knob.position.y = baseH + bodyH + 18;
      // 細い注ぎ口: 本体の下の方から前（+x）へ斜めに上がる
      const spoutLen = Math.max(60, w / 2 - r + 20);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(5, 8, spoutLen, 12), mat);
      spout.rotation.z = -1.0;
      spout.position.set(r + Math.sin(1.0) * spoutLen * 0.5 - 12, baseH + bodyH * 0.35 + Math.cos(1.0) * spoutLen * 0.5, 0);
      // 持ち手（−x）: 上下 2 本の腕と縦の握り
      const handle: THREE.Object3D[] = [
        box(w / 2 - r, 14, 16, -(r + (w / 2 - r) / 2) + 4, baseH + bodyH * 0.8, 0, mat),
        box(w / 2 - r, 14, 16, -(r + (w / 2 - r) / 2) + 4, baseH + bodyH * 0.25, 0, mat),
        box(16, bodyH * 0.6, 16, -w / 2 + 8, baseH + bodyH * 0.25, 0, mat),
      ];
      return [base, body, lid, knob, spout, ...handle];
    },
  },
  {
    type: 'hat-box',
    label: '帽子収納ケース（布・前に透明の窓）',
    hint: '棚の上などに置く。黒い不織布の箱で、正面（+z）に透明の窓があり中のキャップが見える。w・d・h は箱の外寸（VAESIDA は 440×240×220）',
    defaults: { w: 440, d: 240, h: 220, color: '#1e1e20' },
    build: ({ id, w, d, h }, mat) => {
      mat.roughness = 0.95;
      const out: THREE.Object3D[] = [];
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 6), mat);
      body.position.y = h / 2;
      body.castShadow = true;
      out.push(body);
      // ふたの合わせ目と取っ手のタブ
      out.push(box(w + 2, 4, d + 2, 0, h - 30, 0, new THREE.MeshStandardMaterial({ color: '#111112', roughness: 0.9 })));
      out.push(box(70, 20, 6, 0, h * 0.45, d / 2 + 2, new THREE.MeshStandardMaterial({ color: '#111112', roughness: 0.9 })));
      // 正面の透明の窓と、中に重ねたキャップ
      const win = box(w - 60, h - 70, 2, 0, 20, d / 2 + 1, new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: 0.05, transparent: true, opacity: 0.25 }));
      out.push(win);
      const seed = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 3);
      for (let i = 0; i < 2; i++) {
        const g = new THREE.Group();
        g.add(...capShape(185, 105, new THREE.MeshStandardMaterial({ color: CAP_COLORS[(seed + i * 3) % CAP_COLORS.length], roughness: 0.9 })));
        // キャップは箱の右（+x）を正面に向け、前後に重ねる（1 階 WIC では箱の正面が西、キャップの正面が南）
        g.rotation.y = Math.PI / 2;
        g.position.set(-90 + i * 50, 25 + i * 10, 0);
        out.push(g);
      }
      return out;
    },
  },
  {
    type: 'cap-case',
    label: 'キャップケース（透明・マグネットの扉）',
    hint: '棚の上などに置く。透明なプラスチックの箱で、正面（+z）の扉はマグネットで閉まる。中にキャップが並ぶ。w・d・h は箱の外寸（SCAVATA は 343×267×188）。「数」で縦に積む数',
    defaults: { w: 343, d: 267, h: 188, color: '#e9eef1' },
    build: ({ id, w, d, h, count }) => {
      const clear = new THREE.MeshStandardMaterial({ color: '#e9eef1', roughness: 0.05, transparent: true, opacity: 0.22 });
      const edge = new THREE.MeshStandardMaterial({ color: '#f4f6f7', roughness: 0.2, transparent: true, opacity: 0.6 });
      const n = Math.max(1, count ?? 1);
      const seed = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 5);
      const out: THREE.Object3D[] = [];
      for (let k = 0; k < n; k++) {
        const y0 = k * h;
        // 箱の 6 面（薄い透明の板）と縁
        out.push(
          box(w, 3, d, 0, y0, 0, clear),
          box(w, 3, d, 0, y0 + h - 3, 0, clear),
          box(3, h, d, -w / 2 + 1.5, y0, 0, clear),
          box(3, h, d, w / 2 - 1.5, y0, 0, clear),
          box(w, h, 3, 0, y0, -d / 2 + 1.5, clear),
          box(w, h, 3, 0, y0, d / 2 - 1.5, clear),
        );
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(4, h, 4, sx * (w / 2 - 2), y0, sz * (d / 2 - 2), edge));
        // 扉のつまみ
        out.push(box(40, 8, 6, 0, y0 + h - 30, d / 2 + 3, edge));
        // 中のキャップ（つばを前に、2 つ並べて少し重ねる）
        // 大人のキャップを 1 つ（つばを前に）。後ろに重ねたもう 1 つの頭が少し見える
        for (let i = 0; i < 2; i++) {
          const g = new THREE.Group();
          g.add(...capShape(185, Math.min(110, h - 50), new THREE.MeshStandardMaterial({ color: CAP_COLORS[(seed + k * 2 + i) % CAP_COLORS.length], roughness: 0.9 })));
          // 箱の右（+x）を正面に向け、前後に重ねる（1 階 WIC では箱の正面が西、キャップの正面が南）
          g.rotation.y = Math.PI / 2;
          g.position.set(-60 + i * 30, y0 + 4 + i * 10, 0);
          out.push(g);
        }
      }
      return out;
    },
  },
  {
    type: 'shower-hook',
    label: 'シャワーフック（壁付け）',
    hint: '背面を壁に付ける。ハンドシャワーの柄を掛けるメッキの受け。「床からの高さ」は受けの下端',
    defaults: { w: 40, d: 60, h: 60, color: '#d6d8da' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.2;
      mat.metalness = 0.9;
      // 壁の座と、前へ出て上に開いた受け（U 字）
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 10, 20), mat);
      base.rotation.x = Math.PI / 2;
      base.position.set(0, h / 2, -d / 2 + 5);
      const arm = box(16, 16, d - 20, 0, h / 2 - 8, 0, mat);
      const cup = new THREE.Mesh(new THREE.TorusGeometry(16, 5, 8, 16, Math.PI), mat);
      cup.rotation.z = Math.PI;
      cup.position.set(0, h / 2, d / 2 - 14);
      return [base, arm, cup];
    },
  },
  {
    type: 'magnet-dispenser',
    label: 'マグネットディスペンサー（浴室の壁・下から出る）',
    hint: '背面を壁に付ける（マグネット）。w・d・h はボトルの大きさ、「数」は横に並べる本数（間は 20 あける）。下の前にポンプのレバー',
    defaults: { w: 80, d: 75, h: 210, color: '#1e1e1f' },
    build: ({ w, d, h, count }, mat) => {
      mat.roughness = 0.4;
      const n = Math.max(1, count ?? 1);
      const lever = new THREE.MeshStandardMaterial({ color: '#2c2c2d', roughness: 0.5 });
      const label = new THREE.MeshStandardMaterial({ color: '#d9d9d6', roughness: 0.6 });
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * (w + 20);
        const body = new THREE.Mesh(new RoundedBoxGeometry(w, h - 30, d, 3, 14), mat);
        body.position.set(x, 30 + (h - 30) / 2, 0);
        body.castShadow = true;
        out.push(body, box(w * 0.5, 10, 2, x, h * 0.62, d / 2, label));
        // 下のポンプ（横から押すレバーと、下向きの口）
        out.push(box(w * 0.7, 26, d * 0.8, x, 4, 0, lever), box(w * 0.8, 10, 18, x, 12, d / 2 + 6, lever));
      }
      return out;
    },
  },
  {
    type: 'racket-bag',
    label: 'ラケットバッグ（寝かせて置く）',
    hint: '棚の上などに寝かせて置く。ラケットの形のケース（丸い頭と細い柄）。w が長さ（頭が +x）、d が頭の幅、h が厚み。variant: tennis・badminton',
    defaults: { w: 760, d: 330, h: 130, color: '#1e1e20' },
    build: ({ w, d, h, variant }, mat) => {
      mat.roughness = 0.6;
      const headLen = variant === 'badminton' ? w * 0.42 : w * 0.55;
      const s = new THREE.Shape();
      const hw = d * 0.22;
      const hx = w / 2 - headLen / 2;
      // 柄（左）から頭（右の楕円）へ
      s.moveTo(-w / 2, -hw);
      s.lineTo(hx - headLen * 0.42, -hw);
      s.absellipse(hx, 0, headLen / 2, d / 2, Math.PI + 0.45, Math.PI - 0.45 + Math.PI * 2, false, 0);
      s.lineTo(hx - headLen * 0.42, hw);
      s.lineTo(-w / 2, hw);
      s.closePath();
      const bevel = Math.min(25, h / 3);
      const geo = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: false, curveSegments: 8 });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, bevel, 0);
      const body = new THREE.Mesh(geo, mat);
      body.castShadow = true;
      const accent = new THREE.MeshStandardMaterial({ color: variant === 'badminton' ? '#e9e8e4' : '#b8322c', roughness: 0.6 });
      // ファスナーの帯と、肩ひもの金具
      const zip = box(headLen * 0.9, 4, 10, hx, h - 2, 0, accent);
      return [body, zip, box(40, 12, 30, -w / 2 + 60, h - 4, 0, accent)];
    },
  },
  {
    type: 'baseball-glove',
    label: '野球のグローブ',
    hint: '棚の上などに置く（手のひらを上に寝かせた状態）。w が幅、d が長さ（指先が +z）、h が厚み',
    defaults: { w: 260, d: 300, h: 120, color: '#8a5a2b' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.55;
      const lace = new THREE.MeshStandardMaterial({ color: '#3b2414', roughness: 0.7 });
      const out: THREE.Object3D[] = [];
      // 手のひら（平たい楕円体）
      const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
      palm.scale.set(w * 0.42, h * 0.45, d * 0.36);
      palm.position.set(0, h * 0.45, -d * 0.08);
      palm.castShadow = true;
      out.push(palm);
      // 指 4 本（前へ伸びる丸い棒）と親指
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Mesh(new THREE.CapsuleGeometry(w * 0.075, d * 0.38, 4, 10), mat);
        f.rotation.x = Math.PI / 2;
        f.position.set(-w * 0.27 + i * w * 0.15, h * 0.42, d * 0.22);
        out.push(f);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(w * 0.08, d * 0.3, 4, 10), mat);
      thumb.rotation.set(Math.PI / 2, 0, 0.6);
      thumb.position.set(w * 0.4, h * 0.42, d * 0.05);
      // 親指と人差し指の間のウェブ（ひもで編んだ網）
      out.push(thumb, box(w * 0.22, h * 0.5, d * 0.3, w * 0.26, h * 0.2, d * 0.18, lace));
      return out;
    },
  },
  {
    type: 'suitcase',
    label: 'スーツケース（ハードタイプ）',
    hint: '床に立てて置く。w が幅、d が奥行き（厚み）、h がキャスターを含む高さ。正面に縦の溝、上に持ち手（伸ばすハンドルはしまった状態）、下に 4 つのキャスター',
    defaults: { w: 460, d: 280, h: 700, color: '#2f3a4a' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.3;
      const wheelH = 70;
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h - wheelH, d, 4, 40), mat);
      body.position.y = wheelH + (h - wheelH) / 2;
      body.castShadow = true;
      const dark = new THREE.MeshStandardMaterial({ color: '#1a1a1b', roughness: 0.5 });
      const out: THREE.Object3D[] = [body];
      // 正面と背面の縦の溝、真ん中の合わせ目
      for (const x of [-w * 0.25, 0, w * 0.25]) for (const s of [1, -1]) out.push(box(8, (h - wheelH) * 0.82, 4, x, wheelH + (h - wheelH) * 0.09, s * (d / 2 + 1), dark));
      out.push(box(w + 4, h - wheelH - 40, 6, 0, wheelH + 20, 0, dark));
      // キャスター 4 つ
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 22, 16), dark);
        wh.rotation.z = Math.PI / 2;
        wh.position.set(sx * (w / 2 - 40), 26, sz * (d / 2 - 40));
        out.push(wh, box(30, wheelH - 40, 30, sx * (w / 2 - 40), 40, sz * (d / 2 - 40), dark));
      }
      // 上の持ち手と、しまったハンドルのふた
      out.push(box(140, 20, 30, 0, h + 8, 0, dark), box(w * 0.6, 6, d * 0.4, 0, h, -d * 0.2, dark));
      return out;
    },
  },
  {
    type: 'towel-hook',
    label: 'フック（壁付け・L 字）',
    hint: '背面を壁に付ける。壁の座から前へ出て先が上を向く L 字のフック（MOLONG のステンレスのフックは 63×50×56）。「床からの高さ」は下端',
    defaults: { w: 50, d: 63, h: 56, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.35;
      mat.metalness = 0.6;
      return [box(w * 0.5, h, 4, 0, 0, -d / 2 + 2, mat), box(w * 0.36, 8, d - 4, 0, 4, 2, mat), box(w * 0.36, h * 0.45, 8, 0, 4, d / 2 - 4, mat)];
    },
  },
  {
    type: 'vanity-top',
    label: '洗面カウンター（シンクの穴付き・アンダーボウル）',
    hint: '天板（w・d・h）に四角い角の丸い穴をあけ、下に白いボウル（深さ 140）を付ける。穴の大きさと位置は sink: [幅, 奥行き, 天板の真ん中から手前への距離]。天板の素材は「面材」',
    defaults: { w: 790, d: 500, h: 150, color: '#8f8a85' },
    build: ({ w, d, h, sink }, mat) => {
      const [sw, sd, sz] = sink ?? [420, 300, 30];
      // 天板（上から見た外形に、手前へ sz ずらした角の丸い穴。押し出して厚み h）
      const shape = new THREE.Shape();
      const hw = w / 2;
      const hd = d / 2;
      shape.moveTo(-hw, -hd);
      shape.lineTo(hw, -hd);
      shape.lineTo(hw, hd);
      shape.lineTo(-hw, hd);
      shape.closePath();
      // 穴はボウルの口と同じ楕円（外形と逆回り）。shape の y は −z なので、手前（+z）へ sz ずらすには y を −sz に
      const hole = new THREE.Path();
      hole.absellipse(0, -sz, sw / 2, sd / 2, 0, Math.PI * 2, true, 0);
      shape.holes.push(hole);
      const slab = prism(shape, h, 0, mat);
      // 下のボウル（内側が見える白い器。穴の下で、底は排水口へ下がる）
      const white = new THREE.MeshStandardMaterial({ color: '#f6f6f4', roughness: 0.45 });
      // 下半分の球を、内側が表になるように作る（上半分を上下に反転し、法線を内向きに）
      const bowlGeo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
      bowlGeo.scale(1, -1, 1);
      const nrm = bowlGeo.getAttribute('normal') as THREE.BufferAttribute;
      for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
      const bowl = new THREE.Mesh(bowlGeo, white);
      // 穴の口いっぱいの器（天板の厚みの中に収める。深さは天板の厚み − 15 まで）
      const depth = Math.min(140, h - 15);
      bowl.scale.set(sw / 2, depth, sd / 2);
      bowl.position.set(0, h - 1, sz);
      const drain = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 3, 20), new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.3, metalness: 0.8 }));
      drain.position.set(0, h - 1 - Math.min(140, h - 15) + 2, sz);
      return [slab, bowl, drain];
    },
  },
  {
    type: 'wire-basket',
    label: 'ワイヤーバスケット（収納ボックス）',
    hint: '棚の上に置く。細い金属の線で編んだ箱（上が開いている）。w・d・h は外寸',
    defaults: { w: 240, d: 360, h: 200, color: '#2a2a2b' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      mat.metalness = 0.6;
      // 細い線で編んだ見た目の代わりに、底と 4 枚の側板だけ（軽さ優先）
      const out: THREE.Object3D[] = [box(w, 4, d, 0, 0, 0, mat), box(w, h, 4, 0, 0, d / 2 - 2, mat), box(w, h, 4, 0, 0, -d / 2 + 2, mat), box(4, h, d, w / 2 - 2, 0, 0, mat), box(4, h, d, -w / 2 + 2, 0, 0, mat)];
      return out;
    },
  },
  {
    type: 'towel-stack',
    label: 'たたんだタオルの山',
    hint: '棚の上に置く。たたんだタオルを「数」枚積む。w・d は 1 枚の大きさ、h は 1 枚の厚み',
    defaults: { w: 340, d: 250, h: 45, color: '#e9e7e2' },
    build: ({ w, d, h, count }, mat) => {
      mat.roughness = 1;
      const n = Math.max(1, count ?? 5);
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < n; i++) {
        const t = new THREE.Mesh(new RoundedBoxGeometry(w - (i % 2) * 6, h, d - (i % 3) * 4, 3, Math.min(14, h / 2 - 1)), mat);
        t.position.set(((i * 7) % 5) - 2, h / 2 + i * (h - 2), ((i * 11) % 7) - 3);
        t.castShadow = true;
        out.push(t);
      }
      return out;
    },
  },
  {
    type: 'cosmetic-tub',
    label: 'ふた付きの容器（シートマスクなど）',
    hint: '棚の上に置く。角の丸い容器とふた（ふたの色は「サブの色」…ではなく少し濃い色）。w・d・h は外寸',
    defaults: { w: 120, d: 120, h: 95, color: '#f2f2ef' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.35;
      const lid = new THREE.MeshStandardMaterial({ color: '#5f9e83', roughness: 0.35 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h - 22, d, 3, 22), mat);
      body.position.y = (h - 22) / 2;
      const cap = new THREE.Mesh(new RoundedBoxGeometry(w + 4, 24, d + 4, 3, 10), lid);
      cap.position.y = h - 12;
      body.castShadow = true;
      return [body, cap, box(w * 0.6, h * 0.25, 2, 0, h * 0.25, d / 2, new THREE.MeshStandardMaterial({ color: '#5f9e83', roughness: 0.5 }))];
    },
  },
  {
    type: 'pump-bottle',
    label: 'ポンプのボトル（ボディミルクなど）',
    hint: '棚の上に置く。丸みのあるボトルと上のポンプ。w・d はボトル、h はポンプを含む高さ',
    defaults: { w: 75, d: 55, h: 200, color: '#f3f4f6' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.3;
      const navy = new THREE.MeshStandardMaterial({ color: '#1f3a73', roughness: 0.4 });
      const bh = h - 55;
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, bh, d, 3, Math.min(20, d / 2 - 1)), mat);
      body.position.y = bh / 2;
      body.castShadow = true;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(13, 15, 20, 16), navy);
      neck.position.y = bh + 10;
      const head = box(22, 16, 50, 0, bh + 30, 12, navy);
      return [body, neck, head, box(w * 0.7, bh * 0.4, 2, 0, bh * 0.3, d / 2, navy)];
    },
  },
  {
    type: 'trash-bin',
    label: 'ゴミ箱',
    hint: '床に置く。角の丸い箱とふた。w・d・h は外寸',
    defaults: { w: 300, d: 430, h: 600, color: '#3a3b3d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.45;
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h - 30, d, 3, 25), mat);
      body.position.y = (h - 30) / 2;
      body.castShadow = true;
      const lid = new THREE.Mesh(new RoundedBoxGeometry(w + 6, 30, d + 6, 3, 12), mat);
      lid.position.y = h - 15;
      return [body, lid, box(80, 16, 10, 0, h - 40, d / 2 + 5, new THREE.MeshStandardMaterial({ color: '#1c1c1d', roughness: 0.4 }))];
    },
  },
  {
    type: 'solar-ground-light',
    label: 'ソーラーの埋め込みライト（1 セット）',
    hint: '地面に置く（「床からの高さ」を地面に）。w の長さの線の上に、地面に埋めた丸いライトを「数」個並べ、正面から見て右の端にソーラーパネル（杭に付けて斜め）。ライトは光る部分だけで、光源は作らない（重くなるため）',
    defaults: { w: 2400, d: 300, h: 300, color: '#1c1c1d' },
    build: ({ w, count }, mat) => {
      mat.roughness = 0.4;
      const n = Math.max(1, count ?? 4);
      const lit = glow('#ffd9a0', 2.5);
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + ((w - 400) * (i + 0.5)) / n;
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, 12, 24), mat);
        ring.position.set(x, 6, 0);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 2, 24), lit);
        lens.position.set(x, 13, 0);
        out.push(ring, lens);
      }
      // ソーラーパネル（杭に付けて斜めに）
      const px = w / 2 - 150;
      const pole = box(16, 260, 16, px, 0, 0, mat);
      const panel = box(170, 10, 120, px, 270, 0, new THREE.MeshStandardMaterial({ color: '#1b2638', roughness: 0.2, metalness: 0.5 }));
      panel.rotation.x = -0.5;
      out.push(pole, panel);
      return out;
    },
  },
  {
    type: 'exhaust-cover',
    label: '排気口カバー（コンロの奥）',
    hint: '天板の上、コンロ（IH）の奥に置く。コンロの排気口を覆う細長いカバー（上面に細いすき間）。w が長さ、d が奥行き、h が高さ',
    defaults: { w: 600, d: 90, h: 45, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      mat.metalness = 0.5;
      const slit = new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.8 });
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat), box(w, h * 0.6, 3, 0, 0, d / 2 - 1.5, mat)];
      for (let i = 0; i < 24; i++) out.push(box(8, 1, d * 0.5, -w / 2 + 30 + ((w - 60) * i) / 23, h, -d * 0.1, slit));
      return out;
    },
  },
  {
    type: 'mop',
    label: 'フロアモップ（立てて置く）',
    hint: '床に立てて置く。平たいヘッド（w が幅、d が奥行き）と、上へのびる柄（h が全体の高さ）。柄は少し後ろ（壁の側）へ傾ける。variant: hang はパイプに掛けた姿（柄がまっすぐで、上の端にひもの輪）',
    defaults: { w: 330, d: 110, h: 1200, color: '#f2f2f0' },
    build: ({ w, d, h, variant }, mat) => {
      mat.roughness = 0.5;
      const pad = new THREE.MeshStandardMaterial({ color: '#d7dde3', roughness: 0.95 });
      const grey = new THREE.MeshStandardMaterial({ color: '#8d9298', roughness: 0.4 });
      const out: THREE.Object3D[] = [];
      // ヘッド（クロスを付けた平たい板）と、柄の付け根
      const head = new THREE.Mesh(new RoundedBoxGeometry(w, 26, d, 3, 10), mat);
      head.position.y = 13 + 8;
      out.push(box(w - 6, 8, d - 6, 0, 0, 0, pad), head, box(40, 50, 40, 0, 34, 0, grey));
      // 柄（後ろへ少し傾ける）とグリップ
      const hang = variant === 'hang';
      const tilt = hang ? 0 : 0.08;
      if (hang) {
        const loop = new THREE.Mesh(new THREE.TorusGeometry(24, 3, 6, 16), new THREE.MeshStandardMaterial({ color: '#2a2a2b', roughness: 0.8 }));
        loop.rotation.y = Math.PI / 2;
        loop.position.y = h;
        out.push(loop);
      }
      const len = h - 80;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, len, 12), mat);
      pole.rotation.x = -tilt;
      pole.position.set(0, 80 + (len / 2) * Math.cos(tilt), -(len / 2) * Math.sin(tilt));
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 160, 12), grey);
      grip.rotation.x = -tilt;
      grip.position.set(0, 80 + (len - 90) * Math.cos(tilt), -(len - 90) * Math.sin(tilt));
      pole.castShadow = true;
      out.push(pole, grip);
      return out;
    },
  },
  {
    type: 'under-shelf-pipe',
    label: '棚下のハンガーパイプ（上吊り）',
    hint: '棚板の下に吊るパイプ。「床からの高さ」はパイプの下の端で、h が棚板の下面までの長さ、w がパイプの長さ。両端に黒い吊り金具',
    defaults: { w: 760, d: 30, h: 110, color: '#c8cacc' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.3;
      mat.metalness = 0.8;
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.5, w, 12), mat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.y = 12.5;
      const out: THREE.Object3D[] = [pipe];
      for (const s of [-1, 1]) out.push(box(16, h, 4, s * (w / 2 - 40), 0, 0, black), box(16, 4, 60, s * (w / 2 - 40), h - 4, 0, black));
      return out;
    },
  },
  {
    type: 'umbrella',
    label: '傘（畳んでパイプに掛けた姿）',
    hint: 'パイプに掛ける。h が全体の長さで、上の端の曲がった持ち手の中心は上の端から 34 下・背面の側へ 28。「床からの高さ」は石突きの先',
    defaults: { w: 70, d: 70, h: 830, color: '#1d1e21' },
    build: ({ h }, mat) => {
      mat.roughness = 0.7;
      const steel = new THREE.MeshStandardMaterial({ color: '#8d9298', roughness: 0.35, metalness: 0.7 });
      const handle = new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 0.5 });
      const canopyH = h - 200;
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(14, 32, canopyH, 8), mat);
      canopy.rotation.x = Math.PI;
      canopy.position.y = 40 + canopyH / 2;
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(5, 4, 40, 6), steel);
      tip.position.y = 20;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 160, 6), handle);
      shaft.position.y = h - 34 - 80;
      const crook = new THREE.Mesh(new THREE.TorusGeometry(28, 6, 6, 10, Math.PI), handle);
      crook.rotation.y = Math.PI / 2;
      crook.position.set(0, h - 34, -28);
      return [canopy, tip, shaft, crook];
    },
  },
  {
    type: 'toilet-remote',
    label: 'トイレのリモコン（通常タイプ）',
    hint: '壁付け。背面を壁に付け、「床からの高さ」で下端の高さを決める。横長の白い四角いリモコン（真ん中に大きなボタン、右に小さなボタン）',
    defaults: { w: 170, d: 20, h: 65, color: '#f4f4f2' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.4;
      const key = new THREE.MeshStandardMaterial({ color: '#c6c8ca', roughness: 0.5 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 5), mat);
      body.position.y = h / 2;
      const out: THREE.Object3D[] = [body, box(w * 0.32, h * 0.5, 2, -w * 0.22, h * 0.25, d / 2 + 1, key)];
      for (let i = 0; i < 3; i++) out.push(box(w * 0.1, h * 0.2, 2, w * (0.06 + i * 0.13), h * 0.4, d / 2 + 1, key));
      return out;
    },
  },
  {
    type: 'e-bike',
    label: '電動アシスト自転車',
    hint: '床に置く。正面（+z）が前輪の側。w はハンドルの幅、d は前後の長さ、h はハンドルの高さ',
    defaults: { w: 600, d: 1800, h: 1050, color: '#1f2022' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.65;
      mat.metalness = 0.3;
      const tire = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
      const steel = new THREE.MeshStandardMaterial({ color: '#8d9298', roughness: 0.35, metalness: 0.7 });
      const seatMat = new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 0.6 });
      const R = 330; // 26 インチの外径の半分
      const axle = d / 2 - R;
      // 2 点 (y, z) の間をつなぐ管
      const strut = (y0: number, z0: number, y1: number, z1: number, r = 20, m: THREE.Material = mat) => {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.hypot(y1 - y0, z1 - z0), 8), m);
        t.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2);
        t.rotation.x = Math.atan2(z1 - z0, y1 - y0);
        t.castShadow = true;
        return t;
      };
      const out: THREE.Object3D[] = [];
      for (const s of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(R - 20, 20, 6, 24), tire);
        wheel.rotation.y = Math.PI / 2;
        wheel.position.set(0, R, s * axle);
        wheel.castShadow = true;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 45, 5, 4, 24), steel);
        rim.rotation.y = Math.PI / 2;
        rim.position.copy(wheel.position);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(s > 0 ? 25 : 55, s > 0 ? 25 : 55, 40, 12), mat);
        hub.rotation.z = Math.PI / 2;
        hub.position.copy(wheel.position);
        // スポークの代わりの細い十字
        out.push(wheel, rim, hub, strut(R - 280, s * axle, R + 280, s * axle, 2, steel), strut(R, s * axle - 280, R, s * axle + 280, 2, steel));
        // 泥よけ（タイヤの上半分）
        const fender = new THREE.Mesh(new THREE.TorusGeometry(R + 5, 14, 4, 12, Math.PI * 0.7), mat);
        fender.rotation.y = Math.PI / 2;
        fender.rotation.z = Math.PI * 0.15;
        fender.position.copy(wheel.position);
        out.push(fender);
      }
      const bb = -60; // ペダルの軸の前後の位置
      const headZ = axle - 170;
      const seatZ = -axle + 310;
      out.push(
        strut(R, -axle, 300, bb, 12), // チェーンステー
        strut(R, -axle, 800, seatZ, 10), // シートステー
        strut(300, bb, 800, seatZ, 22), // シートチューブ
        strut(300, bb, 760, headZ, 26), // ダウンチューブ
        strut(690, seatZ, 830, headZ, 20), // トップチューブ
        strut(R, axle, h - 60, headZ - 40, 14), // フォーク
        strut(800, seatZ, 950, seatZ - 40, 14, steel), // シートポスト
      );
      // バッテリー（ダウンチューブに沿わせた太い箱）
      const battery = strut(400, bb + 70, 680, headZ - 90, 45, mat);
      out.push(battery);
      const seat = new THREE.Mesh(new RoundedBoxGeometry(170, 60, 270, 2, 20), seatMat);
      seat.position.set(0, 970, seatZ - 50);
      seat.castShadow = true;
      out.push(seat);
      // ハンドル・グリップ
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, w, 8), mat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, h - 15, headZ - 40);
      out.push(bar);
      for (const s of [-1, 1]) {
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 120, 8), seatMat);
        grip.rotation.z = Math.PI / 2;
        grip.position.set(s * (w / 2 - 60), h - 15, headZ - 40);
        out.push(grip);
      }
      // クランクとペダル
      const crank = new THREE.Mesh(new THREE.CylinderGeometry(85, 85, 8, 16), steel);
      crank.rotation.z = Math.PI / 2;
      crank.position.set(35, 300, bb);
      out.push(crank);
      for (const s of [-1, 1]) out.push(box(100, 15, 60, s * 110, 300 + s * 150, bb + s * 40, tire));
      return out;
    },
  },
  {
    type: 'hand-ironing-board',
    label: 'ハンディアイロン台（ひもで掛ける）',
    hint: 'ハンガーパイプなどにひもで掛ける。「床からの高さ」は掛けるパイプの中心で、そこから下へ下がる。銀色の小さな台（w 幅・d 厚み）と木の持ち手、h は持ち手を含む長さ',
    defaults: { w: 80, d: 42, h: 250, color: '#c9ccd0' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.35;
      mat.metalness = 0.7;
      const wood = new THREE.MeshStandardMaterial({ color: '#c79a63', roughness: 0.6 });
      const string = new THREE.MeshStandardMaterial({ color: '#2a2a2b', roughness: 0.8 });
      const boardH = 135;
      const handleH = h - boardH;
      const loop = new THREE.Mesh(new THREE.TorusGeometry(25, 2, 6, 16), string);
      loop.position.y = -15;
      // ひも（パイプから持ち手の先まで）、木の持ち手、アイロン台（下が丸い）
      const out: THREE.Object3D[] = [loop, box(3, 60, 3, 0, -100, 0, string)];
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(14, 16, handleH, 12), wood);
      handle.position.y = -100 - handleH / 2;
      const board = new THREE.Mesh(new RoundedBoxGeometry(w, boardH, d, 3, Math.min(18, d / 2 - 1)), mat);
      board.position.y = -100 - handleH - boardH / 2;
      board.castShadow = true;
      out.push(handle, board);
      return out;
    },
  },
  {
    type: 'robot-vacuum-base',
    label: 'ロボット掃除機の基地（自動ゴミ収集のベース＋本体）',
    hint: '背面を壁（コンセントの前）に付ける。w・d・h はベースの大きさ（ルンバ j7+ のクリーンベースは 幅310×奥行390×高さ480 くらい）。本体（直径 340・高さ 87）はベースの正面に乗って、半分くらい前へ出る',
    defaults: { w: 310, d: 390, h: 480, color: '#1e1f20' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.5;
      const dark = new THREE.MeshStandardMaterial({ color: '#111213', roughness: 0.35 });
      // ベース: 後ろの縦長の塔（ゴミの紙パック）と、前の低い台（本体が乗る斜面）
      const tower = box(w, h, d * 0.45, 0, 0, -d / 2 + (d * 0.45) / 2, mat);
      const ramp = box(w, 12, d * 0.55, 0, 0, d / 2 - (d * 0.55) / 2, dark);
      const lid = box(w - 30, 4, d * 0.45 - 30, 0, h, -d / 2 + (d * 0.45) / 2, dark);
      // 本体: 丸い掃除機（直径 340・高さ 87）。ベースの正面に半分くらい乗る
      const body = new THREE.Mesh(new THREE.CylinderGeometry(170, 170, 87, 48), mat);
      body.position.set(0, 12 + 87 / 2, d / 2 - 60);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 2, 48), dark);
      top.position.set(0, 12 + 87 + 1, d / 2 - 60);
      for (const m of [tower, body]) m.castShadow = true;
      return [tower, ramp, lid, body, top];
    },
  },
  {
    type: 'star-pendant',
    label: 'ペンダントライト（星型・金色の細い枠）',
    hint: '「床からの高さ」は星の下端の高さ。w が星の大きさ（HFUGUD 星型 1 灯は 22cm）、h はコードを含む長さ（天井まで）。2 つの三角すいを組み合わせた星の形の細い枠の中に電球',
    defaults: { w: 220, d: 220, h: 500, color: '#b8975a' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.45;
      mat.metalness = 0.7;
      const s = w / 2;
      const c = new THREE.Vector3(0, s, 0);
      // 星の頂点: 立方体の 8 つの角を、偶数と奇数の組に分けた 2 つの正四面体（星形八面体）
      const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3(x, y, z))));
      const out: THREE.Object3D[] = [];
      for (const parity of [1, -1]) {
        const vs = corners.filter((v) => v.x * v.y * v.z === parity).map((v) => v.clone().multiplyScalar(s * 0.999).add(c));
        for (let i = 0; i < vs.length; i++)
          for (let j = i + 1; j < vs.length; j++) {
            const a = vs[i];
            const b = vs[j];
            const len = a.distanceTo(b);
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, len, 6), mat);
            rod.position.copy(a).add(b).multiplyScalar(0.5);
            rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
            rod.castShadow = true;
            out.push(rod);
          }
      }
      // コード（天井から星の上の角まで）と電球
      const top = w;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, Math.max(1, h - top), 6), new THREE.MeshStandardMaterial({ color: '#1c1c1d', roughness: 0.6 }));
      cord.position.set(0, top + (h - top) / 2, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(30, 12, 8), glow());
      bulb.position.copy(c);
      out.push(cord, bulb);
      return out;
    },
    lights: ({ w }) => {
      // 小さな部屋（トイレ）に吊るすので、影を付けて壁でさえぎる（影がないと光が壁を突き抜けて隣の部屋まで明るくなる）
      const l = new THREE.PointLight(WARM, 12, 4, 2);
      l.position.set(0, w / 2, 0);
      l.castShadow = true;
      l.shadow.mapSize.set(512, 512);
      l.shadow.camera.near = 0.05;
      l.shadow.bias = -0.002;
      l.userData.fixture = true;
      return [l];
    },
  },
  {
    type: 'basin',
    label: '洗面ボウル',
    hint: 'カウンターの上に置く（「床からの高さ」をカウンター天板の高さに）。h が 30 以下ならアンダーボウル（キッチンのシンクも）',
    defaults: { w: 450, d: 350, h: 130, color: '#f6f6f4' },
    build: ({ w, d, h }, mat) => {
      const drain = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 3, 20), new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.3, metalness: 0.8 }));
      if (h <= 30) {
        // 天板に埋め込んだボウル。口のまわりと、奥が暗く見える底
        const deep = mat.clone();
        deep.color.offsetHSL(0, 0, -0.18);
        drain.position.set(w * 0.25, 3, 0);
        return [box(w, 2, d, 0, 0, 0, mat), box(w - 30, 2, d - 30, 0, 1, 0, deep), drain];
      }
      // 置き型（AICA スマートサニタリーU のオンボウル）。薄い縁（8mm）の、角の丸みが小さい長方形の器。
      // 底は一段小さい台で浮いて見え、中の底は排水口へ向かってゆるく下がる
      mat.roughness = 0.15;
      const t = 8;
      const r = 28;
      const foot = 18;
      const ring = roundRect(w, d, r);
      ring.holes.push(roundRect(w - t * 2, d - t * 2, r - t));
      drain.position.set(w * 0.28, foot + 16, 0);
      const floor1 = prism(roundRect(w - t * 2, d - t * 2, r - t), 14, foot, mat);
      const floor2 = prism(roundRect(w * 0.55, d * 0.55, 40), 4, foot + 14, mat);
      floor2.position.x = w * 0.18;
      return [prism(roundRect(w - 40, d - 40, r), foot, 0, mat), prism(ring, h - foot, foot, mat), floor1, floor2, drain];
    },
  },
  {
    type: 'oval-bowl',
    label: '洗面ボウル（置き型・楕円の浅い器）',
    hint: 'カウンターの上に置く（「床からの高さ」をカウンター天板の高さに）。AICA スマートサニタリーU のオンボウル D600 標準フランジ（KMB6AGW-3N）: 外寸 517×366×高さ 136、内の深さ 118、縁は薄い（外 5R）。底はすぼまって小さな台。排水口は奥の縁から 140',
    defaults: { w: 517, d: 366, h: 136, color: '#f6f6f4' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.15;
      mat.side = THREE.DoubleSide;
      const R = w / 2;
      // 断面（半径は w/2 を 1 として）: 外側を下から縁へ、縁で折り返して内側を底まで
      const prof: [number, number][] = [
        [0.0, 0], [0.32, 0], [0.42, 0.06], [0.62, 0.2], [0.8, 0.42], [0.92, 0.66], [0.985, 0.88], [1.0, 1.0],
        [0.985, 1.0], [0.965, 0.87], [0.9, 0.66], [0.78, 0.44], [0.6, 0.27], [0.38, 0.17], [0.0, 0.13],
      ];
      const pts = prof.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r * R), y * h));
      const geo = new THREE.LatheGeometry(pts, 64);
      geo.scale(1, 1, d / w);
      const bowl = new THREE.Mesh(geo, mat);
      bowl.castShadow = bowl.receiveShadow = true;
      const drain = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 3, 24), new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.3, metalness: 0.8 }));
      drain.position.set(0, h * 0.13 + 2, -d / 2 + 140);
      return [bowl, drain];
    },
  },
  {
    type: 'wall-faucet',
    label: '壁付け水栓（丸い座・曲がった吐水口・別のレバー）',
    hint: '背面を壁（水栓のふかし）に付ける。「床からの高さ」は吐水口の座の中心。d が吐水口の出、w は座の直径。右に 150 離して丸い座のレバー（flip で左。カクダイ 193-001 の 75＋75）',
    defaults: { w: 50, d: 200, h: 50, color: '#1c1c1d' },
    build: ({ w, d, flip }, mat) => {
      mat.roughness = 0.45;
      mat.metalness = 0.3;
      const out: THREE.Object3D[] = [];
      const plate = (x: number) => {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 8, 32), mat);
        p.rotation.x = Math.PI / 2;
        p.position.set(x, 0, -d / 2 + 4);
        return p;
      };
      // 吐水口: 壁から水平に出て、先で下へ曲がる丸いパイプ
      const tube = 9;
      const reach = d - 40;
      const straight = new THREE.Mesh(new THREE.CylinderGeometry(tube, tube, reach, 20), mat);
      straight.rotation.x = Math.PI / 2;
      straight.position.set(0, 0, -d / 2 + 8 + reach / 2);
      const bend = new THREE.Mesh(new THREE.TorusGeometry(30, tube, 12, 20, Math.PI / 2), mat);
      bend.rotation.y = -Math.PI / 2;
      bend.position.set(0, -30, -d / 2 + 8 + reach);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(tube, tube, 30, 20), mat);
      tip.position.set(0, -45, -d / 2 + 8 + reach + 30);
      out.push(plate(0), straight, bend, tip);
      // レバー（別の丸い座から前へ短い軸、下へ細い棒）
      const lx = (flip ? -1 : 1) * 150;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 40, 20), mat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.set(lx, 0, -d / 2 + 28);
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 90, 12), mat);
      lever.position.set(lx, -40, -d / 2 + 44);
      out.push(plate(lx), shaft, lever);
      for (const m of out) m.castShadow = true;
      return out;
    },
  },
  {
    type: 'faucet',
    label: '水栓',
    hint: 'h が立ち上がりの高さ、d が吐水口の長さ。壁付けなら背面を壁に付けて h を小さく。h が 350 以上ならグースネック（キッチンの引出し式）',
    defaults: { w: 30, d: 180, h: 250, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => {
      if (h >= 350) {
        // グースネック（KOHLER Simplice のような引出し式）。後ろの柱から弧を描いて前で下を向く
        mat.roughness = 0.4;
        mat.metalness = 0.5;
        const r = (d - w) / 2;
        const tube = w / 2.6;
        const zc = -d / 2 + w / 2 + r;
        const yc = h - r - tube;
        const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.75, w * 0.8, 40, 20), mat);
        base.position.set(0, 20, zc - r);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(tube, tube, yc, 16), mat);
        post.position.set(0, yc / 2, zc - r);
        const arc = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 28, Math.PI), mat);
        arc.rotation.y = Math.PI / 2;
        arc.position.set(0, yc, zc);
        const head = new THREE.Mesh(new THREE.CylinderGeometry(tube * 1.35, tube * 1.2, 150, 16), mat);
        head.position.set(0, yc - 75, zc + r);
        const lever = box(12, 12, 70, w * 0.9, yc * 0.45, zc - r, mat);
        for (const m of [base, post, arc, head]) m.castShadow = true;
        return [base, post, arc, head, lever];
      }
      const post = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 16), black);
      post.position.set(0, h / 2, -d / 2 + w / 2);
      const spout = box(w * 0.8, w * 0.8, d, 0, h - w * 0.8, 0, black);
      return [post, spout];
    },
  },
  {
    type: 'bathtub',
    label: '浴槽',
    defaults: { w: 1600, d: 750, h: 550, color: '#f4f4f2' },
    build: ({ w, d, h }, mat) => {
      const body = box(w, h, d, 0, 0, 0, mat);
      // 楕円形の湯舟の口
      const water = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4, 48), new THREE.MeshStandardMaterial({ color: '#cfdde0', roughness: 0.15 }));
      water.scale.set(w - 180, 1, d - 160);
      water.position.y = h + 1;
      return [body, water];
    },
  },
  {
    type: 'caster-base',
    label: 'キャスター付きの台（洗濯機・冷蔵庫の下）',
    hint: '洗濯機などの下に置く、伸縮するキャスター付きの枠。DEWEL 洗濯機台 JS-JJL-0051N（奥行・幅 45〜66.5cm で伸縮、高さ 11〜12cm、8 輪・360° 回転、耐荷重 500kg）。w・d は伸ばした大きさ、h は台の上面の高さ',
    defaults: { w: 620, d: 660, h: 110, color: '#6b6d6f' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.5;
      mat.metalness = 0.3;
      const dark = new THREE.MeshStandardMaterial({ color: '#2a2a2b', roughness: 0.6 });
      const rail = 40;
      const top = h - 25;
      const out: THREE.Object3D[] = [];
      // 四角い枠（伸縮する角パイプ）
      out.push(box(w, 25, rail, 0, top, -d / 2 + rail / 2, mat), box(w, 25, rail, 0, top, d / 2 - rail / 2, mat));
      out.push(box(rail, 25, d - 2 * rail, -w / 2 + rail / 2, top, 0, mat), box(rail, 25, d - 2 * rail, w / 2 - rail / 2, top, 0, mat));
      // 四隅の足（ゴムの受け）と、2 輪ずつのキャスター
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const cx = sx * (w / 2 - rail / 2);
          const cz = sz * (d / 2 - rail / 2);
          out.push(box(70, 10, 70, cx, top - 10, cz, dark));
          for (const o of [-18, 18]) {
            const wheel = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 14, 16), dark);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(cx + o, 22, cz);
            out.push(wheel);
          }
          out.push(box(50, top - 44, 12, cx, 44, cz, mat));
        }
      for (const m of out) m.castShadow = true;
      return out;
    },
  },
  {
    type: 'washer',
    label: '洗濯機（ドラム式）',
    hint: '正面にドアが付く。キャスター付台に載せるなら「床からの高さ」を 100 くらいに',
    defaults: { w: 640, d: 650, h: 1050, color: '#f2f2f0' },
    build: ({ w, d, h }, mat) => {
      const body = box(w, h, d, 0, 0, 0, mat);
      const door = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.3, w * 0.3, 30, 40), new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.2 }));
      door.rotation.x = Math.PI / 2;
      door.position.set(0, h * 0.58, d / 2 + 10);
      return [body, door];
    },
  },
  {
    type: 'entry-door',
    label: '玄関ドア（親子ドア）',
    hint: '開口部の中心に置く。正面が外側。「本数」を 1 にすると片開き',
    defaults: { w: 1235, d: 60, h: 2330, color: '#2a2c2e' },
    build: ({ w, d, h, count }, mat) => {
      const fr = 40;
      const inner = w - fr * 2;
      const mainW = count === 1 ? inner : Math.round(inner * 0.68);
      const out: THREE.Object3D[] = [
        box(fr, h, d + 20, -w / 2 + fr / 2, 0, 0, mat),
        box(fr, h, d + 20, w / 2 - fr / 2, 0, 0, mat),
        box(w, fr, d + 20, 0, h - fr, 0, mat),
      ];
      if (count !== 1) out.push(box(inner - mainW - 4, h - fr, d, w / 2 - fr - (inner - mainW) / 2, 0, 0, mat));
      // 親扉と縦長のバーハンドル（外側・内側）。左の吊元で外（正面）へ開く
      const hx = -w / 2 + fr + mainW - 90;
      const leaf: THREE.Object3D[] = [box(mainW - 4, h - fr, d, -w / 2 + fr + mainW / 2, 0, 0, mat)];
      for (const s of [1, -1]) leaf.push(box(24, 1000, 24, hx, 550, s * (d / 2 + 40), black));
      // ポケット Key（YKK AP のスマートキー）: 外側のハンドルにリクエストボタン、扉に上下 2 つの電気錠のシリンダー
      const silver = new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.3, metalness: 0.8 });
      leaf.push(box(18, 30, 6, hx, 1080, d / 2 + 54, silver));
      for (const y of [820, 1180]) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 6, 20), silver);
        cyl.rotation.x = Math.PI / 2;
        cyl.position.set(hx - 70, y, d / 2 + 3);
        leaf.push(cyl);
      }
      out.push(swingLeaf(leaf, -w / 2 + fr, -Math.PI / 2));
      return out;
    },
  },
  {
    type: 'post-box',
    label: '宅配ボックス・ポスト（埋込）',
    hint: '外壁に埋め込む。正面を外に向け、「床からの高さ」で下端の高さを決める。flip で壁を貫通して、背面（家の側）に取り出し扉（前入後出）',
    defaults: { w: 360, d: 60, h: 600, color: '#1e1f20' },
    build: ({ w, d, h, flip }, mat) => [
      box(w, h, d, 0, 0, 0, mat),
      box(w - 80, 12, 8, 0, h - 120, d / 2 + 2, black), // 投函口
      box(w - 40, 2, 4, 0, h * 0.42, d / 2 + 1, black), // 扉の境目
      ...(flip
        ? [box(w - 40, h - 40, 4, 0, 20, -d / 2 - 2, black), box(80, 16, 10, w / 2 - 70, h * 0.55, -d / 2 - 6, new THREE.MeshStandardMaterial({ color: '#8d9096', roughness: 0.4, metalness: 0.7 }))]
        : []),
    ],
  },
  {
    type: 'intercom',
    label: 'インターホン（玄関子機）',
    defaults: { w: 100, d: 30, h: 160, color: '#1e1f20' },
    build: ({ w, d, h }, mat) => {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.12, w * 0.12, 4, 20), new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.1 }));
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, h * 0.75, d / 2 + 2);
      const button = new THREE.Mesh(new THREE.TorusGeometry(w * 0.2, 3, 8, 32), glow('#f4f4f4', 0.6));
      button.position.set(0, h * 0.32, d / 2 + 2);
      return [box(w, h, d, 0, 0, 0, mat), lens, button];
    },
  },
  {
    type: 'down-bracket',
    label: 'ポーチライト（下向き・表札灯）',
    hint: '壁付け。背面を壁に付け、「床からの高さ」で取付高さを決める',
    defaults: { w: 100, d: 100, h: 100, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => [box(w, h, d, 0, 0, 0, mat), box(w * 0.8, 4, d * 0.8, 0, -4, 0, glow())],
    lights: () => spot(0, -10, 10, [0, -1, 0.1], 30, 70, false),
  },
  {
    type: 'gate-light',
    label: '門柱灯（横長・壁付け）',
    hint: '壁付け。背面を壁に付ける。本体の箱・枠・光るカバー・前の飾りの板が順に重なる横長の器具（Panasonic LGWJ50127K は W375×H108×出 100）',
    defaults: { w: 375, d: 100, h: 108, color: '#1c1c1d' },
    build: ({ w, d, h }, mat) => [
      box(w * 0.725, h * 0.78, d * 0.5, 0, h * 0.11, -d * 0.25, mat),
      box(w, h, d * 0.06, 0, 0, d * 0.03, mat),
      box(w - 40, h - 36, d * 0.26, 0, 18, d * 0.19, glow(WARM, 1.8)),
      box(w, h, d * 0.12, 0, 0, d * 0.44, mat),
    ],
    lights: ({ h, d, lumen, kelvin }) => spot(0, h / 2, d / 2, [0, -1, 0.15], candela(lumen ?? 85, 120), 120, false, 4, kelvinColor(kelvin)),
  },
  {
    type: 'camera',
    label: '防犯カメラ（バレット型・壁付け）',
    hint: '背面を壁に付ける。壁の丸いベースから短いアームが出て、筒形の本体が正面へ少し下向きに付く。「床からの高さ」はベースの中心の高さ',
    defaults: { w: 80, d: 300, h: 120, color: '#f2f2f2' },
    build: ({ w, d, aim }, mat) => {
      const cyl = (r: number, len: number, m: THREE.Material) => {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 28), m);
        c.rotation.x = Math.PI / 2; // 軸を前後（z）に向ける
        c.castShadow = true;
        return c;
      };
      // 壁の丸いベース（ジャンクションボックス）
      const base = cyl(w * 0.8, 40, mat);
      base.position.set(0, 0, -d / 2 + 20);
      // 短いアーム
      const arm = box(36, 36, 70, 0, -18, -d / 2 + 70, mat);
      // 本体（下向き 25°）。サンシェードの庇と黒いレンズ
      const head = new THREE.Group();
      const bodyLen = d - 110;
      const body = cyl(w / 2, bodyLen, mat);
      const hood = box(w + 14, 8, bodyLen + 40, 0, w / 2 - 2, 20, mat);
      const lens = cyl(w * 0.36, 6, new THREE.MeshStandardMaterial({ color: '#0a0a0a', roughness: 0.05, metalness: 0.5 }));
      lens.position.z = bodyLen / 2 + 3;
      const ring = cyl(w * 0.46, 4, new THREE.MeshStandardMaterial({ color: '#1e1e1e', roughness: 0.4 }));
      ring.position.z = bodyLen / 2 + 1;
      head.add(body, hood, ring, lens);
      head.position.set(0, -10, -d / 2 + 110 + bodyLen / 2);
      head.rotation.x = 0.44;
      if (!aim) return [base, arm, head];
      // 本体を横へ振る（壁に沿って見るとき）。ベースは壁に付いたまま、ベースの所を軸に回す
      const swing = new THREE.Group();
      swing.position.z = -d / 2 + 20;
      arm.position.z -= swing.position.z;
      head.position.z -= swing.position.z;
      swing.add(arm, head);
      swing.rotation.y = THREE.MathUtils.degToRad(aim);
      return [base, swing];
    },
  },
  {
    type: 'utility-pole',
    label: '電柱（街路灯付き）',
    hint: '「床からの高さ」を地面（GL）に。街路灯の腕は正面の向きに出る',
    defaults: { w: 350, d: 350, h: 11000, color: '#a9a8a3' },
    build: ({ w, h }, mat) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.36, w / 2, h, 24), mat);
      pole.position.y = h / 2;
      pole.castShadow = pole.receiveShadow = true;
      const arm = box(1600, 90, 90, 0, h - 1200, 0, black); // 腕金
      const lampArm = box(50, 50, 900, 0, h - 3600, 450, mat);
      const lamp = box(180, 70, 360, 0, h - 3670, 900, mat);
      const lens = box(150, 4, 320, 0, h - 3674, 900, glow('#fff1d6', 3));
      return [pole, arm, lampArm, lamp, lens];
    },
    lights: ({ h }) => spot(0, h - 3690, 900, [0, -1, 0.05], 14, 100, false, 14),
  },
  {
    type: 'road',
    label: '道路（車道）',
    hint: '幅 w が道路の長さ、奥行き d が車道の幅。端に白線、真ん中に破線を引く。「床からの高さ」を地面（GL）に',
    defaults: { w: 40000, d: 6000, h: 20, color: '#3c3d3f' },
    build: ({ w, d, h }, mat) => {
      const white = new THREE.MeshStandardMaterial({ color: '#e9e9e4', roughness: 0.8 });
      const out: THREE.Object3D[] = [box(w, h, d, 0, 0, 0, mat)];
      for (const s of [-1, 1]) out.push(box(w, 3, 150, 0, h, s * (d / 2 - 300), white));
      // 中央の破線（5m 引いて 5m 空ける）
      for (let x = -w / 2 + 2500; x < w / 2; x += 10000) out.push(box(5000, 3, 150, x, h, 0, white));
      for (const o of out) o.castShadow = false;
      return out;
    },
  },
  {
    type: 'sidewalk',
    label: '歩道（縁石付き）',
    hint: '幅 w が長さ、奥行き d が歩道の幅、h が車道からの高さ。正面（南）側に縁石が付く',
    defaults: { w: 40000, d: 2000, h: 150, color: '#b4b2ad' },
    build: ({ w, d, h }, mat) => {
      const curb = new THREE.MeshStandardMaterial({ color: '#cfcdc8', roughness: 0.85 });
      const tactile = new THREE.MeshStandardMaterial({ color: '#d9b43a', roughness: 0.8 });
      return [box(w, h, d - 150, 0, 0, -75, mat), box(w, h + 10, 150, 0, 0, d / 2 - 75, curb), box(w, 4, 300, 0, h, d / 2 - 600, tactile)];
    },
  },
  {
    type: 'crosswalk',
    label: '横断歩道',
    hint: '幅 w が横断歩道の幅（道路に沿った長さ）、奥行き d が車道の幅',
    defaults: { w: 4000, d: 6000, h: 3, color: '#e9e9e4' },
    build: ({ w, d, h }, mat) => {
      const out: THREE.Object3D[] = [];
      for (let z = -d / 2 + 450; z < d / 2 - 300; z += 900) out.push(box(w, h, 450, 0, 20, z, mat));
      for (const o of out) o.castShadow = false;
      return out;
    },
  },
  {
    type: 'stool',
    label: '丸椅子（スツール）',
    hint: '丸い座面と細い脚。w が座面の直径、h が座面の高さ',
    defaults: { w: 340, d: 340, h: 450, color: '#3a3b3d' },
    build: ({ w, h }, mat) => {
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 35, 32), mat);
      seat.position.y = h - 17;
      seat.castShadow = seat.receiveShadow = true;
      const out: THREE.Object3D[] = [seat];
      // 少し外へ開いた 4 本脚と、足掛けのリング
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h - 30, 8), black);
        leg.position.set(Math.cos(a) * w * 0.33, (h - 30) / 2, Math.sin(a) * w * 0.33);
        leg.rotation.set(Math.sin(a) * 0.06, 0, -Math.cos(a) * 0.06);
        out.push(leg);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(w * 0.34, 6, 6, 32), black);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = h * 0.4;
      out.push(ring);
      return out;
    },
  },
  {
    type: 'laundry-shelf',
    label: '造作棚（下に洗濯かご・前開きの扉）',
    hint: '背面を壁に付ける。一番下は棚板なしで床に洗濯かごを直接置き、前に開き戸。扉のすぐ上が洗濯物の投入口（あいている）。その上に「棚板の枚数」だけ棚板',
    defaults: { w: 1030, d: 450, h: 2300, color: '#4a3a30' },
    build: ({ w, d, h, count }, mat) => {
      // 下から: FL+0〜100 は足元のすき間、100〜600 が扉、600〜800 は扉なし（洗濯物の投入口）、FL+800 が 1 枚目の棚板。
      // 天板はなく、両側の板は高さ h（天井）まで（2026-10-25 ユーザー指定）
      const doorH = 600;
      const firstShelf = 800;
      const out: THREE.Object3D[] = [
        box(20, h, d, -w / 2 + 10, 0, 0, mat),
        box(20, h, d, w / 2 - 10, 0, 0, mat),
        box(w - 40, h, 8, 0, 0, -d / 2 + 4, mat),
      ];
      const n = Math.max(1, count ?? 3);
      for (let i = 0; i < n; i++) out.push(box(w - 40, 20, d - 10, 0, firstShelf + ((h - firstShelf) * i) / n, 5, mat));
      // 前開きの開き戸（左右 2 枚・観音開き）。上の端に指を掛けるくぼみ。下は床から 100 あける（足元のすき間）。
      // 外側の端を吊元にして手前へ開く。クリックした扉だけ開く（part）
      const dw = (w - 44) / 2;
      const gapBottom = 100;
      for (const s of [-1, 1]) {
        const leaf = new THREE.Group();
        leaf.position.set(s * (w / 2 - 22), 0, d / 2);
        leaf.add(box(dw, doorH - gapBottom - 2, 18, -s * (dw / 2 + 1), gapBottom, -9, mat));
        leaf.add(box(120, 10, 6, -s * (dw / 2 + 1), doorH - 30, 2, black));
        leaf.userData.door = { type: 'swing', angle: s * THREE.MathUtils.degToRad(100), t: 0, part: true };
        out.push(leaf);
      }
      // 床に直接置いた洗濯かご（扉の上のすき間から投げ入れる）
      const basket = new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.4, metalness: 0.6, wireframe: true });
      for (const x of [-w / 4, w / 4]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(w / 6, w / 7, 520, 16, 4, true), basket);
        b.position.set(x, 260, -20);
        b.userData.looseItem = true;
        out.push(b);
      }
      return out;
    },
  },
  {
    type: 'washer-faucet',
    label: '洗濯機用の蛇口',
    hint: '壁付け。背面を壁に付ける。座金・本体・上のレバー・下向きの吐水口。w は座金の幅、d は出幅、h は高さ',
    defaults: { w: 50, d: 45, h: 90, color: '#c9ccd0' },
    build: ({ d, h, w }, mat) => {
      mat.metalness = 0.8;
      mat.roughness = 0.3;
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 4, 16), mat);
      seat.rotation.x = Math.PI / 2;
      seat.position.set(0, h / 2, -d / 2 + 2);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, d - 4, 12), mat);
      body.rotation.x = Math.PI / 2;
      body.position.set(0, h / 2, 2);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 22, 12), mat);
      spout.position.set(0, h / 2 - 20, d / 2 - 10);
      return [seat, body, spout, box(10, 14, 10, 0, h / 2 + 10, d / 2 - 10, mat), box(10, 6, 34, 0, h / 2 + 24, d / 2 - 22, mat)];
    },
  },
  {
    type: 'washer-hose',
    label: '洗濯機の給水ホース',
    hint: '蛇口の吐水口から真下へ垂らす。z は下端、h は長さ',
    defaults: { w: 14, d: 14, h: 60, color: '#e9e9e6' },
    build: ({ w, h }, mat) => {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 8), mat);
      tube.position.y = h / 2;
      return [tube];
    },
  },
  {
    type: 'cable',
    label: 'ケーブル（LAN・光コード・電源コード）',
    hint: '線の太さは幅（w）。通る点は間取りファイルの path（平面図の x, y と床からの高さ）に書く。両端に差し込みの部分が付く',
    defaults: { w: 6, d: 6, h: 6, color: '#2f7fc1' },
    build: ({ x, y, z, w, path }, mat) => {
      if (!path || path.length < 2) return [];
      const pts = path.map(([px, py, pz]) => new THREE.Vector3(px - x, pz - (z ?? 0), py - y));
      // 角を半径 25 まで丸めながら、まっすぐな線でつなぐ
      const curve = new THREE.CurvePath<THREE.Vector3>();
      let from = pts[0];
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const r = Math.min(25, p.distanceTo(pts[i - 1]) / 2.2, p.distanceTo(pts[i + 1]) / 2.2);
        const a = p.clone().add(pts[i - 1].clone().sub(p).setLength(r));
        const b = p.clone().add(pts[i + 1].clone().sub(p).setLength(r));
        curve.add(new THREE.LineCurve3(from, a));
        curve.add(new THREE.QuadraticBezierCurve3(a, p, b));
        from = b;
      }
      curve.add(new THREE.LineCurve3(from, pts[pts.length - 1]));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 12, w / 2, 6), mat);
      const plug = (at: THREE.Vector3) => box(12, 10, 16, at.x, at.y - 5, at.z, mat);
      return [tube, plug(pts[0]), plug(pts[pts.length - 1])];
    },
  },
  {
    type: 'floor-drain',
    label: '排水口（床）',
    hint: '床に付ける丸い排水口とふた。w が直径',
    defaults: { w: 150, d: 150, h: 4, color: '#9a9c9e' },
    build: ({ w, h }, mat) => {
      mat.metalness = 0.6;
      mat.roughness = 0.4;
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 24), mat);
      plate.position.y = h / 2;
      const slot = new THREE.MeshStandardMaterial({ color: '#2a2a2b', roughness: 0.7 });
      return [plate, ...[-1, 0, 1].map((k) => box(w * 0.5, 1, 6, 0, h, k * 18, slot))];
    },
  },
  {
    type: 'step-stool',
    label: '踏み台（小さな脚立）',
    hint: '床に置く 2 段の踏み台。アルミの脚と踏み板',
    defaults: { w: 400, d: 330, h: 600, color: '#b9bcbf' },
    build: ({ w, d, h }, mat) => {
      mat.metalness = 0.5;
      mat.roughness = 0.45;
      const tread = new THREE.MeshStandardMaterial({ color: '#2c2d2f', roughness: 0.8 });
      const leg = (sx: number, z: number) => box(24, h - 20, 16, sx * (w / 2 - 12), 0, z, mat);
      return [
        box(w - 20, 20, d * 0.5, 0, h - 20, -d * 0.2, tread),
        box(w - 20, 20, d * 0.4, 0, h * 0.5, d * 0.25, tread),
        ...[-1, 1].flatMap((sx) => [leg(sx, -d / 2 + 8), leg(sx, -d * 0.05), box(24, h * 0.5, 16, sx * (w / 2 - 12), 0, d / 2 - 8, mat)]),
      ];
    },
  },
  {
    type: 'color-box',
    label: '収納棚（側板・背板・棚板の箱。Nクリック、本棚など）',
    hint: '背面を壁に付ける。「数」が段数（棚板は等分）',
    defaults: { w: 591, d: 394, h: 881, color: '#6e4f36' },
    build: ({ w, d, h, count, openBottom }, mat) => {
      const n = Math.max(1, count ?? 3);
      const t = 18;
      const out: THREE.Object3D[] = [box(t, h, d, -w / 2 + t / 2, 0, 0, mat), box(t, h, d, w / 2 - t / 2, 0, 0, mat), box(w - 2 * t, h, 4, 0, 0, -d / 2 + 2, mat)];
      for (let i = openBottom ? 1 : 0; i <= n; i++) out.push(box(w - 2 * t, t, d - 4, 0, ((h - t) * i) / n, 2, mat));
      return out;
    },
  },
  {
    type: 'outdoor-unit-shade',
    label: '室外機の日陰カバー',
    hint: '室外機の上に載せる日よけの板。z は室外機の上端。w・d は板の大きさ、h は板の高さ（脚を含む）',
    defaults: { w: 900, d: 420, h: 70, color: '#3a3b3d' },
    build: ({ w, d, h }, mat) => {
      const top = box(w, 12, d, 0, h - 12, 0, mat);
      top.rotation.x = 0.05;
      return [top, ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(16, h - 12, 16, sx * (w / 2 - 60), 0, sz * (d / 2 - 70), mat)))];
    },
  },
  {
    type: 'pet-fence',
    label: 'ペットの脱走防止フェンス',
    hint: '床に立てる柵。w が長さ、h が高さ。細い縦の棒と上下の横の棒',
    defaults: { w: 1200, d: 20, h: 1000, color: '#2a2a2b' },
    build: ({ w, h }, mat) => {
      const out: THREE.Object3D[] = [box(w, 16, 16, 0, 0, 0, mat), box(w, 16, 16, 0, h - 16, 0, mat)];
      const n = Math.max(2, Math.round(w / 60));
      for (let i = 0; i <= n; i++) out.push(box(6, h, 6, -w / 2 + 3 + ((w - 6) * i) / n, 0, 0, mat));
      return out;
    },
  },
  {
    type: 'paper-holder',
    label: 'トイレットペーパーホルダー',
    hint: '壁付け。背面を壁に付け、「床からの高さ」で下端の高さを決める',
    defaults: { w: 150, d: 125, h: 110, color: '#c9ccd0' },
    build: ({ w, d, h }, mat) => {
      mat.metalness = 0.8;
      mat.roughness = 0.3;
      const paper = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, w - 30, 24), new THREE.MeshStandardMaterial({ color: '#fbfbf9', roughness: 0.9 }));
      paper.rotation.z = Math.PI / 2;
      paper.position.set(0, h - 70, 10);
      return [box(w, 6, d, 0, h - 6, 0, mat), box(w, h, 6, 0, 0, -d / 2 + 3, mat), box(6, 60, 60, -w / 2 + 3, h - 66, -d / 2 + 36, mat), box(6, 60, 60, w / 2 - 3, h - 66, -d / 2 + 36, mat), paper];
    },
  },
  {
    type: 'holdin-paper-holder',
    label: 'ペーパーホルダー（収納付き・エア・リゾーム HOLDIN）',
    hint: '壁付け。上は棚の天板、片方の端にふた付きの収納、天板の下にペーパー。count 1 = シングル（幅 325）、2 = ダブル（幅 463）。奥行 115・高さ 145。収納は右の端（「左右反転」で左）',
    defaults: { w: 325, d: 115, h: 145, color: '#1d1d1f' },
    build: ({ w, d, h, count, flip }, mat) => {
      mat.roughness = 0.55;
      const s = flip ? -1 : 1;
      const boxW = 90;
      const t = 3;
      const out: THREE.Object3D[] = [
        // 天板・背板と、端の収納（ふた付きの箱）
        box(w - boxW, t, d, -s * (boxW / 2), h - t, 0, mat),
        box(w - boxW, 40, t, -s * (boxW / 2), h - 40, -d / 2 + t / 2, mat),
        box(boxW, h, d, s * (w / 2 - boxW / 2), 0, 0, mat),
      ];
      // ペーパー（天板の下に吊る）と左右の受け
      const n = Math.max(1, count ?? 1);
      const span = w - boxW;
      const rollW = 114;
      const paperMat = new THREE.MeshStandardMaterial({ color: '#fbfbf9', roughness: 0.9 });
      for (let i = 0; i < n; i++) {
        const cx = -s * (boxW / 2) + (i - (n - 1) / 2) * (span / n);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, rollW, 16), paperMat);
        p.rotation.z = Math.PI / 2;
        p.position.set(cx, h - t - 60, 5);
        out.push(p);
      }
      out.push(box(t, 50, d - 20, -s * (w / 2 - t / 2), h - 50, 5, mat));
      return out;
    },
  },
  {
    type: 'ceiling-vent',
    label: '換気口（sumika などの全館換気）',
    hint: '天井付けなら「床からの高さ」を天井高に。「左右反転」にすると床に置くガラリ（sumika の吸気口・排気口は床に付く）',
    defaults: { w: 150, d: 150, h: 10, color: '#eeeeec' },
    build: ({ w, d, flip }, mat) => {
      const slot = new THREE.MeshStandardMaterial({ color: '#3a3a3a', roughness: 0.8 });
      // 床のガラリは床から 4 だけ出る枠と、上を向いたすき間
      const y = flip ? 0 : -5;
      const sy = flip ? 4.5 : -6;
      const out: THREE.Object3D[] = [box(w, flip ? 4 : 5, d, 0, y, 0, mat)];
      for (let i = 0; i < 5; i++) out.push(box(w - 24, 1, 10, 0, sy, -d / 2 + 22 + ((d - 44) * i) / 4, slot));
      return out;
    },
  },
  {
    type: 'iron-fence-rods',
    label: 'アイアンの突っ張り棒＋アイアンフェンス',
    hint: '背面を壁に付ける。床から天井（h）まで突っ張る黒い角の棒を「本数」だけ等間隔に立て、棒の間にエキスパンドメタル風の網のパネル（天井から 100 下〜1050 下）と小さな棚を掛ける',
    defaults: { w: 1250, d: 45, h: 2100, color: '#1f1f20' },
    build: ({ w, d, h, count }, mat) => {
      const n = Math.max(2, count ?? 3);
      const post = 30;
      const pitch = (w - post) / (n - 1);
      const px = Array.from({ length: n }, (_, i) => -w / 2 + post / 2 + pitch * i);
      const out: THREE.Object3D[] = px.map((x) => box(post, h, post, x, 0, -d / 2 + post / 2, mat));
      const top = h - 100;
      const bottom = h - 1050;
      const mz = -d / 2 + post + 6;
      for (let i = 0; i < n - 1; i++) {
        const cx = (px[i] + px[i + 1]) / 2;
        const pw = pitch - post - 10;
        // 外枠
        out.push(box(pw, 12, 8, cx, top - 12, mz, mat), box(pw, 12, 8, cx, bottom, mz, mat));
        for (const s of [-1, 1]) out.push(box(12, top - bottom, 8, cx + s * (pw / 2 - 6), bottom, mz, mat));
        // 網（縦と横の細い桟・ピッチ 60）
        for (let x = -pw / 2 + 60; x < pw / 2 - 30; x += 60) out.push(box(3, top - bottom, 3, cx + x, bottom, mz, mat));
        for (let y = bottom + 60; y < top - 30; y += 60) out.push(box(pw, 3, 3, cx, y, mz, mat));
        // 網に掛けた小さな棚（左のパネルは上、ほかは下寄り）
        const sy = i === 0 ? top - 330 : bottom + 300;
        out.push(box(pw * 0.6, 4, 120, cx, sy, mz + 64, mat), box(pw * 0.6, 30, 3, cx, sy, mz + 123, mat));
      }
      return out;
    },
  },
  {
    type: 'intake-pipe',
    label: '屋外給気口（基礎から立ち上がる管）',
    hint: '外の地面に立てる。基礎を貫通した VU150 の管をエルボで上へ立ち上げ、上に特殊フィルターカバー（マーベックス SS の屋外給気口。h は地面からの高さ）',
    defaults: { w: 230, d: 230, h: 872, color: '#d9d8d4' },
    build: ({ w, h }, mat) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(82, 82, h - 290, 20), mat);
      pipe.position.y = (h - 290) / 2;
      const cover = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 290, 20), mat);
      cover.position.y = h - 145;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 + 8, w / 2 + 8, 12, 20), mat);
      cap.position.y = h + 6;
      return [pipe, cover, cap];
    },
  },
  {
    type: 'vent-hood',
    label: '屋外排気口（壁・基礎のフード）',
    hint: '壁付け。背面を壁（基礎）に付ける。四角い台と、下が開いた丸いフード',
    defaults: { w: 200, d: 120, h: 200, color: '#d9d8d4' },
    build: ({ w, d, h }, mat) => {
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.42, d - 15, 20, 1, false, 0, Math.PI), mat);
      hood.rotation.x = Math.PI / 2;
      hood.rotation.z = -Math.PI / 2;
      hood.position.set(0, h * 0.45, (d - 15) / 2 - d / 2 + 15);
      return [box(w, h, 15, 0, 0, -d / 2 + 7.5, mat), hood];
    },
  },
  {
    type: 'sumika-exhaust',
    label: '床の排気口（sumika 室内排気口・丸形）',
    hint: '床に置く。マーベックス sumika の床用 室内排気口 KGR-SHW-0008（直径 135・床から出る縁 6、同心円の格子と十字の桟）。色は 7 色（ウォークスルーでクリックして選べる）',
    defaults: { w: 135, d: 135, h: 6, color: '#7a7a79' },
    build: ({ w }, mat) => {
      mat.roughness = 0.55;
      const r = w / 2;
      const dark = new THREE.MeshStandardMaterial({ color: '#1e1e1e', roughness: 0.9 });
      const out: THREE.Object3D[] = [];
      // 縁（外周の平らな輪）と、中の暗いすき間
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 5, 48), mat);
      rim.position.y = 2.5;
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(r - 14, r - 14, 1, 48), dark);
      hole.position.y = 5.2;
      out.push(rim, hole);
      // 同心円の格子（4 重）と真ん中の丸、十字の桟
      for (const k of [0.25, 0.45, 0.65, 0.85]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry((r - 14) * k, 2.2, 6, 48), mat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 5.5;
        out.push(ring);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 2, 20), mat);
      hub.position.y = 5.8;
      out.push(hub);
      for (const a of [0, Math.PI / 2]) {
        const rib = box(2 * (r - 14), 1.5, 3, 0, 5, 0, mat);
        rib.rotation.y = a;
        out.push(rib);
      }
      for (const o of out) o.receiveShadow = true;
      return out;
    },
  },
  {
    type: 'aircon',
    label: 'エアコン（壁掛け）',
    hint: '背面を壁に付け、「床からの高さ」で下端の高さを決める（上端は天井から 50〜100 下）。variant: pipe-left / pipe-right で、その側の下に横の壁へ向かう配管カバー（100）と、上にコンセントへのコード',
    defaults: { w: 798, d: 250, h: 295, color: '#f4f4f2' },
    build: ({ w, d, h, variant }, mat) => {
      mat.roughness = 0.35;
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, 45), mat);
      body.position.y = h / 2;
      body.castShadow = body.receiveShadow = true;
      const dark = new THREE.MeshStandardMaterial({ color: '#2b2c2e', roughness: 0.6 });
      // 下の吹出口とルーバー、運転ランプ
      const out: THREE.Object3D[] = [body, box(w - 90, 46, 30, 0, 18, d / 2 - 40, dark), box(w - 100, 8, 40, 0, 40, d / 2 - 25, mat), box(40, 6, 2, w / 2 - 90, h * 0.45, d / 2 + 1, glow('#9fe0ff', 1))];
      if (variant === 'pipe-left' || variant === 'pipe-right') {
        // 本体の下の端から横の壁へ入る配管カバーと、本体の上の端からコンセントへ行くコード
        const s = variant === 'pipe-left' ? -1 : 1;
        const cover = new THREE.MeshStandardMaterial({ color: '#efeeea', roughness: 0.5 });
        out.push(box(120, 75, 70, s * (w / 2 + 40), 10, -d / 2 + 35, cover), box(50, 6, 6, s * (w / 2 + 25), h - 45, -d / 2 + 10, cover));
      }
      return out;
    },
  },
  {
    type: 'digital-piano',
    label: '電子ピアノ（アップライト型）',
    hint: '背面を壁に付ける。正面が鍵盤側（Roland RP107 は 幅1378・奥行410・高さ982）',
    defaults: { w: 1378, d: 410, h: 982, color: '#3b2620' },
    build: ({ w, d, h }, mat) => {
      const keyTop = 790;
      const white = new THREE.MeshStandardMaterial({ color: '#f5f3ee', roughness: 0.35 });
      const blackKey = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.3 });
      const gold = new THREE.MeshStandardMaterial({ color: '#c9a95c', roughness: 0.3, metalness: 0.9 });
      const keyD = 150;
      const out: THREE.Object3D[] = [
        // 両側の脚（側板）。床から鍵盤の下まで、前に少し出る
        box(36, keyTop - 40, d - 40, -w / 2 + 18, 0, 20, mat),
        box(36, keyTop - 40, d - 40, w / 2 - 18, 0, 20, mat),
        // 鍵盤の下の本体と、鍵盤の奥のケース（ふたは奥へスライドして開いた状態）
        box(w, 90, d, 0, keyTop - 110, 0, mat),
        box(w, h - 110 - keyTop, d - keyD - 20, 0, keyTop - 20, -(keyD + 20) / 2, mat),
        // 鍵盤の両側の拍子木
        box(45, 60, keyD + 20, -w / 2 + 22, keyTop - 20, d / 2 - (keyD + 20) / 2, mat),
        box(45, 60, keyD + 20, w / 2 - 22, keyTop - 20, d / 2 - (keyD + 20) / 2, mat),
        // 白鍵の面
        box(w - 90, 22, keyD, 0, keyTop - 22, d / 2 - keyD / 2 - 5, white),
        // 前の幕板（足元）とペダル 3 本
        box(w - 72, 520, 16, 0, 60, -d / 2 + 60, mat),
        // 譜面台
        box(w * 0.55, 110, 14, 0, h - 110, -d / 2 + 140, mat),
      ];
      // 黒鍵（オクターブに 5 本）。88 鍵 = 白鍵 52 本
      const kw = (w - 90) / 52;
      for (let i = 0; i < 52; i++) {
        out.push(box(1, 22.5, keyD, -(w - 90) / 2 + kw * i, keyTop - 22, d / 2 - keyD / 2 - 5, blackKey));
        const n = (i + 5) % 7; // A から始まる
        if (i < 51 && n !== 2 && n !== 6) out.push(box(kw * 0.55, 14, keyD * 0.62, -(w - 90) / 2 + kw * (i + 1), keyTop, d / 2 - 5 - keyD + (keyD * 0.62) / 2, blackKey));
      }
      for (const x of [-60, 0, 60]) out.push(box(28, 14, 70, x, 50, -d / 2 + 100, gold));
      return out;
    },
  },
  {
    type: 'sofa-l',
    label: 'ソファ（L字・コーナー）',
    hint: '背面が w の長さ。座面の低い、ぽってりしたモジュール型。L 字の短い側（カウチ）は右端（「左右反転」で左端）で、前への出幅が chaise（mm）',
    defaults: { w: 2400, d: 950, h: 720, color: '#5f5e5c' },
    build: ({ w, d, h, flip, chaise }, mat, sub) => {
      const s = flip ? -1 : 1;
      const base = 260;
      const seat = 140;
      const backD = 230;
      const arm = 230;
      const cw = 950;
      const cl = Math.max(d, chaise ?? d * 1.7);
      const out: THREE.Object3D[] = [];
      const soft = (bw: number, bh: number, bd: number, x: number, y: number, z: number, m = mat) => {
        const c = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, bd, 3, Math.min(40, bh / 2 - 1)), m);
        c.position.set(x, y + bh / 2, z);
        c.castShadow = c.receiveShadow = true;
        return c;
      };
      // 台座（背面の長い側）とカウチの台座
      out.push(soft(w, base, d, 0, 0, 0, sub));
      const cx = s * (w / 2 - cw / 2);
      out.push(soft(cw, base, cl - d + 5, cx, 0, d / 2 + (cl - d) / 2 - 2, sub));
      // 背もたれ（長い側だけ）と、カウチと反対の端のひじ掛け
      out.push(soft(w - arm, h - base, backD, (-s * arm) / 2, base, -d / 2 + backD / 2));
      out.push(soft(arm, 560 - base, d, -s * (w / 2 - arm / 2), base, 0));
      // 座面のクッション（長い側は 2〜3 個に分ける）
      const seatW = w - arm - cw;
      const n = Math.max(1, Math.round(seatW / 800));
      for (let i = 0; i < n; i++) {
        const x = -s * (w / 2 - arm) + s * (seatW * (i + 0.5)) / n;
        out.push(soft(seatW / n - 8, seat, d - backD - 10, x, base, backD / 2 + 5));
      }
      out.push(soft(cw - 8, seat, cl - backD - 10, cx, base, -d / 2 + backD + (cl - backD) / 2));
      // 背当てのクッション
      for (let i = 0; i < n + 1; i++) {
        const x = -s * (w / 2 - arm) + s * ((w - arm) * (i + 0.5)) / (n + 1);
        const c = soft((w - arm) / (n + 1) - 30, 380, 140, x, base + seat, -d / 2 + backD + 60);
        c.rotation.x = -0.18;
        out.push(c);
      }
      return out;
    },
  },
  {
    type: 'dining-table-frame',
    label: 'ダイニングテーブル（石目の天板・黒いフレーム）',
    hint: '天板は「面材」で素材を貼る（大理石調など）。脚と幕板は細い黒いフレーム',
    defaults: { w: 1400, d: 850, h: 720, color: '#c9c6c1' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.35;
      const top = 20;
      const leg = 40;
      const out: THREE.Object3D[] = [box(w, top, d, 0, h - top, 0, mat)];
      // 幕板（天板の下の細いフレーム）
      out.push(box(w - 120, 40, leg, 0, h - top - 40, -d / 2 + 60, black), box(w - 120, 40, leg, 0, h - top - 40, d / 2 - 60, black));
      out.push(box(leg, 40, d - 120, -w / 2 + 60, h - top - 40, 0, black), box(leg, 40, d - 120, w / 2 - 60, h - top - 40, 0, black));
      for (const x of [-w / 2 + 60, w / 2 - 60]) for (const z of [-d / 2 + 60, d / 2 - 60]) out.push(box(leg, h - top, leg, x, 0, z, black));
      return out;
    },
  },
  {
    type: 'ceramic-ext-table',
    label: 'ダイニングテーブル（セラミック天板・伸長式・黒いスチール脚）',
    hint: '家具のきむら のびーるセラミック: 幅 1400（片側だけ伸びて 1800）・奥行 805・高さ 720。天板は 6mm セラミック＋6mm 強化ガラス、脚は角の 4 本（脚の内のり 1230×710）。+x の側が脚ごと伸びる（クリックで伸ばす・縮める）',
    defaults: { w: 1400, d: 805, h: 720, color: '#2a2a2b' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.3;
      const steel = new THREE.MeshStandardMaterial({ color: '#1b1b1c', roughness: 0.5, metalness: 0.4 });
      const top = 12;
      const leg = 50;
      const out: THREE.Object3D[] = [box(w, top, d, 0, h - top, 0, mat)];
      // 天板の下の黒い幕板（スライドレール）と、動かない側（−x）の脚
      out.push(box(w - 160, 50, 30, 0, h - top - 50, -d / 2 + 70, steel), box(w - 160, 50, 30, 0, h - top - 50, d / 2 - 70, steel));
      for (const z of [-d / 2 + 25 + 22, d / 2 - 25 - 22]) out.push(box(leg, h - top, leg, -w / 2 + 60, 0, z, steel));
      // 伸びる側（+x）: 脚ごと 400 スライドし、天板の下にしまってある延長の板（400）が出てくる。クリックで伸ばす・縮める
      const ext = new THREE.Group();
      for (const z of [-d / 2 + 25 + 22, d / 2 - 25 - 22]) ext.add(box(leg, h - top, leg, w / 2 - 60, 0, z, steel));
      ext.add(box(400, top - 1, d - 2, w / 2 - 200, h - top + 0.5, 0, mat));
      ext.add(box(400, 50, 30, w / 2 - 200, h - top - 50, -d / 2 + 70, steel), box(400, 50, 30, w / 2 - 200, h - top - 50, d / 2 - 70, steel));
      ext.userData.door = { type: 'slide', dx: 400, x0: 0, t: 0 };
      out.push(ext);
      return out;
    },
  },
  {
    type: 'curve-back-chair',
    label: 'ダイニングチェア（曲げた背もたれ・細いスチール脚）',
    hint: '家具のきむら のびーるセラミックのチェア: 幅 520・奥行 660・高さ 720・座面 440。背もたれと座面の間に約 13cm のすき間（肘を掛けられる）。正面が座る側。色は座面と背もたれ（PVC）',
    defaults: { w: 520, d: 660, h: 720, color: '#1e1e1f' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.45;
      const steel = new THREE.MeshStandardMaterial({ color: '#1b1b1c', roughness: 0.5, metalness: 0.4 });
      const seatY = 440;
      const out: THREE.Object3D[] = [];
      // 座面
      const seat = new THREE.Mesh(new RoundedBoxGeometry(w - 40, 50, d - 200, 3, 18), mat);
      seat.position.set(0, seatY - 25, 40);
      out.push(seat);
      // 背もたれ: 後ろで丸く曲がって左右へ回り込む帯（高さ 130、座面の 130 上から）
      const r = (w - 20) / 2;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 130, 40, 1, true, Math.PI / 2 - 0.35, Math.PI + 0.7), mat);
      band.material = mat.clone();
      (band.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      band.scale.z = 0.75;
      band.position.set(0, h - 65, -d / 2 + r * 0.75 + 10);
      out.push(band);
      // 背もたれの両端から前へ伸びる肘掛け（テーブルの天板に引っ掛けられる）
      for (const sx of [-1, 1]) out.push(roundBox(40, 30, 260, sx * (r - 20), h - 100, -d / 2 + r * 0.75 + 10 + 130, 8, mat));
      // 細い脚（前は少し前へ、後ろは後ろへ開く）と、背もたれを支える後ろの立ち上がり
      for (const sx of [-1, 1]) {
        out.push(rod([sx * (w / 2 - 40), 0, d / 2 - 60], [sx * (w / 2 - 50), seatY - 50, d / 2 - 120], 18, steel));
        out.push(rod([sx * (w / 2 - 40), 0, -d / 2 + 40], [sx * (w / 2 - 50), seatY - 50, -d / 2 + 140], 18, steel));
        out.push(rod([sx * (w / 2 - 50), seatY - 50, -d / 2 + 140], [sx * (r - 10), h - 130, -d / 2 + 110], 16, steel));
      }
      out.push(rod([-(w / 2 - 50), seatY - 50, d / 2 - 120], [w / 2 - 50, seatY - 50, d / 2 - 120], 16, steel), rod([-(w / 2 - 50), seatY - 50, -d / 2 + 140], [w / 2 - 50, seatY - 50, -d / 2 + 140], 16, steel));
      for (const m of out) m.castShadow = true;
      return out;
    },
  },
  {
    type: 'dining-chair',
    label: 'ダイニングチェア（黒いフレーム・布張り）',
    hint: '正面が座る側。色は座面と背もたれの布の色',
    defaults: { w: 460, d: 520, h: 820, color: '#cfc4b6' },
    build: ({ w, d, h }, mat) => {
      mat.roughness = 0.95;
      const seatY = 430;
      const l = 32;
      const out: THREE.Object3D[] = [];
      // 前脚と、背もたれまで立ち上がる後ろ脚
      for (const x of [-w / 2 + l / 2, w / 2 - l / 2]) {
        out.push(box(l, seatY, l, x, 0, d / 2 - l / 2, black));
        const back = box(l, h, l, x, 0, -d / 2 + l / 2, black);
        back.rotation.x = -0.06;
        out.push(back);
      }
      // 座面のフレームとクッション、背もたれのクッション
      out.push(box(w, 30, d, 0, seatY - 30, 0, black));
      out.push(new THREE.Mesh(new RoundedBoxGeometry(w - 30, 60, d - 40, 3, 20), mat));
      out[out.length - 1].position.set(0, seatY + 30, 10);
      const pad = new THREE.Mesh(new RoundedBoxGeometry(w - 50, 330, 50, 3, 20), mat);
      pad.position.set(0, h - 230, -d / 2 + 40);
      pad.rotation.x = -0.1;
      out.push(pad);
      for (const m of out) m.castShadow = true;
      return out;
    },
  },
  {
    type: 'bath-faucet',
    label: '浴室の水栓（TOTO スッキリ棚水栓）',
    hint: '背面を壁に付ける。横長のサーモスタット混合水栓（左が温度、右が切替のハンドル）の上に白い棚が載る形。w は棚の幅（W300 など）',
    defaults: { w: 300, d: 130, h: 90, color: '#d6d8da' },
    build: ({ w, d }, mat) => {
      mat.metalness = 0.9;
      mat.roughness = 0.18;
      const white = new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.3 });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, w - 20, 24), mat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 30, -d / 2 + 60);
      const out: THREE.Object3D[] = [bar];
      // 両端のハンドル（左: 温度の目盛り付きダイヤル、右: 切替）
      for (const s of [-1, 1]) {
        const dial = new THREE.Mesh(new THREE.CylinderGeometry(32, 32, 46, 28), mat);
        dial.rotation.z = Math.PI / 2;
        dial.position.set(s * (w / 2 + 12), 30, -d / 2 + 60);
        out.push(dial, box(4, 10, 3, s * (w / 2 + 12), 52, -d / 2 + 92, s < 0 ? new THREE.MeshStandardMaterial({ color: '#c23b3b' }) : black));
      }
      // 吐水口（真ん中から下向き）と、上に載る白い棚（角の丸い板）
      out.push(box(40, 26, 30, 0, 0, -d / 2 + 95, mat));
      const shelf = new THREE.Mesh(new RoundedBoxGeometry(w + 60, 16, d, 3, 7), white);
      shelf.position.set(0, 72, 0);
      shelf.castShadow = true;
      out.push(shelf);
      return out;
    },
  },
  {
    type: 'slide-bar',
    label: 'シャワーのスライドバー',
    hint: '背面を壁に付ける。h がバーの長さ。シャワーを掛けるホルダーは上のほう',
    defaults: { w: 40, d: 60, h: 900, color: '#d6d8da' },
    build: ({ h, d }, mat) => {
      mat.metalness = 0.9;
      mat.roughness = 0.18;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, h, 16), mat);
      bar.position.set(0, h / 2, -d / 2 + 35);
      return [bar, box(36, 40, 35, 0, 0, -d / 2 + 17, mat), box(36, 40, 35, 0, h - 40, -d / 2 + 17, mat), box(46, 60, 40, 0, h * 0.8, -d / 2 + 40, mat)];
    },
  },
  {
    type: 'hand-shower',
    label: 'ハンドシャワー（TOTO コンフォートウエーブ）',
    hint: 'スライドバーのホルダーに掛けた状態。z はヘッドの中心の高さ。白い本体に丸いヘッドとメッキの縁、下にホース',
    defaults: { w: 110, d: 60, h: 260, color: '#f2f2f0' },
    build: ({ w, h }, mat) => {
      mat.roughness = 0.3;
      const chrome = new THREE.MeshStandardMaterial({ color: '#d6d8da', roughness: 0.15, metalness: 0.9 });
      // 少し前に傾けたヘッド（散水板は手前を向く）と、下へ伸びる持ち手
      const head = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 26, 32), mat);
      disc.rotation.x = Math.PI / 2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(w / 2, 4, 8, 32), chrome);
      ring.position.z = 13;
      const plate = new THREE.Mesh(new THREE.CircleGeometry(w / 2 - 8, 32), new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.35, metalness: 0.5 }));
      plate.position.z = 13.5;
      head.add(disc, ring, plate);
      head.rotation.x = 0.25;
      head.position.set(0, 0, 40);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(15, 13, h - w / 2, 16), mat);
      grip.position.set(0, -(h - w / 2) / 2 - w / 2 + 10, 30);
      grip.rotation.x = 0.15;
      // 持ち手の下からホースが棚の手前に垂れて、水栓の右端（切替ハンドルの横）につながる。
      // 水栓の右端の位置は、浴室の配置（水栓 FL+850・シャワー FL+1720）に合わせた相対位置（mm）
      const [hx, hy, hz] = [170, -840, 30];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -h + 20, 25),
        new THREE.Vector3(0, -h - 200, 150),
        new THREE.Vector3(hx * 0.4, hy - 20, 200),
        new THREE.Vector3(hx + 30, hy - 40, 120),
        new THREE.Vector3(hx, hy, hz),
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 7, 8), chrome);
      for (const m of [disc, grip, hose]) m.castShadow = true;
      return [head, grip, hose];
    },
  },
  {
    type: 'bed-wood',
    label: 'ベッド（木の枠・キャビネットのヘッドボード付き）',
    hint: '正面が足元。フランスベッド アニバーサリー70C（シングル 幅980・長さ2090・ヘッドボードの高さ850）のような、ナチュラルの木の枠と角材の脚（足元側に 2 本）、頭側に照明の入った棚のくぼみがあるヘッドボード（床まで下りる板）。脚 173・マットレスの厚さ 250。h はマットレスの上面の高さ。木目は「面材」で指定',
    defaults: { w: 980, d: 2090, h: 510, color: '#c9b08f' },
    build: ({ w, d, h }, mat) => {
      // ヘッドボードの厚さ 141（アニバーサリー70C の実物を測った値）
      const hbD = 141;
      const hbH = 850;
      // 脚は 173（実物を測った値）、マットレスの厚さは 250。h はマットレスの上面なので、床板の高さは h − 250
      const legH = 173;
      const frameTop = h - 250;
      const z0 = -d / 2 + hbD;
      const len = d - hbD;
      const white = new THREE.MeshStandardMaterial({ color: '#f3f2ee', roughness: 0.95 });
      const out: THREE.Object3D[] = [];
      // 足元側の 2 本の脚（枠と同じナチュラルの木・角材）。頭側はヘッドボードの板が床まで下りて脚を兼ねる
      const leg = 45;
      for (const x of [-w / 2 + leg / 2 + 30, w / 2 - leg / 2 - 30]) out.push(box(leg, legH, leg, x, 0, d / 2 - 110, mat));
      // 木の枠（床板の周りの框）
      out.push(box(w, frameTop - legH, len, 0, legH, z0 + len / 2, mat));
      // マットレス
      const mattress = new THREE.Mesh(new RoundedBoxGeometry(w - 10, h - frameTop, len - 10, 3, 35), white);
      mattress.position.set(0, frameTop + (h - frameTop) / 2, z0 + len / 2);
      mattress.castShadow = mattress.receiveShadow = true;
      out.push(mattress);
      // ヘッドボード（床から高さ 850 の板）。上のほうの真ん中に、照明の入った角の丸い棚のくぼみ
      const zc = -d / 2 + hbD / 2;
      const nw = w * 0.46;
      const [nb, nt] = [hbH - 245, hbH - 115];
      const side = (w - nw) / 2;
      out.push(
        box(w, nb, hbD, 0, 0, zc, mat),
        box(w, hbH - nt, hbD, 0, nt, zc, mat),
        box(side, nt - nb, hbD, -w / 2 + side / 2, nb, zc, mat),
        box(side, nt - nb, hbD, w / 2 - side / 2, nb, zc, mat),
        // くぼみの奥（深さ 80）と、上に隠した照明
        box(nw, nt - nb, hbD - 80, 0, nb, -d / 2 + (hbD - 80) / 2, mat),
        box(nw - 30, 6, 20, 0, nt - 10, -d / 2 + hbD - 70, glow(WARM, 1.2)),
      );
      return out;
    },
  },
  {
    type: 'box',
    label: 'その他（箱）',
    defaults: { w: 600, d: 600, h: 600, color: '#b5b0a8' },
    build: ({ w, d, h, flap, rise, doorAngles }, mat) => {
      if (rise) {
        // 斜めの板: 長さ = 水平 d と高さ rise の斜辺。正面（+z）の端の下面が z、背面の端が rise 上がる
        const tilt = new THREE.Group();
        tilt.add(box(w, h, Math.hypot(d, rise), 0, 0, 0, mat));
        tilt.rotation.x = Math.atan2(rise, d);
        tilt.position.y = rise / 2;
        return [tilt];
      }
      if (flap !== 'up') return [box(w, h, d, 0, 0, 0, mat)];
      // 上の辺を軸に、下の端が正面（+z）へ上がるように開く（クリックで開け閉め）。開く角度は doorAngles[0]（省略時 100°）
      const leaf = new THREE.Group();
      leaf.position.y = h;
      leaf.add(box(w, h, d, 0, -h, 0, mat));
      leaf.userData.door = { type: 'flap', angle: -THREE.MathUtils.degToRad(doorAngles?.[0] ?? 100), t: 0 };
      return [leaf];
    },
  },
];

const byType = new Map(FURNITURE_TYPES.map((t) => [t.type, t]));

export function getFurnitureType(type: string): FurnitureType {
  return byType.get(type) ?? byType.get('box')!;
}

/** 家具を1つ組み立てる。戻り値は平面図の位置・回転を反映済み（mm 単位）。 */
export function buildFurniture(f: Furniture): THREE.Group {
  const mat = new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.75 });
  const subColor = new THREE.Color(f.color).offsetHSL(0, -0.1, -0.25);
  const sub = new THREE.MeshStandardMaterial({ color: subColor, roughness: 0.6 });
  const g = new THREE.Group();
  const t = getFurnitureType(f.type);
  for (const o of t.build(f, mat, sub)) g.add(o);
  // Web 版（スマホ・iPad）は重いので照明器具の光を作らない（器具の形だけ）
  if (!WEB) for (const o of t.lights?.(f) ?? []) g.add(o);
  // 面材の指定があれば、色の代わりに素材のテクスチャを実寸で貼る
  if (f.material && getMaterialDef(f.material)) {
    const surfaceId = f.material;
    const surface = getMaterial(surfaceId);
    g.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === mat) {
        if (o.geometry instanceof THREE.BoxGeometry) {
          boxUVsInMm(o.geometry);
          // 木目の素材は、±x の側面の木目を下面・上面と同じ向き（z の方向）にそろえる（下がり天井の板の縁など）
          // grain: 'x' なら、正面・背面・上面・下面の木目を横（x の方向）にする（壁に横に付ける細長い板など）
          if (f.grain === 'x') woodAlongX(o.geometry);
          else if (/木目|柾目|板張り/.test(getMaterialDef(surfaceId)?.name ?? '')) woodSidesAlongZ(o.geometry);
          // 床材（タイルなど）を貼った箱の側面は、床と同じ平面図の座標で目地をそろえる（段差の立ち上がり）
          if (surfaceId.startsWith('floor-') && f.rotation % 360 === 0) alignSidesToPlan(o.geometry, f.x + o.position.x, f.y + o.position.z);
        }
        o.material = surface;
      }
    });
  }
  if (SMALL_ITEM_TYPES.has(f.type)) lowPoly(g);
  mergeStatic(g);
  g.position.set(f.x, f.z ?? 0, f.y);
  // 平面図で時計回り = 上から見て時計回り = three.js の y 軸まわりで負の回転
  g.rotation.y = -THREE.MathUtils.degToRad(f.rotation);
  g.userData.furnitureId = f.id;
  g.userData.furnitureType = f.type;
  // ウォークスルーで上り下りできる物（階段）
  g.userData.walkable = ['stairs', 'stairs-box', 'winder-stairs'].includes(f.type);
  return g;
}

/**
 * 小さい物を軽い形にする: 角の丸い箱はただの箱に、球・円柱・輪は分割を少なくし、影を落とさない（のっぺりしてよい。2026-10-24 ユーザー指定）
 */
function lowPoly(g: THREE.Group) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = false;
    const geo = m.geometry;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = (geo as unknown as { parameters: any }).parameters;
    let next: THREE.BufferGeometry | null = null;
    if (geo instanceof RoundedBoxGeometry) next = new THREE.BoxGeometry(p.width, p.height, p.depth);
    else if (geo instanceof THREE.SphereGeometry) next = new THREE.SphereGeometry(p.radius, Math.min(p.widthSegments, 10), Math.min(p.heightSegments, 5), p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
    else if (geo instanceof THREE.ConeGeometry) next = new THREE.ConeGeometry(p.radius, p.height, Math.min(p.radialSegments, 8), 1, p.openEnded);
    else if (geo instanceof THREE.CylinderGeometry) next = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, Math.min(p.radialSegments, 8), 1, p.openEnded, p.thetaStart, p.thetaLength);
    else if (geo instanceof THREE.CapsuleGeometry) next = new THREE.CapsuleGeometry(p.radius, p.height ?? p.length, 1, 6);
    else if (geo instanceof THREE.TorusGeometry) next = new THREE.TorusGeometry(p.radius, p.tube, 3, Math.min(p.tubularSegments, 10), p.arc);
    if (next) {
      geo.dispose();
      m.geometry = next;
    }
  });
}

/**
 * 家具の中の動かない部品（扉・引出し・スイッチのボタン・鏡・「家具を表示」で消す置き物以外）を、材質の見た目が同じものどうし
 * 1 つの形にまとめる。靴や服のように小さな部品の多い家具で、描く回数と影の計算が減って軽くなる
 */
function mergeStatic(g: THREE.Group) {
  // 扉のある家具（玄関ドア・建具など）はまとめない。枠が 1 つの形になると、当たり判定でも開口全体をふさぐ 1 つの箱になり、
  // 扉を開けても通れなくなる（2026-10-24 玄関から出られなかった）
  let hasDoor = false;
  g.traverse((o) => {
    if (o.userData.door) hasDoor = true;
  });
  if (hasDoor) return;
  g.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  const keyOf = (m: THREE.MeshStandardMaterial) =>
    m.userData.shared ? m.uuid : [m.type, m.color?.getHexString(), m.roughness, m.metalness, m.transparent, m.opacity, m.emissive?.getHexString(), m.emissiveIntensity, m.side, m.wireframe, m.map?.uuid, m.userData.glow].join('|');
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || (m as unknown as { isReflector?: boolean }).isReflector || m.userData.button !== undefined || m.userData.looseItem) return;
    for (let p: THREE.Object3D | null = m; p && p !== g; p = p.parent) if (p.userData.door) return;
    const k = keyOf(m.material as THREE.MeshStandardMaterial);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(m);
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', src.getAttribute('position').clone());
      if (src.getAttribute('normal')) geo.setAttribute('normal', src.getAttribute('normal').clone());
      else geo.computeVertexNormals();
      const uv = src.getAttribute('uv');
      geo.setAttribute('uv', uv ? uv.clone() : new THREE.Float32BufferAttribute(new Float32Array(src.getAttribute('position').count * 2), 2));
      geo.applyMatrix4(m.matrixWorld);
      return geo;
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const one = new THREE.Mesh(merged, list[0].material);
    one.castShadow = list.some((m) => m.castShadow);
    one.receiveShadow = list.some((m) => m.receiveShadow);
    for (const m of list) m.removeFromParent();
    g.add(one);
  }
}

/**
 * 上吊りの引き戸。天井に埋め込んだレールから吊るので枠も床のレールもなく、戸の下は 12mm ほど空く。
 * 床には戸の振れ止め（ガイド）だけが付く。mirror なら正面（+z）がミラー面になる。
 */
function hungDoor({ w, d, h, flip, pocket, handle, travel, backMirror, doorDesign, lock }: Furniture, mat: THREE.MeshStandardMaterial, mirror: 'none' | 'full' | 'sheet'): THREE.Object3D[] {
  const gap = 12;
  const panelH = h - gap - 6;
  // 取手は戸の先（戸袋と反対側）。flip で反対側にする
  const s = flip ? -1 : 1;
  const leaf = new THREE.Group();
  leaf.add(...(mirror === 'none' ? raffisPanel(w, panelH, d, gap, mat, s, doorDesign) : [box(w, panelH, d, 0, gap, 0, mat)]));
  if (lock) leaf.add(...displayLock(s * (w / 2 - 50), 1100, d, handleMat(handle)));
  // クリックで戸袋の側（取手と反対）へ、戸の幅から 60 引いた分だけ動く
  // 開けたときに動く長さ。戸袋が短いときは travel で止める
  leaf.userData.door = { type: 'slide', dx: -s * (travel ?? w - 60), t: 0, x0: 0 };
  const out: THREE.Object3D[] = [leaf];
  // 引込み戸は開けると戸袋に入り、戸の先が枠と同じ面になってクリックできない。枠の際の開口に見えない当たりの板を置く
  if (pocket) out.push(box(150, h - 200, d + 40, s * (w / 2 - (travel ?? w - 60) + 75), 100, 0, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })));
  // 引込み戸（壁の中に引き込む）はレールもガイドも壁の中で見えない
  if (!pocket) {
    // 天井のレール（閉めた位置から戸袋の側へ、戸の幅の 2 倍。戸袋は取手と反対の側）
    out.push(box(w * 2, 6, 40, (-s * w) / 2, h - 6, 0, black));
    // 床のガイド（戸の後ろの端）
    out.push(box(30, gap, d + 20, -s * (w / 2 - 40), 0, 0, black));
  }
  if (mirror === 'full') {
    // フルハイトドア fit のような全面ミラー。細い枠と、細い縦の取手
    leaf.add(...reflector(w - 30, panelH - 30, 0, gap + panelH / 2, d / 2 + 1));
    // 引込み戸は戸袋に入るので、取手は出っ張らない彫り込みの引手（黒い細長い溝）
    for (const z of [1, -1]) leaf.add(pocket ? box(16, 900, 1, s * (w / 2 - 40), 650, z * (d / 2 + 0.5), black) : box(14, 1000, 14, s * (w / 2 - 45), 600, z * (d / 2 + 9), black));
  } else {
    for (const z of [1, -1]) leaf.add(pocket ? box(18, 300, 1, s * (w / 2 - 50), 850, z * (d / 2 + 0.5), handleMat(handle)) : box(20, 500, 8, s * (w / 2 - 60), 850, z * (d / 2 + 4), handleMat(handle)));
    // 貼り付けのミラーシート（全身鏡くらい）
    if (mirror === 'sheet') {
      // 自分で貼る物（「家具を表示」で消える）
      const sheet = reflector(Math.min(450, w - 120), 1600, -s * 40, 350 + 800, d / 2 + 1);
      for (const o of sheet) o.userData.looseItem = true;
      leaf.add(...sheet);
    }
  }
  // 裏の面（背面）にも、ミラーシート（全身鏡くらい）を貼る。自分で貼る物（「家具を表示」で消える）
  if (backMirror) {
    const [m] = reflector(Math.min(450, w - 120), 1600, -s * 40, 350 + 800, -(d / 2 + 1));
    m.rotation.y = Math.PI;
    m.userData.looseItem = true;
    leaf.add(m);
  }
  return out;
}

/**
 * 開き戸の扉の部分を、吊元（x = hinge）を軸にした group にまとめる。クリックで angle だけ回って開く
 */
function swingLeaf(parts: THREE.Object3D[], hinge: number, angle: number, hingeZ = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.x = hinge;
  g.position.z = hingeZ;
  for (const p of parts) {
    p.position.x -= hinge;
    p.position.z -= hingeZ;
    g.add(p);
  }
  g.userData.door = { type: 'swing', angle, t: 0 };
  return g;
}

/** 2 点を結ぶ細い角棒（補強のバーなど） */
function rod(a: [number, number, number], b: [number, number, number], s: number, mat: THREE.Material): THREE.Mesh {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, len), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.lookAt(vb);
  m.castShadow = true;
  return m;
}

/** 角の丸い箱（座面・背もたれなど）。y は下端 */
function roundBox(w: number, h: number, d: number, x: number, y: number, z: number, r: number, mat: THREE.Material): THREE.Mesh {
  const rr = Math.min(r, w / 2 - 1, h / 2 - 1);
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + rr, 0);
  s.lineTo(w / 2 - rr, 0);
  s.quadraticCurveTo(w / 2, 0, w / 2, rr);
  s.lineTo(w / 2, h - rr);
  s.quadraticCurveTo(w / 2, h, w / 2 - rr, h);
  s.lineTo(-w / 2 + rr, h);
  s.quadraticCurveTo(-w / 2, h, -w / 2, h - rr);
  s.lineTo(-w / 2, rr);
  s.quadraticCurveTo(-w / 2, 0, -w / 2 + rr, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** 椅子の 5 本脚とキャスター（半径 r、脚の高さ y） */
function starBase(r: number, y: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const wheel = new THREE.MeshStandardMaterial({ color: '#111112', roughness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tip: [number, number, number] = [Math.sin(a) * r, y, Math.cos(a) * r];
    out.push(rod([0, y + 20, 0], tip, 40, black));
    const c = new THREE.Mesh(new THREE.CylinderGeometry(25, 25, 22, 12), wheel);
    c.rotation.z = Math.PI / 2;
    c.position.set(tip[0], 25, tip[2]);
    out.push(c);
  }
  return out;
}

/**
 * 壁に掛けたベース・ギター。ヘッドの下を HERCULES GSP38WBK PLUS（黒い木のベースに、オートグリップの U 字のアーム）で受ける。
 * ボディは大小 2 つの丸を重ねた形、ネックとヘッドは細い板
 */
function hungInstrument({ w, d, h }: Furniture, mat: THREE.MeshStandardMaterial, kind: 'bass' | 'guitar'): THREE.Object3D[] {
  const neckWood = new THREE.MeshStandardMaterial({ color: '#c49a68', roughness: 0.6 });
  const board = new THREE.MeshStandardMaterial({ color: '#3a2a20', roughness: 0.6 });
  const metal = new THREE.MeshStandardMaterial({ color: '#cfd2d4', roughness: 0.3, metalness: 0.9 });
  const pick = new THREE.MeshStandardMaterial({ color: '#111112', roughness: 0.4 });
  mat.roughness = 0.25;
  const out: THREE.Object3D[] = [];
  const bodyLen = kind === 'bass' ? 480 : 440;
  const disc = (r: number, y: number, x = 0) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, 40), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, 0);
    m.castShadow = true;
    return m;
  };
  // ボディ（下の大きい丸・上の小さい丸）とピックガード・ブリッジ
  out.push(disc(w / 2, w / 2), disc(w * 0.4, bodyLen - w * 0.4, -10));
  out.push(box(w * 0.45, bodyLen * 0.45, 2, -w * 0.08, bodyLen * 0.25, d / 2 + 1, pick));
  out.push(box(w * 0.3, 30, 8, 0, 110, d / 2 + 4, metal));
  // ネック・指板・ヘッド
  const headLen = kind === 'bass' ? 200 : 180;
  const neckLen = h - bodyLen - headLen + 60;
  out.push(box(kind === 'bass' ? 50 : 45, neckLen, 22, 0, bodyLen - 60, -d / 2 + 30, neckWood));
  out.push(box(kind === 'bass' ? 48 : 43, neckLen, 4, 0, bodyLen - 60, -d / 2 + 43, board));
  out.push(box(kind === 'bass' ? 85 : 75, headLen, 16, 0, h - headLen, -d / 2 + 26, neckWood));
  // 弦（細い線）
  const n = kind === 'bass' ? 4 : 6;
  for (let i = 0; i < n; i++) out.push(box(1.5, h - headLen - 110, 1.5, (i - (n - 1) / 2) * (kind === 'bass' ? 9 : 7), 110, -d / 2 + 47, metal));
  // ハンガー（壁のベース板と、ネックの付け根（ヘッドのすぐ下）を受ける U 字のアーム）
  const wallZ = -d / 2 - 110;
  const yoke = h - headLen - 40;
  out.push(box(70, 125, 20, 0, yoke - 60, wallZ + 10, pick));
  out.push(box(20, 20, 110, 0, yoke - 10, wallZ + 20 + 55, pick));
  for (const sx of [-1, 1]) out.push(box(14, 50, 14, sx * 38, yoke - 10, -d / 2 + 30, pick));
  out.push(box(90, 14, 14, 0, yoke - 10, -d / 2 + 30, pick));
  return out;
}

/** キッチンの引出しを引き出す長さ（トクラス コラージアの引出しはフルスライドで、約 40cm 奥まで開く） */
const KITCHEN_PULL = 400;

/** 引出しの中の箱（上が開いた箱）。前の板のすぐ後ろ（zFront）から奥へ depth */
/**
 * トクラスの取付設置図の展開図どおりのキッチンの下台（modules と fronts）。
 * 前板は上から順に積む。引出しはクリックでそれだけ前へ出る。0 から下は扉のない空洞（中の背板・底板・側板と、給水・給湯・排水の管）
 */
function cabinetByFronts({ w, d, h, modules, fronts }: Furniture, mat: THREE.MeshStandardMaterial): THREE.Object3D[] {
  const ft = 20;
  const g = 3;
  const carcass = new THREE.MeshStandardMaterial({ color: '#1d1d1e', roughness: 0.8 });
  const rack = new THREE.MeshStandardMaterial({ color: '#8d9096', roughness: 0.5, metalness: 0.3 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.5, metalness: 0.2 });
  const out: THREE.Object3D[] = [];
  const list = modules ?? [];
  const sum = list.reduce((a, b) => a + Math.abs(b), 0);
  const k = w / sum;
  const z = d / 2 - ft / 2;
  const inD = d - ft;
  let x = -w / 2;
  list.forEach((m, i) => {
    const mw = Math.abs(m) * k;
    const xc = x + mw / 2;
    x += mw;
    // フィラー（両端の側板）は床まで、奥行いっぱいの扉と同じ面材（横から見える面もグレーストーン）
    if (mw < 60) {
      out.push(box(mw, h, d, xc, 0, 0, mat));
      return;
    }
    const spec = fronts?.[i] ?? [];
    let top = h;
    let open = false;
    for (const s of spec) {
      if (s === 0) {
        open = true;
        break;
      }
      const hh = Math.abs(s);
      const y0 = top - hh;
      if (s < 0) {
        out.push(box(mw - g, hh - g, ft, xc, y0 + g / 2, z, mat));
      } else {
        const dr = new THREE.Group();
        dr.add(box(mw - g, hh - g, ft, xc, y0 + g / 2, z, mat));
        dr.add(box(mw - g - 2, 12, 6, xc, top - g - 22, d / 2 + 1, black));
        // 食洗機（モジュールの幅が負）は大きい前板の中だけかご
        dr.add(...tray(mw - 60, Math.max(40, hh - 70), inD - 60, xc, Math.max(y0 + 25, 25), d / 2 - ft, m < 0 && hh >= 400 ? rack : carcass));
        // 食洗機（幅が負のモジュールの大きい前板）: 中に銀色のかご（下段に立てた皿、上段にカップ、右にカトラリーかご）
        if (m < 0 && hh >= 400) dr.add(...dishwasherRack(mw - 70, hh - 80, inD - 70, xc, y0 + 30, d / 2 - ft - 5));
        dr.userData.door = { type: 'slide', dz: KITCHEN_PULL, z0: 0, t: 0, part: true };
        out.push(dr);
      }
      top = y0;
    }
    if (open) {
      // 空洞: 背板・底板・左右の側板（天板の下まで。上はシンクの鉢が入るので箱でふさがない）、管
      out.push(box(mw, h, 18, xc, 0, -d / 2 + 9, carcass), box(mw, 18, inD, xc, 0, -ft / 2, carcass));
      out.push(box(18, h, inD, xc - mw / 2 + 9, 0, -ft / 2, carcass), box(18, h, inD, xc + mw / 2 - 9, 0, -ft / 2, carcass));
      for (const [px, r] of [[-0.25, 10], [-0.05, 10], [0.15, 25]] as const) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, top - 18, 12), pipeMat);
        p.position.set(xc + mw * px, 18 + (top - 18) / 2, -d / 2 + 90);
        out.push(p);
      }
      return;
    }
    // 箱と、前板が床まで届かない分の台輪（奥へ引っ込む）
    out.push(box(mw, h - top, inD, xc, top, -ft / 2, carcass));
    if (top > 1) out.push(box(mw, top, inD - 50, xc, 0, -ft / 2 - 25, carcass));
  });
  return out;
}

/** 食洗機の中（引き出したときに見える）。銀色の線のかご 2 段、下段に皿を立てて並べ、上段にカップ、手前の隅にカトラリーかご */
function dishwasherRack(w: number, h: number, depth: number, x: number, y: number, zFront: number): THREE.Object3D[] {
  const wire = new THREE.MeshStandardMaterial({ color: '#c7cacd', roughness: 0.35, metalness: 0.8 });
  const plate = new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.3 });
  const cup = new THREE.MeshStandardMaterial({ color: '#d9dcde', roughness: 0.3 });
  const out: THREE.Object3D[] = [];
  const zc = zFront - depth / 2;
  // 内箱（ステンレス）
  out.push(box(w, 4, depth, x, y, zc, wire), box(4, h, depth, x - w / 2, y, zc, wire), box(4, h, depth, x + w / 2, y, zc, wire), box(w, h, 4, x, y, zFront - depth, wire));
  for (const [ly, lh] of [[y + 20, 120], [y + h * 0.55, 90]] as const) {
    // かごの底の格子と縁
    for (let i = 0; i <= 8; i++) out.push(box(3, 3, depth - 40, x - w / 2 + 20 + ((w - 40) * i) / 8, ly, zc, wire));
    out.push(box(w - 30, 4, 4, x, ly + lh, zFront - 20, wire), box(w - 30, 4, 4, x, ly + lh, zFront - depth + 20, wire));
  }
  // 下段: 立てた皿（前後に並ぶ）
  for (let i = 0; i < 7; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(105, 105, 6, 28), plate);
    p.rotation.x = Math.PI / 2;
    p.rotation.y = Math.PI / 2;
    p.position.set(x - w * 0.12, y + 20 + 108, zFront - 60 - i * ((depth - 120) / 6));
    out.push(p);
  }
  // 上段: 伏せたカップ
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(38, 30, 85, 18), cup);
    c.position.set(x - w / 2 + 70 + i * 100, y + h * 0.55 + 45, zFront - 90 - j * 160);
    out.push(c);
  }
  // カトラリーかご（右手前）
  out.push(box(110, 120, 110, x + w / 2 - 75, y + 25, zFront - 70, wire));
  return out;
}

function tray(bw: number, bh: number, depth: number, x: number, y: number, zFront: number, mat: THREE.Material): THREE.Object3D[] {
  const t = 12;
  const zc = zFront - depth / 2;
  return [
    box(bw, t, depth, x, y, zc, mat),
    box(t, bh, depth, x - bw / 2 + t / 2, y, zc, mat),
    box(t, bh, depth, x + bw / 2 - t / 2, y, zc, mat),
    box(bw, bh, t, x, y, zFront - depth + t / 2, mat),
  ];
}

/** 周りが映り込む鏡（解像度は控えめ）。断面表示で切れないので、俯瞰で壁を低く切るときは隠す */
function reflector(w: number, h: number, x: number, y: number, z: number): THREE.Object3D[] {
  const m = mirrorSurface(new THREE.PlaneGeometry(w, h), { textureWidth: 512, textureHeight: Math.round((512 * h) / w), color: 0xb8bcc0, clipBias: 0.003 });
  m.position.set(x, y, z);
  m.userData.hideWhenCut = true;
  return [m];
}

/** 箱の UV（面ごとに 0〜1）を mm に直す。素材のテクスチャは mm 単位の UV で実寸になる */
/** ±x の側面の UV を入れ替えて、テクスチャの縦（木目の向き）を z の方向にする（boxUVsInMm の後に呼ぶ） */
/** 正面・背面（±z）と上面・下面（±y）の UV を入れ替えて、テクスチャの縦（木目の向き）を x の方向にする（boxUVsInMm の後に呼ぶ） */
function woodAlongX(geo: THREE.BoxGeometry) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (const face of [2, 3, 4, 5]) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      const u = uv.getX(i);
      uv.setXY(i, uv.getY(i), u);
    }
  }
  uv.needsUpdate = true;
}

function woodSidesAlongZ(geo: THREE.BoxGeometry) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (const face of [0, 1]) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      const u = uv.getX(i);
      uv.setXY(i, uv.getY(i), u);
    }
  }
  uv.needsUpdate = true;
}

function boxUVsInMm(geo: THREE.BoxGeometry) {
  const { width: w, height: h, depth: d } = geo.parameters;
  // BoxGeometry の面の順番: +x, −x, +y, −y, +z, −z（各 4 頂点）
  const sizes: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  sizes.forEach(([su, sv], face) => {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
  });
  uv.needsUpdate = true;
}

/**
 * 箱の側面の横方向の UV を、平面図の座標（mm）にずらす。床の UV は平面図の座標そのままなので、
 * 床材を貼った立ち上がりの縦の目地が、前の床の目地と同じ線に来る（回転 0 の箱だけ）
 */
function alignSidesToPlan(geo: THREE.BoxGeometry, cx: number, cy: number) {
  const { width: w, depth: d } = geo.parameters;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  // 面の順番: +x（u は南→北）, −x（北→南）, +y, −y, +z（西→東）, −z（東→西）。u は boxUVsInMm で 0〜幅 mm
  const shift: Record<number, (u: number) => number> = {
    0: (u) => u - (cy + d / 2),
    1: (u) => u + (cy - d / 2),
    4: (u) => u + (cx - w / 2),
    5: (u) => u - (cx + w / 2),
  };
  for (const [face, fn] of Object.entries(shift)) {
    for (let k = 0; k < 4; k++) {
      const i = Number(face) * 4 + k;
      uv.setX(i, fn(uv.getX(i)));
    }
  }
  // 上面（+y）と下面（−y）: 床の UV は平面図の (x, −y)。上面の v は d/2 − z、下面の v は d/2 + z
  for (let k = 0; k < 4; k++) {
    const top = 2 * 4 + k;
    uv.setXY(top, uv.getX(top) + cx - w / 2, uv.getY(top) - cy - d / 2);
    const bottom = 3 * 4 + k;
    uv.setXY(bottom, uv.getX(bottom) + cx - w / 2, -uv.getY(bottom) + d / 2 - cy);
  }
  uv.needsUpdate = true;
}

/** 抽象画っぽい模様（家具の ID ごとに決まった絵になる） */
function artTexture(seed: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  let s = 0;
  for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  ctx.fillStyle = '#121212';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#f2f0ea';
  ctx.lineCap = 'square';
  for (let i = 0; i < 22; i++) {
    ctx.lineWidth = 10 + rand() * 14;
    const x = rand() * c.width;
    const y = rand() * c.height;
    const a = rand() * Math.PI;
    const len = 50 + rand() * 140;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
