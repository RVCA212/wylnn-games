import { memo, useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Letters, Puzzle, Selection } from './crossword';
import type { ThemeColors } from './theme';

const sans = Platform.select({ ios: 'System', android: 'sans-serif', default: 'sans-serif' });

export function Board({ puzzle, selection, letters, marks, revealed, size, solved, colors, onPick }: {
  puzzle: Puzzle; selection: Selection; letters: Letters; marks: number[]; revealed: number[]; size: number; solved: boolean; colors: ThemeColors; onPick: (cell: number) => void;
}) {
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View testID="board" style={styles.frame}>
      {puzzle.rows.map((_, row) => (
        <View key={row} style={styles.row}>
          {puzzle.tiles.slice(row * puzzle.width, (row + 1) * puzzle.width).map((tile, column) => {
            const cell = row * puzzle.width + column;
            return tile ? (
              <Tile key={cell} cell={cell} row={row} column={column} number={tile.number} letter={letters[cell]} size={size}
                current={!solved && cell === selection.cell} inEntry={!solved && selection.entry.cells.includes(cell)}
                marked={marks.includes(cell)} hinted={revealed.includes(cell) && letters[cell] === tile.answer} solved={solved} styles={styles} onPick={onPick} />
            ) : <View key={cell} style={{ width: size, height: size }} />;
          })}
        </View>
      ))}
    </View>
  );
}

/** Memoized, so a key press only redraws the squares it changes. */
const Tile = memo(function Tile({ cell, row, column, number, letter, size, current, inEntry, marked, hinted, solved, styles, onPick }: {
  cell: number; row: number; column: number; number: number | undefined; letter: string | undefined; size: number;
  current: boolean; inEntry: boolean; marked: boolean; hinted: boolean; solved: boolean; styles: Styles; onPick: (cell: number) => void;
}) {
  return (
    <Pressable testID={`cell-${cell}`} disabled={solved} onPress={() => onPick(cell)}
      accessibilityRole="button"
      accessibilityState={{ selected: current, disabled: solved }}
      accessibilityLabel={`${number ? `Number ${number}, ` : ''}row ${row + 1}, column ${column + 1}, ${letter || 'empty'}${marked ? ', incorrect' : ''}${hinted ? ', revealed' : ''}`}
      style={[styles.tile, { width: size, height: size }, inEntry && styles.tileInEntry, solved && styles.tileSolved, current && styles.tileCurrent, marked && styles.tileWrong, marked && current && styles.tileWrongCurrent]}>
      {number !== undefined && (
        <Text allowFontScaling={false} style={[styles.number, { fontSize: Math.max(7, Math.min(11, Math.round(size * 0.27))) }, current && !marked && styles.currentText]}>
          {number}
        </Text>
      )}
      {letter ? (
        <Text allowFontScaling={false} style={[styles.letter, { fontSize: Math.round(size * 0.54), paddingTop: Math.round(size * 0.16) }, current && !marked && styles.currentText, marked && styles.wrongText, marked && current && styles.wrongCurrentText]}>
          {letter}
        </Text>
      ) : null}
      {marked && <View style={styles.errorMark} />}
      {hinted && <View style={styles.hintMark} />}
    </Pressable>
  );
});

type Styles = ReturnType<typeof createStyles>;

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    frame: { backgroundColor: colors.boardFrame, padding: 1, borderRadius: 4, overflow: 'hidden' },
    row: { flexDirection: 'row' },
    tile: { backgroundColor: colors.white, borderWidth: 0.5, borderColor: colors.tileBorder, justifyContent: 'center', alignItems: 'center' },
    tileInEntry: { backgroundColor: colors.sage },
    tileCurrent: { backgroundColor: colors.gold },
    tileSolved: { backgroundColor: colors.tileSolved },
    tileWrong: { backgroundColor: colors.blush },
    tileWrongCurrent: { backgroundColor: colors.blushCurrent },
    number: { fontFamily: sans, position: 'absolute', left: 2, top: 1, color: colors.pine, fontWeight: '600', includeFontPadding: false },
    letter: { fontFamily: sans, width: '100%', textAlign: 'center', color: colors.pine, fontWeight: '700', includeFontPadding: false },
    currentText: { color: colors.tileCurrentText },
    wrongText: { color: colors.red },
    wrongCurrentText: { color: colors.tileWrongCurrentText },
    // The little corner on a square that a hint filled in.
    hintMark: { position: 'absolute', top: 0, right: 0, width: 0, height: 0, borderTopWidth: 8, borderLeftWidth: 8, borderTopColor: colors.amber, borderLeftColor: 'transparent' },
    errorMark: { width: 5, height: 5, borderRadius: 3, position: 'absolute', right: 3, bottom: 3, backgroundColor: colors.red },
  });
}
