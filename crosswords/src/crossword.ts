import type { DailyPuzzleSpec, PuzzleSpec } from './puzzles';

export type Direction = 'Across' | 'Down';
export type Entry = { id: string; number: number; direction: Direction; cells: number[]; clue: string };
export type Selection = { entry: Entry; cell: number };

type Tile = { answer: string; number?: number; Across?: Entry; Down?: Entry };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export function buildPuzzle<T extends PuzzleSpec>(spec: T) {
  const height = spec.rows.length;
  const width = spec.rows[0]!.length;
  const tiles: (Tile | null)[] = Array.from(spec.rows.join(''), (answer) => answer === '#' ? null : { answer });
  const groups: Record<Direction, Entry[]> = { Across: [], Down: [] };
  let number = 0;

  tiles.forEach((tile, index) => {
    if (!tile) return;
    const column = index % width;
    const startsAcross = column === 0 || !tiles[index - 1];
    const startsDown = !tiles[index - width];
    if (!startsAcross && !startsDown) return;
    tile.number = ++number;
    for (const direction of ['Across', 'Down'] as const) {
      if (direction === 'Across' ? !startsAcross : !startsDown) continue;
      const cells: number[] = [];
      for (let cell = index; tiles[cell]; cell += direction === 'Across' ? 1 : width) {
        cells.push(cell);
        if (direction === 'Across' && cell % width === width - 1) break;
      }
      const clues = direction === 'Across' ? spec.across : spec.down;
      const entry: Entry = { id: `${number}${direction[0]}`, number, direction, cells, clue: clues[number]! };
      groups[direction].push(entry);
      for (const cell of cells) tiles[cell]![direction] = entry;
    }
  });

  return { ...spec, width, height, tiles, groups, entries: [...groups.Across, ...groups.Down], total: tiles.filter(Boolean).length };
}

export type Puzzle = ReturnType<typeof buildPuzzle<PuzzleSpec>>;
export type DailyPuzzle = ReturnType<typeof buildPuzzle<DailyPuzzleSpec>>;
export type Letters = Record<number, string>;

export type ScheduledDay = {
  dateKey: string;
  dayNumber: number;
  dayShort: string;
  dayFull: string;
  dateLabel: string;
  isToday: boolean;
  puzzle: DailyPuzzle;
};

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Every puzzle up to and including today, oldest first. Puzzles dated later stay hidden until their day comes. */
export function buildSchedule(specs: readonly DailyPuzzleSpec[], todayKey: string): ScheduledDay[] {
  const sorted = [...specs].sort((a, b) => (a.date < b.date ? -1 : 1));
  const released = sorted.filter((spec) => spec.date <= todayKey);
  // A device whose clock is behind the first puzzle still gets something to play.
  return (released.length ? released : sorted.slice(0, 1)).map((spec) => {
    const [year, month, dayNumber] = spec.date.split('-').map(Number) as [number, number, number];
    const dayFull = WEEKDAYS[new Date(year, month - 1, dayNumber, 12).getDay()]!;
    return {
      dateKey: spec.date,
      dayNumber,
      dayShort: dayFull.slice(0, 3),
      dayFull,
      dateLabel: `${MONTHS[month - 1]!} ${dayNumber}`,
      isToday: spec.date === todayKey,
      puzzle: buildPuzzle(spec),
    };
  });
}

/** The unsolved day to offer after this one: back through the past first, then from the newest day down. */
export function nextUnsolved(complete: readonly boolean[], current: number): number | undefined {
  const order = complete.map((_, offset) => (current - 1 - offset + complete.length) % complete.length);
  return order.find((index) => index !== current && !complete[index]);
}

export function isSolved(puzzle: Puzzle, letters: Letters) {
  return puzzle.tiles.every((tile, cell) => !tile || tile.answer === letters[cell]);
}

export function wrongCells(puzzle: Puzzle, letters: Letters) {
  return puzzle.tiles.flatMap((tile, cell) => tile && letters[cell] && letters[cell] !== tile.answer ? [cell] : []);
}

export function openEntry(entry: Entry, letters: Letters): Selection {
  return { entry, cell: entry.cells.find((cell) => !letters[cell]) ?? entry.cells[0]! };
}

/** Where a puzzle opens: the first word that still has an empty square. */
export function openPuzzle(puzzle: Puzzle, letters: Letters): Selection {
  return openEntry(puzzle.entries.find((entry) => entry.cells.some((cell) => !letters[cell])) ?? puzzle.entries[0]!, letters);
}

export function toggleDirection(puzzle: Puzzle, selection: Selection): Selection {
  const tile = puzzle.tiles[selection.cell];
  const other: Direction = selection.entry.direction === 'Across' ? 'Down' : 'Across';
  const entry = tile?.[other];
  return entry ? { entry, cell: selection.cell } : selection;
}

export function selectTile(puzzle: Puzzle, selection: Selection, cell: number): Selection {
  if (cell === selection.cell) return toggleDirection(puzzle, selection);
  const tile = puzzle.tiles[cell];
  if (!tile) return selection;
  const direction = selection.entry.direction;
  const other = direction === 'Across' ? 'Down' : 'Across';
  const entry = tile[direction] ?? tile[other];
  return entry ? { entry, cell } : selection;
}

export function advance(puzzle: Puzzle, { entry, cell }: Selection, letters: Letters): Selection {
  const after = entry.cells.indexOf(cell) + 1;
  const blank = [...entry.cells.slice(after), ...entry.cells.slice(0, after)].find((index) => !letters[index]);
  if (blank !== undefined) return { entry, cell: blank };

  const at = puzzle.entries.indexOf(entry);
  const next = [...puzzle.entries.slice(at + 1), ...puzzle.entries.slice(0, at)]
    .find((candidate) => candidate.cells.some((index) => !letters[index]));
  return next ? openEntry(next, letters) : { entry, cell };
}

/**
 * Next/previous clue: skips every word that has a letter in each square, and lands on the first empty square.
 * Once the grid is full, it goes to the squares flagged by Check, or steps through every word when there are none.
 */
export function step(puzzle: Puzzle, { entry }: Selection, letters: Letters, offset: 1 | -1, marks: readonly number[] = []): Selection {
  const { entries } = puzzle;
  const at = entries.indexOf(entry);
  const ahead = entries.map((_, index) => entries[(at + offset * (index + 1) + entries.length) % entries.length]!);
  for (const needsLetter of [(cell: number) => !letters[cell], (cell: number) => marks.includes(cell)]) {
    for (const candidate of ahead) {
      const cell = candidate.cells.find(needsLetter);
      if (cell !== undefined) return { entry: candidate, cell };
    }
  }
  return openEntry(ahead[0]!, letters);
}

export function erase(selection: Selection, letters: Letters) {
  const { entry, cell } = selection;
  const target = letters[cell] ? cell : entry.cells[entry.cells.indexOf(cell) - 1] ?? cell;
  const next = { ...letters };
  delete next[target];
  return { letters: next, selection: { entry, cell: target } };
}

/**
 * A hint: puts the right letter in the current square, or in the whole word. When the current square is right
 * already, a letter hint takes the next square of the word that is not. `cells` are the squares it filled in.
 */
export function reveal(puzzle: Puzzle, { entry, cell }: Selection, letters: Letters, wholeWord: boolean) {
  const at = entry.cells.indexOf(cell);
  const unsolved = [...entry.cells.slice(at), ...entry.cells.slice(0, at)].filter((index) => letters[index] !== puzzle.tiles[index]!.answer);
  const cells = wholeWord ? unsolved : unsolved.slice(0, 1);
  const next = { ...letters };
  for (const index of cells) next[index] = puzzle.tiles[index]!.answer;
  return { letters: next, cells };
}

/** The entry that answers with the Word of the Day. */
export function wordEntry(puzzle: DailyPuzzle): Entry | undefined {
  const word = puzzle.word.word.normalize('NFD').replace(/[^a-z]/gi, '').toUpperCase();
  return puzzle.entries.find((entry) => entry.cells.map((cell) => puzzle.tiles[cell]!.answer).join('') === word);
}

export function isFilledRight(puzzle: Puzzle, entry: Entry, letters: Letters) {
  return entry.cells.every((cell) => letters[cell] === puzzle.tiles[cell]!.answer);
}

/**
 * How many days in a row, up to today, have a solved puzzle. Today does not end a streak before it is over.
 * Any puzzle counts, so a day that gets its puzzle late does not end a streak either. `solvedOn` has date keys.
 */
export function streak(solvedOn: readonly string[], todayKey: string) {
  const [year, month, day] = todayKey.split('-').map(Number) as [number, number, number];
  const daysAgo = (count: number) => formatLocalDateKey(new Date(year, month - 1, day - count, 12));
  const first = solvedOn.includes(todayKey) ? 0 : 1;
  let count = 0;
  while (solvedOn.includes(daysAgo(first + count))) count++;
  return count;
}

export function formatTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
