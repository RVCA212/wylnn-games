/** The vibes that players choose from, in the order that Settings shows them: as emojis, with a name for screen readers. */
export const vibes = [
  { id: 'light', label: 'Light', emojis: '☀️🌼📖' },
  { id: 'dark', label: 'Dark', emojis: '🌙🦉⭐' },
  { id: 'wylnn', label: 'Wylnn', emojis: '👾💜✨' },
  { id: 'boyish', label: 'Boyish', emojis: '🚀⚽🦖' },
  { id: 'girlish', label: 'Girlish', emojis: '🎀🌸💖' },
  { id: 'nature', label: 'Nature', emojis: '🌳🍄🌻' },
  { id: 'cyberpunk', label: 'Cyberpunk', emojis: '🤖⚡🌃' },
  { id: 'mono', label: 'Monochrome', emojis: '🐼🎹🏁' },
] as const;

export type ThemeMode = (typeof vibes)[number]['id'];

export type ThemeColors = {
  paper: string;
  white: string;
  pine: string;
  muted: string;
  line: string;
  sage: string;
  keyboard: string;
  gold: string;
  amber: string;
  blush: string;
  blushCurrent: string;
  red: string;
  dayWrap: string;
  dayTabToday: string;
  dayTabTodayBorder: string;
  dayTabSolved: string;
  dayShortActive: string;
  dayNumSolved: string;
  todayDot: string;
  todayDotActive: string;
  tileSolved: string;
  cluePressed: string;
  smallButton: string;
  keyAction: string;
  overlay: string;
  winCardBg: string;
  winCardTitle: string;
  winCardCopy: string;
  winBadgeBg: string;
  winBadgeText: string;
  primaryBtnBg: string;
  primaryBtnText: string;
  markBg: string;
  markCream: string;
  boardFrame: string;
  tileBorder: string;
  activeTabBg: string;
  activeTabText: string;
  activeTabSolvedText: string;
  tileCurrentText: string;
  tileWrongCurrentText: string;
  toggleTrackOff: string;
  toggleTrackOn: string;
  toggleThumb: string;
  confetti: readonly string[];
};

/** The colors that make a vibe. `vibe` works out the others from them. All are #RRGGBB. */
type Seeds = {
  dark: boolean;
  /** The page, and the cards, keys and squares on it. */
  paper: string;
  card: string;
  /** The text, the quieter text, and the text that stands out. */
  ink: string;
  muted: string;
  spot: string;
  line: string;
  /** Behind the keys and the days, and the buttons on the page. */
  panel: string;
  button: string;
  /** The squares of the active word, the current square and its letter, and the squares of a solved puzzle. */
  word: string;
  cursor: string;
  onCursor: string;
  solved: string;
  /** The chosen day, the main buttons and the logo, with what is on them. */
  accent: string;
  onAccent: string;
  /** Solved days. */
  good: string;
  /** Wrong letters, their squares, and the current square when it is wrong. */
  red: string;
  blush: string;
  blushCurrent: string;
  /** Behind the squares, and the lines between them. */
  frame: string;
  grid: string;
  confetti: readonly string[];
};

/** A color between two others, both as #RRGGBB. */
function mix(from: string, to: string, amount: number) {
  const channel = (at: number) => {
    const [a, b] = [from, to].map((color) => parseInt(color.slice(at, at + 2), 16)) as [number, number];
    return Math.round(a + (b - a) * amount).toString(16).padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const shade = (color: string, amount: number) => mix(color, '#000000', amount);
const tint = (color: string, amount: number) => mix(color, '#FFFFFF', amount);

function vibe(seeds: Seeds): ThemeColors {
  const { dark, paper, card, ink, muted, spot, line, panel, button, word, cursor, onCursor, solved, accent, onAccent, good, red, blush, blushCurrent, frame, grid, confetti } = seeds;
  const win = dark ? word : ink;
  const onWin = dark ? ink : card;
  return {
    paper, white: card, pine: ink, muted, line, sage: word, keyboard: panel, gold: cursor, amber: spot, blush, blushCurrent, red,
    dayWrap: panel,
    dayTabToday: mix(panel, cursor, 0.1),
    dayTabTodayBorder: mix(panel, cursor, 0.6),
    dayTabSolved: dark ? mix(panel, good, 0.12) : solved,
    dayShortActive: onAccent,
    dayNumSolved: good,
    todayDot: spot,
    todayDotActive: onAccent,
    tileSolved: solved,
    cluePressed: mix(card, word, 0.5),
    smallButton: button,
    keyAction: dark ? tint(card, 0.09) : mix(panel, ink, 0.12),
    overlay: dark ? '#000000B8' : `${ink}A6`,
    winCardBg: win,
    winCardTitle: onWin,
    winCardCopy: mix(onWin, win, 0.14),
    winBadgeBg: cursor,
    winBadgeText: onCursor,
    primaryBtnBg: accent,
    primaryBtnText: onAccent,
    markBg: accent,
    markCream: onAccent,
    boardFrame: frame,
    tileBorder: grid,
    activeTabBg: accent,
    activeTabText: onAccent,
    activeTabSolvedText: onAccent,
    tileCurrentText: onCursor,
    tileWrongCurrentText: dark ? tint(red, 0.6) : shade(red, 0.3),
    toggleTrackOff: dark ? tint(card, 0.14) : mix(panel, ink, 0.14),
    toggleTrackOn: accent,
    toggleThumb: '#FFFFFF',
    confetti,
  };
}

const partyColors = ['#F3CC78', '#E84855', '#3BB273', '#4D9DE0', '#FF8C42', '#C86DD7', '#FFFDF7', '#FFD166', '#2EC4B6'];

export const themes: Record<ThemeMode, ThemeColors> = {
  light: {
    paper: '#F8F6EE',
    white: '#FFFDF7',
    pine: '#18392E',
    muted: '#4F665A',
    line: '#D6DBCD',
    sage: '#DFEADB',
    keyboard: '#E8EDE1',
    gold: '#F3CC78',
    amber: '#9A6914',
    blush: '#F7DED6',
    blushCurrent: '#F0B6A7',
    red: '#8F3B30',
    dayWrap: '#EBEEE4',
    dayTabToday: '#F5F0DF',
    dayTabTodayBorder: '#DEC484',
    dayTabSolved: '#E1ECDC',
    dayShortActive: '#C6D6C7',
    dayNumSolved: '#2B684A',
    todayDot: '#C98F1E',
    todayDotActive: '#F3CC78',
    tileSolved: '#EDF3E6',
    cluePressed: '#EDF2E6',
    smallButton: '#EDF0E6',
    keyAction: '#CFDECC',
    overlay: '#142B22A6',
    winCardBg: '#18392E',
    winCardTitle: '#FFFDF7',
    winCardCopy: '#DFEADB',
    winBadgeBg: '#F3CC78',
    winBadgeText: '#18392E',
    primaryBtnBg: '#18392E',
    primaryBtnText: '#FFFDF7',
    markBg: '#18392E',
    markCream: '#FFFDF7',
    boardFrame: '#18392E',
    tileBorder: '#18392E',
    activeTabBg: '#18392E',
    activeTabText: '#FFFDF7',
    activeTabSolvedText: '#F3CC78',
    tileCurrentText: '#18392E',
    tileWrongCurrentText: '#8F3B30',
    toggleTrackOff: '#CFD6C5',
    toggleTrackOn: '#2D6B4F',
    toggleThumb: '#FFFDF7',
    confetti: partyColors,
  },
  dark: {
    paper: '#111A16',
    white: '#1B2822',
    pine: '#ECF2EC',
    muted: '#96ACA0',
    line: '#2D3F36',
    sage: '#254135',
    keyboard: '#15201B',
    gold: '#D9AA46',
    amber: '#F0C466',
    blush: '#4A2322',
    blushCurrent: '#6E322E',
    red: '#FF9185',
    dayWrap: '#18241E',
    dayTabToday: '#2C2617',
    dayTabTodayBorder: '#7D6326',
    dayTabSolved: '#1D3729',
    dayShortActive: '#1E3328',
    dayNumSolved: '#6FE0A2',
    todayDot: '#E8B84B',
    todayDotActive: '#111A16',
    tileSolved: '#1E3529',
    cluePressed: '#25382F',
    smallButton: '#23332B',
    keyAction: '#2A3E34',
    overlay: '#000000B8',
    winCardBg: '#1F3B2E',
    winCardTitle: '#F5F8F4',
    winCardCopy: '#B8D6C4',
    winBadgeBg: '#D9AA46',
    winBadgeText: '#111A16',
    primaryBtnBg: '#3D8862',
    primaryBtnText: '#FFFDF7',
    markBg: '#254537',
    markCream: '#ECF2EC',
    boardFrame: '#090E0C',
    tileBorder: '#31463C',
    activeTabBg: '#D9AA46',
    activeTabText: '#111A16',
    activeTabSolvedText: '#111A16',
    tileCurrentText: '#111A16',
    tileWrongCurrentText: '#FFD2CC',
    toggleTrackOff: '#2D3F36',
    toggleTrackOn: '#3D8862',
    toggleThumb: '#F5F8F4',
    confetti: partyColors,
  },
  // The colors of the Wylnn app, with the pink of its mascot.
  wylnn: vibe({
    dark: true,
    paper: '#0B0B12', card: '#20202C', ink: '#FFFFFF', muted: '#ACACB4', spot: '#B79BFF', line: '#2C2C39',
    panel: '#16161F', button: '#20202C',
    word: '#44317F', cursor: '#CC5BCD', onCursor: '#14061C', solved: '#2B2350',
    accent: '#8B5CF6', onAccent: '#FFFFFF', good: '#7CF5D0',
    red: '#FF9A9A', blush: '#4D1F28', blushCurrent: '#8A2F3D',
    frame: '#050509', grid: '#3A3A4B',
    confetti: ['#8B5CF6', '#CC5BCD', '#FFFFFF', '#7CF5D0', '#FF5CA8', '#C4B0FF'],
  }),
  boyish: vibe({
    dark: false,
    paper: '#E8F2FC', card: '#FFFFFF', ink: '#12305C', muted: '#456189', spot: '#A84600', line: '#BDD5EE',
    panel: '#D3E5F8', button: '#D3E5F8',
    word: '#B9DBFF', cursor: '#FF9F45', onCursor: '#12305C', solved: '#D3F3E6',
    accent: '#1D5FC4', onAccent: '#FFFFFF', good: '#0E6A5B',
    red: '#B3201A', blush: '#FFD9D5', blushCurrent: '#FFB1A9',
    frame: '#12305C', grid: '#12305C',
    confetti: ['#1D5FC4', '#FF9F45', '#59B8FF', '#FFD23F', '#E5383B', '#FFFFFF', '#2EC4B6'],
  }),
  // Mistakes are peach here, because pink ones would look like the active word.
  girlish: vibe({
    dark: false,
    paper: '#FFF0F6', card: '#FFFCFD', ink: '#5C1A44', muted: '#8B4B70', spot: '#B01E6B', line: '#F5C6DB',
    panel: '#FCDCE9', button: '#FCDCE9',
    word: '#FFCBE1', cursor: '#C6A0FF', onCursor: '#431233', solved: '#F3E6FF',
    accent: '#CF2E7F', onAccent: '#FFFFFF', good: '#7A3FB8',
    red: '#9C3A00', blush: '#FFE0C2', blushCurrent: '#FFBE85',
    frame: '#7A2A5C', grid: '#B05C8C',
    confetti: ['#FF6FAE', '#C6A0FF', '#FFC2DD', '#FFD76E', '#FFFFFF', '#CF2E7F', '#9BE3DE'],
  }),
  // Leaves, with wooden lines around the squares.
  nature: vibe({
    dark: false,
    paper: '#DDEBCB', card: '#FFFBEE', ink: '#2F2A16', muted: '#4C5030', spot: '#7F4A12', line: '#C2CFA4',
    panel: '#D6C49E', button: '#C9DDB0',
    word: '#C6E5A0', cursor: '#F5A31F', onCursor: '#2F2A16', solved: '#E3F0C8',
    accent: '#3F6B22', onAccent: '#FFFBEE', good: '#31591A',
    red: '#9E2A16', blush: '#F9D3C2', blushCurrent: '#F0A78E',
    frame: '#5A3A1E', grid: '#7A5530',
    confetti: ['#5E9732', '#A9D47A', '#FFC53A', '#E2703A', '#8F6236', '#FFFBEE', '#6FB7D9'],
  }),
  cyberpunk: vibe({
    dark: true,
    paper: '#0D0322', card: '#1B0D3B', ink: '#D8FBFF', muted: '#A893E0', spot: '#22E6FF', line: '#43217F',
    panel: '#160733', button: '#2A1457',
    word: '#7A0F72', cursor: '#FCEE21', onCursor: '#16042E', solved: '#083F4F',
    accent: '#FF2E9A', onAccent: '#1C0220', good: '#3DFFB0',
    red: '#FF9C7A', blush: '#5A1D12', blushCurrent: '#99341C',
    frame: '#04010C', grid: '#1794AD',
    confetti: ['#FF2E9A', '#22E6FF', '#FCEE21', '#3DFFB0', '#9D4DFF', '#FFFFFF'],
  }),
  // Shades of gray on black, with a red pen for mistakes.
  mono: {
    ...vibe({
      dark: true,
      paper: '#0E0E0E', card: '#242424', ink: '#F5F5F5', muted: '#A8A8A8', spot: '#D6D6D6', line: '#383838',
      panel: '#181818', button: '#282828',
      word: '#505050', cursor: '#F5F5F5', onCursor: '#111111', solved: '#3A3A3A',
      accent: '#F5F5F5', onAccent: '#111111', good: '#D6D6D6',
      red: '#FF8F87', blush: '#4A1F1C', blushCurrent: '#8A302A',
      frame: '#000000', grid: '#4C4C4C',
      confetti: ['#FFFFFF', '#DADADA', '#B5B5B5', '#8F8F8F', '#6A6A6A'],
    }),
    // Not the white of the buttons, because the thumb on it is white too.
    toggleTrackOn: '#8A8A8A',
  },
};
