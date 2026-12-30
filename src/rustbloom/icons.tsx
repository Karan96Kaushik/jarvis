import { memo, type ReactNode } from 'react';
import { COLOURS, drawing, isDrawn, type Shape } from './drawings.ts';

// The first drawings, made before drawings.ts had its own shorthand. The house rules are there; add new ones there too.
const { R: RED, E: EMBER, B: BONE, D: DIM, A: ACID, L: LEAF, M: MOSS, I: ICE, P: DEEP, Y: ABYSS, C: CLAY, S: SOIL, T: STONE, G: SLATE, K: COAL, N: SAND, O: OCHRE } = COLOURS;

const p = (fill: string, points: string) => <polygon fill={fill} points={points} />;
const line = (stroke: string, d: string, width = 4) => <path fill="none" stroke={stroke} strokeWidth={width} strokeMiterlimit={8} d={d} />;

const box = (fill: string, x: number, y: number, w: number, h: number) => p(fill, `${x} ${y} ${x + w} ${y} ${x + w} ${y + h} ${x} ${y + h}`);
const brick = (x: number, y: number, w: number) => <>{box(CLAY, x, y, w, 10)}{box(SOIL, x + w * .6, y, w * .4, 10)}</>;
const cube = (x: number, y: number) => <>{p(BONE, `${x} ${y - 11} ${x + 11} ${y - 5.5} ${x} ${y} ${x - 11} ${y - 5.5}`)}{p(DIM, `${x - 11} ${y - 5.5} ${x} ${y} ${x} ${y + 11} ${x - 11} ${y + 5.5}`)}{p(STONE, `${x + 11} ${y - 5.5} ${x} ${y} ${x} ${y + 11} ${x + 11} ${y + 5.5}`)}</>;
const star = (x: number, y: number, r: number) => p(BONE, `${x} ${y - r} ${x + r * .3} ${y - r * .3} ${x + r} ${y} ${x + r * .3} ${y + r * .3} ${x} ${y + r} ${x - r * .3} ${y + r * .3} ${x - r} ${y} ${x - r * .3} ${y - r * .3}`);
const tree = (x: number, y: number) => <>{box(SOIL, x - 2, y + 7, 4, 9)}{p(LEAF, `${x - 4} ${y - 10} ${x + 4} ${y - 10} ${x + 10} ${y - 3} ${x + 10} ${y + 3} ${x + 4} ${y + 9} ${x - 4} ${y + 9} ${x - 10} ${y + 3} ${x - 10} ${y - 3}`)}{p(MOSS, `${x + 1} ${y - 10} ${x + 4} ${y - 10} ${x + 10} ${y - 3} ${x + 10} ${y + 3} ${x + 4} ${y + 9} ${x + 1} ${y + 9}`)}{box(RED, x - 6, y - 3, 4, 4)}{box(RED, x + 3, y - 5, 4, 4)}{box(RED, x, y + 3, 4, 4)}</>;

const icons: Record<string, ReactNode> = {
  rain: <>{p(BONE, '4 19 10 12 16 12 21 4 32 4 37 12 44 15 44 24 8 24')}{p(DIM, '32 4 37 12 44 15 44 24 26 24')}{line(ICE, 'M14 28L9 38')}{line(ICE, 'M26 28L18 44')}{line(ICE, 'M38 28L33 38')}</>,
  rust: <>{p(STONE, '6 8 42 4 42 40 6 44')}{p(SLATE, '26 6 42 4 42 40 24 42')}{p(CLAY, '6 8 24 6 28 14 21 19 23 27 13 31 6 28')}{p(RED, '6 8 17 7 19 13 12 20 6 19')}{p(SOIL, '42 22 35 25 36 32 28 35 30 41.5 42 40')}</>,
  moss: <>{p(STONE, '3 44 6 26 45 26 45 44')}{p(SLATE, '26 26 45 26 45 44 24 44')}{p(LEAF, '3 28 7 15 15 18 21 8 27 16 27 34 21 28 16 38 11 29 7 35')}{p(MOSS, '27 16 34 10 39 18 45 20 45 34 40 28 35 37 30 28 27 34')}</>,
  air: <>{line(BONE, 'M3 17H31L37 11L32 5L26 9')}{line(ICE, 'M3 26H41L46 32L41 38L35 34')}{line(DIM, 'M3 35H23L28 40L23 45')}</>,
  fire: <>{p(RED, '25 2 35 17 38 14 42 30 34 45 14 45 6 31 13 17 18 22')}{p(EMBER, '25 2 35 17 38 14 42 30 34 45 24 45 29 24')}{p(ACID, '24 22 32 35 28 45 19 45 15 35')}</>,
  puddle: <>{p(ICE, '2 34 12 26 33 25 46 33 38 42 14 43')}{p(DEEP, '33 25 46 33 38 42 24 42.6 28 33')}{p(BONE, '11 33 18 29 25 30 16 35')}{p(ICE, '24 5 30 15 27 20 21 20 18 15')}{p(DEEP, '24 5 30 15 27 20 24 20')}</>,
  sea: <>{p(ICE, '3 16 10 8 17 16 24 8 31 16 38 8 45 16 45 45 3 45')}{p(DEEP, '3 27 10 19 17 27 24 19 31 27 38 19 45 27 45 45 3 45')}{p(ABYSS, '3 38 10 30 17 38 24 30 31 38 38 30 45 38 45 45 3 45')}</>,
  earth: <>{p(LEAF, '3 17 11 11 19 14 28 6 36 12 45 17')}{p(MOSS, '28 6 36 12 45 17 26 17')}{p(CLAY, '3 17 45 17 38 28 10 28')}{p(SOIL, '26 17 45 17 38 28 25 28')}{p(DIM, '10 28 38 28 31 38 17 38')}{p(CLAY, '25 28 38 28 31 38 24 38')}{p(SOIL, '17 38 31 38 24 46')}</>,
  smog: <>{p(SLATE, '3 30 3 23 10 17 16 17 21 6 32 6 38 16 45 20 45 30 40 34 8 34')}{p(COAL, '32 6 38 16 45 20 45 30 40 34 25 34')}{p(STONE, '6 38 30 38 30 42 6 42')}{p(SLATE, '34 38 42 38 42 42 34 42')}</>,
  plant: <>{line(MOSS, 'M24 40V19')}{p(LEAF, '24 28 9 25 3 9 18 13')}{p(MOSS, '24 28 9 25 3 9')}{p(LEAF, '24 21 29 7 45 3 40 17')}{p(MOSS, '24 21 45 3 40 17')}{p(CLAY, '7 38 41 38 35 45 13 45')}{p(SOIL, '24 38 41 38 35 45 24 45')}</>,
  water: <>{p(ICE, '24 3 40 28 35 40 24 45 13 40 8 28')}{p(DEEP, '24 3 40 28 35 40 24 45 28 28')}{p(BONE, '14 28 18 22 19 32 23 37 17 36')}</>,
  flood: <>{p(RED, '24 3 43 20 5 20')}{p(EMBER, '24 3 43 20 24 20')}{p(BONE, '10 20 24 20 24 34 10 34')}{p(DIM, '24 20 38 20 38 34 24 34')}{p(ICE, '2 31 9 25 17 31 24 25 31 31 39 25 46 31 46 45 2 45')}{p(DEEP, '2 40 9 34 17 40 24 34 31 40 39 34 46 40 46 45 2 45')}</>,
  sand: <>{p(SAND, '3 43 15 24 24 14 32 23 45 43')}{p(OCHRE, '24 14 32 23 45 43 27 43')}{p(BONE, '15 24 24 14 25 22 19 29')}{p(SAND, '8 14 11 12 13 15 10 17')}{p(OCHRE, '36 10 39 9 40 12 37 13')}</>,
  dune: <>{p(RED, '34 4 39 4 43 8 43 13 39 17 34 17 30 13 30 8')}{p(SAND, '2 38 12 25 23 19 32 29 46 35 46 44 2 44')}{p(OCHRE, '23 19 32 29 46 35 46 44 28 44 20 33')}{p(BONE, '12 25 23 19 20 33 14 31')}</>,
  dust: <>{p(DIM, '3 37 9 29 17 31 23 25 33 28 38 34 45 37 40 43 9 43')}{p(CLAY, '23 25 33 28 38 34 45 37 40 43 26 43')}{p(DIM, '8 14 13 12 15 17 10 19')}{p(CLAY, '21 9 25 7 27 11 23 13')}{p(DIM, '33 15 38 14 39 19 34 20')}{p(BONE, '19 18 22 17 23 20 20 21')}</>,
  lava: <>{p(SLATE, '2 14 16 8 26 9 46 16 46 44 2 44')}{p(COAL, '26 9 46 16 46 44 28 44')}{p(RED, '15 8 27 9 24 19 34 28 29 36 37 44 9 44 14 35 7 26 17 18')}{p(EMBER, '27 9 24 19 34 28 29 36 37 44 29 44 23 36 27 28 20 19 22 9')}{p(ACID, '18 9 21 9 18 20 23 28 19 36 22 44 15 44 17 35 12 27 18 19')}</>,
  wall: <>{brick(3, 6, 18)}{brick(23, 6, 22)}{brick(3, 18, 9)}{brick(14, 18, 19)}{brick(35, 18, 10)}{brick(3, 30, 18)}{brick(23, 30, 22)}</>,
  granite: <>{p(STONE, '4 40 8 16 22 6 38 10 45 28 40 42')}{p(SLATE, '22 6 38 10 45 28 40 42 26 42 28 22')}{p(BONE, '11 20 16 18 17 23 12 25')}{p(CLAY, '18 13 22 11 23 15 19 17')}{p(BONE, '17 32 22 31 22 36 17 37')}{p(CLAY, '9 32 13 31 13 35 10 36')}{p(BONE, '31 16 35 15 36 19 32 20')}{p(CLAY, '33 27 38 26 38 31 34 32')}{p(BONE, '29 35 33 34 33 38 30 39')}</>,
  gunpowder: <>{p(SLATE, '3 44 13 32 22 26 32 31 45 44')}{p(COAL, '22 26 32 31 45 44 26 44')}{p(ACID, '24 2 27 10 35 8 30 14 34 21 26 18 21 24 20 16 12 14 20 10')}{p(RED, '24 8 27 13 24 18 21 13')}</>,
  bullet: <>{p(CLAY, '16 18 19 9 24 3 29 9 32 18')}{p(SOIL, '24 3 29 9 32 18 25 18')}{box(SAND, 15, 19, 18, 20)}{box(OCHRE, 25, 19, 8, 20)}{box(SAND, 13, 41, 22, 5)}{box(OCHRE, 25, 41, 10, 5)}</>,
  clay: <>{p(STONE, '6 41 42 41 37 46 11 46')}{p(CLAY, '5 34 8 19 19 9 33 11 43 25 41 40 9 40')}{p(SOIL, '33 11 43 25 41 40 26 40 28 24')}{p(DIM, '8 19 19 9 23 15 14 24')}</>,
  ash: <>{p(STONE, '3 44 13 33 23 28 34 33 45 44')}{p(SLATE, '23 28 34 33 45 44 26 44')}{p(RED, '15 37 19 35 21 39 17 41')}{line(DIM, 'M18 24V17L23 12V4', 3)}{line(STONE, 'M30 25V19L34 15V9', 3)}</>,
  coal: <>{p(SLATE, '5 34 9 17 22 8 36 12 44 27 37 40 15 42')}{p(COAL, '22 8 36 12 44 27 37 40 24 41 27 24')}{p(STONE, '9 17 22 8 24 16 14 24')}{p(BONE, '30 17 34 18 33 22')}</>,
  obsidian: <>{p(SLATE, '9 44 13 17 26 3 22 27 24 44')}{p(COAL, '26 3 38 19 37 44 24 44 22 27')}{p(ICE, '13 17 26 3 20 21')}{p(ABYSS, '26 3 38 19 28 24')}{p(DEEP, '9 44 11 31 17 44')}</>,
  earthquake: <>{p(LEAF, '2 19 21 15 19 21 2 25')}{p(CLAY, '2 25 19 21 16 29 22 35 18 45 2 45')}{p(MOSS, '28 7 46 11 46 17 26 13')}{p(SOIL, '26 13 46 17 46 45 25 45 29 35 23 27')}{line(BONE, 'M6 12L10 5M16 9L18 3', 3)}</>,
  boiler: <>{box(CLAY, 19, 7, 9, 7)}{box(COAL, 12, 41, 6, 5)}{box(COAL, 30, 41, 6, 5)}{p(STONE, '12 14 36 14 41 19 41 37 36 42 12 42 7 37 7 19')}{p(SLATE, '27 14 36 14 41 19 41 37 36 42 27 42')}{p(BONE, '18 21 25 21 29 25 29 31 25 35 18 35 14 31 14 25')}{line(RED, 'M21 29L25 24', 3)}{line(DIM, 'M11 10V3M36 10V3', 3)}</>,
  glass: <>{p(DEEP, '7 9 39 4 39 39 7 44')}{p(ICE, '7 9 39 4 7 39')}{p(BONE, '12 30 29 9.5 34 8.6 12 36')}{p(ABYSS, '39 4 43 7 43 41 39 39')}</>,
  gold: <>{p(SAND, '16 8 32 8 36 22 12 22')}{p(OCHRE, '27 8 32 8 36 22 27 22')}{p(BONE, '18 10 24 10 23 14 17 14')}{p(SAND, '6 26 20 26 23 41 2 41')}{p(OCHRE, '15 26 20 26 23 41 15 41')}{p(SAND, '28 26 42 26 46 41 25 41')}{p(OCHRE, '37 26 42 26 46 41 37 41')}</>,
  pyramid: <>{p(SAND, '2 42 25 6 31 42')}{p(OCHRE, '25 6 46 42 31 42')}{p(SOIL, '14 42 18 34 22 42')}{line(OCHRE, 'M15 24H27M9 33H15M22 33H29', 2)}</>,
  barn: <>{p(RED, '5 22 13 10 24 4 35 10 43 22 43 44 5 44')}{p(EMBER, '24 4 35 10 43 22 43 44 24 44')}{box(BONE, 20, 12, 8, 7)}{box(BONE, 14, 25, 20, 19)}{line(EMBER, 'M15 26L33 43M33 26L15 43', 3)}</>,
  fence: <>{box(DIM, 1, 20, 46, 5)}{box(DIM, 1, 34, 46, 5)}{[3, 14, 25, 36].map((x) => <g key={x}>{p(BONE, `${x} 14 ${x + 4.5} 7 ${x + 9} 14 ${x + 9} 44 ${x} 44`)}{p(DIM, `${x + 4.5} 7 ${x + 9} 14 ${x + 9} 44 ${x + 6} 44 ${x + 6} 11`)}</g>)}</>,
  fabric: <>{p(DEEP, '4 10 42 5 44 35 31 31 23 43 6 39')}{p(ICE, '4 10 24 7.4 23 43 6 39')}{p(ABYSS, '31 31 44 35 34 45 23 43')}{line(BONE, 'M9 15.5L14 15M18 14.3L23 13.7M27 13L32 12.4M36 11.8L39 11.4', 2)}</>,
  shuriken: <>{p(STONE, '24 1 30 18 47 24 30 30 24 47 18 30 1 24 18 18')}{p(SLATE, '24 1 30 18 24 24')}{p(SLATE, '47 24 30 30 24 24')}{p(SLATE, '24 47 18 30 24 24')}{p(SLATE, '1 24 18 18 24 24')}{p(COAL, '24 19 29 24 24 29 19 24')}</>,
  constellation: <>{line(DEEP, 'M7 10L19 18L29 13L41 24L34 40L17 35L19 18', 2)}{star(7, 10, 6)}{star(19, 18, 8)}{star(29, 13, 5)}{star(41, 24, 7)}{star(34, 40, 6)}{star(17, 35, 7)}</>,
  pipe: <>{p(CLAY, '4 17 21 17 21 28 26 31 42 15 46 18 30 38 22 43 10 41 5 34')}{p(SOIL, '14 17 21 17 21 28 26 31 42 15 46 18 30 38 22 43 16 42 14 32')}{p(COAL, '40 12 47 11 47 17 44 20')}{line(DIM, 'M12 13V8L17 3', 3)}</>,
  sugar: <>{cube(24, 14)}{cube(12.5, 34)}{cube(35.5, 34)}</>,
  popsicle: <>{box(DIM, 21, 32, 6, 14)}{p(RED, '13 12 18 4 30 4 35 12 35 33 13 33')}{p(EMBER, '26 4 30 4 35 12 35 33 26 33')}{p(BONE, '17 13 20 9 20 27 17 27')}</>,
  marshmallows: <>{line(CLAY, 'M24 1V47', 3)}{box(BONE, 14, 5, 20, 11)}{box(DIM, 26, 5, 8, 11)}{box(BONE, 14, 18, 20, 11)}{box(DIM, 26, 18, 8, 11)}{box(BONE, 14, 31, 20, 11)}{box(DIM, 26, 31, 8, 11)}{box(CLAY, 14, 38, 20, 4)}</>,
  sweater: <>{p(RED, '16 5 32 5 43 13 47 35 39 37 36 25 36 44 12 44 12 25 9 37 1 35 5 13')}{p(EMBER, '25 5 32 5 43 13 47 35 39 37 36 25 36 44 25 44')}{p(COAL, '18 5 30 5 24 12')}{line(BONE, 'M12 28L16 23L20 28L24 23L28 28L32 23L36 28', 2.5)}</>,
  sprinkles: <>{line(RED, 'M7 9L13 15', 5)}{line(ICE, 'M24 4V13', 5)}{line(ACID, 'M34 13L42 9', 5)}{line(LEAF, 'M5 27H14', 5)}{line(BONE, 'M21 21L28 27', 5)}{line(RED, 'M39 21V30', 5)}{line(ICE, 'M9 42L15 36', 5)}{line(ACID, 'M25 35V44', 5)}{line(LEAF, 'M34 38L42 42', 5)}</>,
  flour: <>{p(BONE, '13 4 35 4 32 12 38 16 42 39 36 45 12 45 6 39 10 16 16 12')}{p(DIM, '26 4 35 4 32 12 38 16 42 39 36 45 26 45')}{box(CLAY, 14, 10, 20, 4)}{line(OCHRE, 'M24 41V22M24 29L18 23M24 29L30 23M24 36L18 30M24 36L30 30', 2.5)}</>,
  orchard: <>{tree(12, 13)}{tree(36, 13)}{tree(24, 29)}</>,
  roomba: <>{line(DIM, 'M37 37L45 45M41 34L47 36', 2.5)}{p(STONE, '16 4 31 4 42 15 42 30 31 41 16 41 5 30 5 15')}{p(SLATE, '24 4 31 4 42 15 42 30 31 41 24 41')}{p(COAL, '16 4 31 4 42 15 37 17 29 9 18 9 10 17 5 15')}{p(BONE, '20 19 27 19 31 23 31 28 27 32 20 32 16 28 16 23')}{box(MOSS, 21, 23, 5, 5)}</>,
};

const draw = (shapes: Shape[]): ReactNode => shapes.map((s, i) => 'part' in s ? <g key={i} transform={s.move}>{draw(s.part)}</g>
  : s.width ? <polyline key={i} fill="none" stroke={s.fill} strokeWidth={s.width} strokeMiterlimit={8} points={s.points} /> : <polygon key={i} fill={s.fill} points={s.points} />);

/** Remembered, because the shelf can hold hundreds. */
export const Icon = memo(({ id }: { id: string }) => <svg className="icon" viewBox="0 0 48 48" aria-hidden="true">{icons[id] ?? draw(drawing(id))}</svg>);
export const hasIcon = (id: string) => Object.hasOwn(icons, id) || isDrawn(id);
