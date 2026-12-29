import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advance,
  buildPuzzle,
  buildSchedule,
  erase,
  formatLocalDateKey,
  formatTime,
  isFilledRight,
  isSolved,
  nextUnsolved,
  openEntry,
  openPuzzle,
  reveal,
  selectTile,
  step,
  streak,
  toggleDirection,
  wordEntry,
  wrongCells,
} from './src/crossword.ts';
import { dailyPuzzleSpecs } from './src/puzzles.ts';
import { themes, vibes } from './src/theme.ts';

const puzzles = dailyPuzzleSpecs.map(buildPuzzle);

test('there is a bigger puzzle for every day, without gaps, going back at least 30 days', () => {
  assert.ok(puzzles.length >= 31);
  const dates = puzzles.map((puzzle) => puzzle.date).sort();
  dates.forEach((date, index) => {
    const [year, month, day] = dates[0].split('-').map(Number);
    assert.equal(date, formatLocalDateKey(new Date(year, month - 1, day + index, 12)));
  });
  for (const puzzle of puzzles) assert.deepEqual([puzzle.width, puzzle.height], [11, 11]);
  assert.equal(new Set(puzzles.map((puzzle) => puzzle.title)).size, puzzles.length);
  const layouts = new Set(puzzles.map((puzzle) => puzzle.rows.map((row) => row.replace(/[A-Z]/g, '.')).join('/')));
  assert.equal(layouts.size, puzzles.length, 'each day should have a distinct grid layout');
});

const answerOf = (puzzle, entry) => entry.cells.map((cell) => puzzle.tiles[cell].answer).join('');
const lettersOf = (word) => word.normalize('NFD').replace(/[^a-z]/gi, '').toUpperCase();

test('every puzzle has its Word of the Day as an answer, and explains it', () => {
  for (const puzzle of puzzles) {
    const answers = puzzle.entries.map((entry) => answerOf(puzzle, entry));
    assert.ok(answers.includes(lettersOf(puzzle.word.word)), `${puzzle.date} is missing ${puzzle.word.word}`);
    for (const [field, text] of Object.entries(puzzle.word)) assert.ok(text.trim(), `${puzzle.date} has no ${field}`);
  }
});

const seenAnswers = new Map();
for (const puzzle of puzzles) {
  test(`${puzzle.date} (${puzzle.title}): connected, symmetrical, fully checked grid with exact numbering and fresh entries`, () => {
    assert.ok(puzzle.rows.every((row) => row.length === puzzle.width && /^[A-Z#]+$/.test(row)));
    const blocks = puzzle.tiles.map((tile) => !tile);
    assert.deepEqual(blocks, blocks.toReversed());
    const first = puzzle.tiles.findIndex(Boolean);
    const visited = new Set([first]);
    const queue = [first];
    while (queue.length) {
      const cell = queue.pop();
      for (const entry of [puzzle.tiles[cell].Across, puzzle.tiles[cell].Down]) {
        assert.ok(entry, `unclued direction at cell ${cell}`);
        assert.ok(entry.cells.includes(cell));
        for (const neighbor of entry.cells) if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
    assert.equal(visited.size, puzzle.total);

    const inPuzzle = new Set();
    for (const [direction, clues] of [['Across', puzzle.across], ['Down', puzzle.down]]) {
      assert.deepEqual(puzzle.groups[direction].map((entry) => String(entry.number)), Object.keys(clues));
      for (const entry of puzzle.groups[direction]) {
        assert.ok(entry.cells.length >= 3, `${entry.id} shorter than 3`);
        const answer = answerOf(puzzle, entry);
        assert.ok(entry.clue.trim() && entry.clue.length <= 72, `${answer} needs a clue that fits two lines`);
        assert.ok(!entry.clue.toUpperCase().split(/[^A-Z]+/).includes(answer), `${answer} is given away by its clue`);
        assert.ok(!inPuzzle.has(answer), `repeated answer ${answer}`);
        inPuzzle.add(answer);
        // Only the shortest words may come back on another day, and only once.
        const uses = (seenAnswers.get(answer) ?? 0) + 1;
        assert.ok(uses <= (answer.length === 3 ? 2 : 1), `${answer} is used on too many days`);
        seenAnswers.set(answer, uses);
      }
    }
  });

  test(`${puzzle.date} (${puzzle.title}): entry navigation fills the puzzle and validates letters`, () => {
    const letters = {};
    let selection = openEntry(puzzle.entries[0], letters);
    assert.equal(selectTile(puzzle, selection, selection.cell).entry.direction, 'Down');
    for (let i = 0; i < puzzle.total; i++) {
      assert.equal(letters[selection.cell], undefined, 'advance to an empty crossing');
      letters[selection.cell] = puzzle.tiles[selection.cell].answer;
      selection = advance(puzzle, selection, letters);
    }
    assert.ok(isSolved(puzzle, letters));
    const wrong = { ...letters, [selection.cell]: letters[selection.cell] === 'X' ? 'Z' : 'X' };
    assert.equal(isSolved(puzzle, wrong), false);
    assert.deepEqual(wrongCells(puzzle, wrong), [selection.cell]);
    const deleted = erase(selection, wrong);
    assert.equal(deleted.letters[selection.cell], undefined);
    assert.deepEqual(wrongCells(puzzle, deleted.letters), []);
  });
}

test('backspace steps to the preceding letter from an empty square', () => {
  const entry = puzzles[0].entries[0];
  const [first, second] = entry.cells;
  const result = erase({ entry, cell: second }, { [first]: 'A' });
  assert.deepEqual(result.letters, {});
  assert.equal(result.selection.cell, first);
});

const fill = (puzzle, cells) => Object.fromEntries(cells.map((cell) => [cell, puzzle.tiles[cell].answer]));
const allCells = (puzzle) => puzzle.tiles.flatMap((tile, cell) => tile ? [cell] : []);

test('a half-finished puzzle opens on the first empty square of its first unfinished word', () => {
  const puzzle = puzzles[0];
  const [first, second] = puzzle.entries;
  assert.deepEqual(openPuzzle(puzzle, {}), { entry: first, cell: first.cells[0] });
  assert.deepEqual(openPuzzle(puzzle, fill(puzzle, [...first.cells, second.cells[0]])), { entry: second, cell: second.cells[1] });
  assert.equal(openPuzzle(puzzle, fill(puzzle, allCells(puzzle))).entry, first);
});

test('next and back skip finished words and land on the first empty square', () => {
  const puzzle = puzzles[0];
  const [first, second, third] = puzzle.entries;
  const letters = fill(puzzle, [...second.cells, third.cells[0]]);

  assert.deepEqual(step(puzzle, openEntry(first, letters), letters, 1), { entry: third, cell: third.cells[1] });
  assert.deepEqual(step(puzzle, openEntry(third, letters), letters, -1), { entry: first, cell: first.cells[0] });
});

test('next and back only ever visit unfinished words, wrapping around the clue list', () => {
  for (const puzzle of puzzles) {
    const blank = puzzle.entries[0].cells[1];
    const letters = fill(puzzle, allCells(puzzle).filter((cell) => cell !== blank));
    const { Across, Down } = puzzle.tiles[blank];
    for (const offset of [1, -1]) {
      for (const entry of puzzle.entries) {
        const next = step(puzzle, openEntry(entry, letters), letters, offset);
        assert.equal(next.cell, blank);
        assert.ok(next.entry === Across || next.entry === Down);
      }
      assert.equal(step(puzzle, { entry: Across, cell: blank }, letters, offset).entry, Down);
      assert.equal(step(puzzle, { entry: Down, cell: blank }, letters, offset).entry, Across);
    }
  }
});

test('next and back go to letters flagged by Check, and step through every word of a full unchecked grid', () => {
  const puzzle = puzzles[0];
  const letters = fill(puzzle, allCells(puzzle));
  const start = openEntry(puzzle.entries[0], letters);
  const flagged = puzzle.entries[2].cells[1];

  assert.deepEqual(step(puzzle, start, letters, 1, [flagged]), { entry: puzzle.entries[2], cell: flagged });
  assert.equal(step(puzzle, start, letters, 1).entry, puzzle.entries[1]);
  assert.equal(step(puzzle, start, letters, -1).entry, puzzle.entries.at(-1));
});

test('next and back skip a full word with a flagged letter while other squares are empty', () => {
  const puzzle = puzzles[0];
  const [first, second, third] = puzzle.entries;
  const letters = fill(puzzle, second.cells);
  const flagged = [second.cells[1]];

  assert.deepEqual(step(puzzle, openEntry(first, letters), letters, 1, flagged), { entry: third, cell: third.cells[0] });
  assert.deepEqual(step(puzzle, openEntry(third, letters), letters, -1, flagged), { entry: first, cell: first.cells[0] });
});

test('toggleDirection switches between Across and Down on the same square', () => {
  const puzzle = puzzles[0];
  const entry = puzzle.groups.Across[0];
  const start = { entry, cell: entry.cells[1] };
  assert.equal(start.entry.direction, 'Across');

  const down = toggleDirection(puzzle, start);
  assert.equal(down.entry.direction, 'Down');
  assert.equal(down.cell, start.cell);
  assert.ok(down.entry.cells.includes(start.cell));

  const across = toggleDirection(puzzle, down);
  assert.equal(across.entry, start.entry);
  assert.equal(across.cell, start.cell);

  const withoutCrossing = {
    ...puzzle,
    tiles: puzzle.tiles.map((tile, index) => (index === start.cell && tile ? { ...tile, Down: undefined } : tile)),
  };
  const unchanged = toggleDirection(withoutCrossing, start);
  assert.equal(unchanged.entry, start.entry);
  assert.equal(unchanged.cell, start.cell);
});

test('the schedule runs from the first puzzle to today, and keeps later puzzles hidden', () => {
  const specs = ['2027-01-02', '2026-12-31', '2027-01-01', '2026-12-30'].map((date) => ({ ...dailyPuzzleSpecs[0], date }));
  const days = buildSchedule(specs, '2027-01-01');
  assert.deepEqual(days.map((day) => day.dateKey), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.deepEqual(days.map((day) => day.dateLabel), ['Dec 30', 'Dec 31', 'Jan 1']);
  assert.deepEqual(days.map((day) => day.dayNumber), [30, 31, 1]);
  assert.deepEqual(days.map((day) => day.dayShort), ['Wed', 'Thu', 'Fri']);
  assert.deepEqual(days.map((day) => day.isToday), [false, false, true]);
});

test('without a puzzle for today the schedule ends at the newest one, and it is never empty', () => {
  const newest = puzzles.map((puzzle) => puzzle.date).sort().at(-1);
  const later = buildSchedule(dailyPuzzleSpecs, '2099-01-01');
  assert.equal(later.length, puzzles.length);
  assert.equal(later.at(-1).dateKey, newest);
  assert.ok(later.every((day) => !day.isToday));
  assert.equal(buildSchedule(dailyPuzzleSpecs, '2001-01-01').length, 1);
});

test('the next puzzle on offer goes back in time first, then from the newest day down', () => {
  assert.equal(nextUnsolved([false, false, false, true], 3), 2);
  assert.equal(nextUnsolved([false, true, true, false], 2), 0);
  assert.equal(nextUnsolved([true, true, false, false], 1), 3);
  assert.equal(nextUnsolved([true, true, true], 1), undefined);
  assert.equal(nextUnsolved([true, false], 1), undefined);
});

test('a letter hint fills the current square, or the next one of the word that is not right', () => {
  const puzzle = puzzles[0];
  const [entry] = puzzle.entries;
  const [first, second, third] = entry.cells;
  const one = reveal(puzzle, { entry, cell: second }, {}, false);
  assert.deepEqual(one.cells, [second]);
  assert.equal(one.letters[second], puzzle.tiles[second].answer);
  assert.deepEqual(reveal(puzzle, { entry, cell: second }, one.letters, false).cells, [third]);
  const wrong = { ...fill(puzzle, entry.cells), [first]: '?' };
  assert.deepEqual(reveal(puzzle, { entry, cell: second }, wrong, false).cells, [first]);
});

test('a word hint fills only the squares that are not right yet, and nothing when the word is right', () => {
  const puzzle = puzzles[0];
  const [entry] = puzzle.entries;
  const letters = fill(puzzle, [entry.cells[0]]);
  const whole = reveal(puzzle, openEntry(entry, letters), letters, true);
  assert.deepEqual(whole.cells, entry.cells.slice(1));
  assert.ok(isFilledRight(puzzle, entry, whole.letters));
  assert.deepEqual(reveal(puzzle, openEntry(entry, whole.letters), whole.letters, true).cells, []);
});

test('every puzzle can tell when its Word of the Day is filled in', () => {
  for (const puzzle of puzzles) {
    const entry = wordEntry(puzzle);
    assert.ok(entry, puzzle.date);
    assert.equal(isFilledRight(puzzle, entry, {}), false);
    assert.ok(isFilledRight(puzzle, entry, fill(puzzle, entry.cells)));
  }
});

test('a streak counts the days in a row with a solved puzzle, and today can still join it', () => {
  assert.equal(streak([], '2027-01-01'), 0);
  assert.equal(streak(['2027-01-01'], '2027-01-01'), 1);
  assert.equal(streak(['2026-12-30', '2026-12-31'], '2027-01-01'), 2);
  assert.equal(streak(['2027-01-01', '2026-12-31', '2026-12-30'], '2027-01-01'), 3);
  assert.equal(streak(['2026-12-28', '2026-12-30', '2026-12-31'], '2026-12-31'), 2);
  assert.equal(streak(['2026-12-30'], '2027-01-01'), 0);
});

test('times show as minutes and seconds, with hours when there are any', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(75), '1:15');
  assert.equal(formatTime(3600), '1:00:00');
  assert.equal(formatTime(3725), '1:02:05');
});

test('every vibe shows as three emojis that no other vibe has', () => {
  const emojis = vibes.flatMap(({ emojis }) => {
    const parts = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(emojis)].map(({ segment }) => segment);
    assert.equal(parts.length, 3, emojis);
    for (const part of parts) assert.match(part, /^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)$/u);
    return parts;
  });
  assert.equal(new Set(emojis).size, emojis.length);
});

/** How well two colors stand apart, from 1 (the same) to 21 (black and white), as WCAG defines it. */
function contrast(...colors) {
  const [light, dark] = colors.map((color) => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

for (const { id, label } of vibes) {
  test(`the ${label} vibe has readable text and squares that stand apart`, () => {
    const colors = themes[id];
    const text = {
      pine: ['paper', 'white', 'sage', 'tileSolved', 'keyboard', 'keyAction', 'smallButton', 'cluePressed', 'dayWrap', 'dayTabToday'],
      muted: ['paper', 'white', 'dayWrap'],
      amber: ['paper', 'dayTabToday'],
      red: ['paper', 'blush'],
      tileCurrentText: ['gold'],
      tileWrongCurrentText: ['blushCurrent'],
      dayNumSolved: ['dayTabSolved'],
      activeTabText: ['activeTabBg'],
      dayShortActive: ['activeTabBg'],
      activeTabSolvedText: ['activeTabBg'],
      winCardTitle: ['winCardBg'],
      winCardCopy: ['winCardBg'],
      winBadgeText: ['winBadgeBg'],
      primaryBtnText: ['primaryBtnBg'],
    };
    for (const [color, backgrounds] of Object.entries(text)) {
      for (const background of backgrounds) {
        const ratio = contrast(colors[color], colors[background]);
        assert.ok(ratio >= 4.1, `${color} on ${background} is ${ratio.toFixed(2)}`);
      }
    }
    for (const [one, other] of [['white', 'sage'], ['sage', 'gold'], ['white', 'gold'], ['gold', 'boardFrame'], ['toggleThumb', 'toggleTrackOn']]) {
      const ratio = contrast(colors[one], colors[other]);
      assert.ok(ratio >= 1.2, `${one} next to ${other} is ${ratio.toFixed(2)}`);
    }
    assert.ok(colors.confetti.length > 1);
  });
}
