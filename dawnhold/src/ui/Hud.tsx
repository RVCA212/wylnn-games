/**
 * The panels over the map during a match: what the clan has, messages, the
 * quick buttons beside the minimap, and what is selected with its buttons.
 * It shows a `HudModel` and reports presses; it decides nothing.
 */
import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Canvas, Picture } from '@shopify/react-native-skia';
import type { Insets } from '@wylnn/sdk';
import { settlerPicture } from '../draw/figures';
import type { Resource } from '../sim/defs';
import type { ButtonInfo, CostPart, HudButton, HudModel } from './hudModel';
import type { Action, Rect, Toast } from './session';

export const INK = '#F3EBD8';
export const MUTED = 'rgba(243, 235, 216, 0.62)';
export const PANEL = 'rgba(11, 16, 12, 0.84)';
export const EDGE = 'rgba(243, 235, 216, 0.16)';
export const AMBER = '#F2B33D';
export const AMBER_INK = '#2A1B00';
const RED = '#F0554B';
const GREEN = '#6BDD7A';

const RESOURCE_NAMES: Record<Resource, string> = { food: 'Food', wood: 'Wood', ore: 'Ore' };

/** Each resource has its own shape as well as its own color, so that color is not the only clue. */
export function ResourceMark({ resource, size = 10 }: { resource: Resource; size?: number }) {
  if (resource === 'food') return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#E8536F' }} />;
  if (resource === 'wood') return <View style={{ width: size * 1.2, height: size * 0.7, borderRadius: 2, backgroundColor: '#B98A55' }} />;
  return <View style={{ width: size * 0.8, height: size * 0.8, backgroundColor: '#E7AE3C', transform: [{ rotate: '45deg' }] }} />;
}

/** A pencil with its tip at the bottom left. */
function PencilMark({ color }: { color: string }) {
  return (
    <View style={styles.pencil}>
      <View style={[styles.pencilEnd, { backgroundColor: color }]} />
      <View style={[styles.pencilBody, { backgroundColor: color }]} />
      <View style={[styles.pencilTip, { borderTopColor: color }]} />
    </View>
  );
}

/** One of the settlers, drawn from the same model as those on the map, and a red arrow that points the way in. */
function SettlerMark() {
  const picture = useMemo(() => settlerPicture(SETTLER_SIZE), []);
  return (
    <View style={styles.settlerMark} pointerEvents="none">
      <Canvas style={styles.settler}>
        <Picture picture={picture} />
      </Canvas>
      <View style={styles.arrowShaft} />
      <View style={styles.arrowTip} />
    </View>
  );
}

function Stock({ resource, amount }: { resource: Resource; amount: number }) {
  return (
    <View style={styles.stock} accessibilityLabel={`${RESOURCE_NAMES[resource]}: ${amount}`}>
      <ResourceMark resource={resource} />
      <Text style={styles.stockValue} testID={`hud-${resource}`}>
        {amount}
      </Text>
    </View>
  );
}

/** `dark` is for a cost on a bright button. */
function CostRow({ cost, dark }: { cost: CostPart[]; dark: boolean }) {
  return (
    <View style={styles.costRow}>
      {cost.map((part) => (
        <View key={part.resource} style={styles.costPart}>
          <ResourceMark resource={part.resource} size={7} />
          <Text style={[styles.costValue, dark ? styles.commandLabelGo : part.short && styles.costShort]}>{part.amount}</Text>
        </View>
      ))}
    </View>
  );
}

function describe(button: HudButton): string {
  const cost = button.cost.map((part) => `${part.amount} ${part.resource}`).join(', ');
  return [button.label, button.purpose, cost, button.note].filter(Boolean).join(', ');
}

interface CommandButtonProps {
  button: HudButton;
  onAction: (action: Action) => void;
  /** The key of the button that is held down, or an empty string when the finger has left it. */
  onHold: (key: string) => void;
}

function CommandButton({ button, onAction, onHold }: CommandButtonProps) {
  // A bright button that cannot be used now would be a muddy one: it gets the plain look.
  const bright = button.tone === 'go' && !button.dim;
  // The picture stands for the words; screen readers and the popup still have them.
  const icon = button.action.type === 'shelter';
  return (
    <Pressable
      testID={`cmd-${button.key}`}
      accessibilityRole="button"
      accessibilityLabel={describe(button)}
      accessibilityHint={button.info?.text}
      accessibilityState={{ disabled: button.dim, selected: button.lit }}
      onPress={() => onAction(button.action)}
      // After a long press React Native leaves out `onPress`: reading about a thing never buys it.
      onLongPress={button.info ? () => onHold(button.key) : undefined}
      delayLongPress={HOLD_MS}
      onPressOut={() => onHold('')}
      style={({ pressed }) => [
        styles.command,
        bright && styles.commandGo,
        button.tone === 'stop' && styles.commandStop,
        button.lit && styles.commandLit,
        button.dim && styles.commandDim,
        pressed && styles.pressed,
      ]}
    >
      {icon ? (
        <SettlerMark />
      ) : (
        <Text style={[styles.commandLabel, bright && styles.commandLabelGo]} numberOfLines={2}>
          {button.label}
        </Text>
      )}
      {button.purpose ? (
        <Text style={styles.commandNote} numberOfLines={1}>
          {button.purpose}
        </Text>
      ) : null}
      {button.cost.length > 0 ? <CostRow cost={button.cost} dark={bright} /> : null}
      {button.note && !icon ? (
        <Text style={[styles.commandNote, bright && styles.commandLabelGo]} numberOfLines={1}>
          {button.note}
        </Text>
      ) : null}
    </Pressable>
  );
}

function InfoPopup({ info }: { info: ButtonInfo }) {
  return (
    <View style={styles.info} testID="info">
      <Text style={styles.cardTitle}>{info.title}</Text>
      <Text style={styles.infoText}>{info.text}</Text>
      {info.cost.length > 0 ? <CostRow cost={info.cost} dark={false} /> : null}
      {info.facts.map((fact) => (
        <View key={fact.label} style={styles.fact}>
          <Text style={styles.factLabel}>{fact.label}</Text>
          <Text style={styles.factValue}>{fact.value}</Text>
        </View>
      ))}
    </View>
  );
}

function ToastView({ toast, onAction }: { toast: Toast; onAction: (action: Action) => void }) {
  const at = toast.at;
  const tone = toast.tone === 'good' ? styles.toastGood : toast.tone === 'bad' ? styles.toastBad : null;
  const body = (
    <Text style={styles.toastText} numberOfLines={2}>
      {toast.text}
      {at ? '  ›' : ''}
    </Text>
  );
  if (!at) {
    // Nothing to press: a finger on it is for the map behind it.
    return (
      <View style={[styles.toast, tone]} pointerEvents="none" testID="toast">
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID="toast"
      accessibilityRole="button"
      accessibilityLabel={`${toast.text}. Show on the map.`}
      onPress={() => onAction({ type: 'look', x: at.x, y: at.y })}
      style={({ pressed }) => [styles.toast, tone, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

export interface HudProps {
  model: HudModel;
  insets: Insets;
  /** Where the minimap is drawn; the quick buttons go beside it. */
  minimap: Rect;
  onAction: (action: Action) => void;
}

export const Hud = memo(function Hud({ model, insets, minimap, onAction }: HudProps) {
  const full = model.pop >= model.popCap;
  // The card is as wide as one row of its buttons, between three and five of them.
  const columns = model.columns || Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, model.buttons.length, model.queue.length));
  const cardWidth = columns * COMMAND_WIDTH + (columns - 1) * COMMAND_GAP + 2 * CARD_PADDING + 2;
  const [held, setHeld] = useState('');
  const info = model.buttons.find((button) => button.key === held)?.info;
  // A button that goes away under the finger does not report that the finger left it.
  const gone = held !== '' && !info;
  useEffect(() => {
    if (gone) setHeld('');
  }, [gone]);
  const hold = (key: string): void => {
    setHeld(key);
    if (key !== '' && model.hint) onAction({ type: 'read' });
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={[styles.bar, { top: insets.top + 8, left: insets.left + 8 }]} pointerEvents="none">
        <Stock resource="food" amount={model.resources.food} />
        <Stock resource="wood" amount={model.resources.wood} />
        <Stock resource="ore" amount={model.resources.ore} />
        <View style={styles.stock} accessibilityLabel={`People: ${model.pop} of ${model.popCap}`}>
          <Text style={styles.stockLabel}>People</Text>
          <Text style={[styles.stockValue, full && styles.costShort]} testID="hud-pop">
            {model.pop}/{model.popCap}
          </Text>
        </View>
        <Text style={styles.era} testID="hud-era">
          {model.era}
        </Text>
        <Text style={styles.clock}>{model.clock}</Text>
      </View>

      <View style={[styles.toasts, { top: insets.top + 44 }]} pointerEvents="box-none">
        {model.pencil ? (
          <View style={[styles.toast, styles.toastHint]} pointerEvents="none" testID="pencil-hint">
            <Text style={styles.toastText}>Draw a circle around your people</Text>
          </View>
        ) : null}
        {model.toasts.map((toast) => (
          <ToastView key={toast.id} toast={toast} onAction={onAction} />
        ))}
      </View>

      <View style={[styles.quick, { left: minimap.x + minimap.width + 10, top: minimap.y - MINIMAP_FRAME, height: minimap.height + 2 * MINIMAP_FRAME }]} pointerEvents="box-none">
        <Pressable
          testID="quick-pencil"
          accessibilityRole="button"
          accessibilityLabel="Select people by drawing a circle around them"
          accessibilityState={{ selected: model.pencil }}
          onPress={() => onAction({ type: 'pencil' })}
          style={({ pressed }) => [styles.quickButton, model.pencil && styles.quickLit, pressed && styles.pressed]}
        >
          <PencilMark color={model.pencil ? AMBER_INK : INK} />
          <Text style={[styles.quickLabel, model.pencil && styles.commandLabelGo]}>Select</Text>
        </Pressable>
        <Pressable
          testID="quick-idle"
          accessibilityRole="button"
          accessibilityLabel={`Settlers with nothing to do: ${model.idle}. Show the next one.`}
          onPress={() => onAction({ type: 'idle' })}
          style={({ pressed }) => [styles.quickButton, model.idle > 0 && styles.quickAlert, model.idle === 0 && styles.commandDim, pressed && styles.pressed]}
        >
          <Text style={styles.quickValue}>{model.idle}</Text>
          <Text style={styles.quickLabel}>Idle</Text>
        </Pressable>
        <Pressable
          testID="quick-army"
          accessibilityRole="button"
          accessibilityLabel={`Fighters: ${model.army}. Select all of them.`}
          onPress={() => onAction({ type: 'army' })}
          style={({ pressed }) => [styles.quickButton, model.army === 0 && styles.commandDim, pressed && styles.pressed]}
        >
          <Text style={styles.quickValue}>{model.army}</Text>
          <Text style={styles.quickLabel}>Army</Text>
        </Pressable>
      </View>

      {model.title ? (
        <View style={[styles.card, { width: cardWidth, right: insets.right + 8, bottom: insets.bottom + 8 }]}>
          {/* On a small screen a message is in the same place, and it matters more. */}
          {model.hint && model.toasts.length === 0 ? (
            <View style={styles.hintPlace} pointerEvents="none">
              <View style={[styles.toast, styles.toastHint]} testID="hold-hint">
                <Text style={styles.toastText}>{model.hint}</Text>
              </View>
            </View>
          ) : null}
          <View style={styles.cardHead}>
            <View style={styles.cardText}>
              <Text style={styles.cardTitle} numberOfLines={1} testID="selection">
                {model.title}
              </Text>
              {model.health >= 0 ? (
                <View style={styles.health}>
                  <View style={[styles.healthFill, { width: `${Math.round(Math.min(1, model.health) * 100)}%` }, model.health <= 0.35 && styles.healthLow]} />
                </View>
              ) : null}
              <Text style={styles.cardDetail} numberOfLines={2}>
                {model.detail}
              </Text>
            </View>
            <Pressable
              testID="deselect"
              accessibilityRole="button"
              accessibilityLabel="Clear the selection"
              hitSlop={8}
              onPress={() => onAction({ type: 'deselect' })}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <Text style={styles.closeLabel}>×</Text>
            </Pressable>
          </View>

          {model.queue.length > 0 ? (
            <View style={styles.queue}>
              {model.queue.map((entry, at) => (
                <Pressable
                  key={at}
                  testID={`queue-${at}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${entry.label}. Take it out of the queue.`}
                  onPress={() => onAction({ type: 'unqueue', index: at })}
                  style={({ pressed }) => [styles.queueItem, pressed && styles.pressed]}
                >
                  <Text style={styles.queueLabel} numberOfLines={1}>
                    {entry.label}
                  </Text>
                  {at === 0 ? (
                    <View style={styles.progress}>
                      <View style={[styles.progressFill, { width: `${Math.round(entry.progress * 100)}%` }]} />
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.commands}>
            {model.buttons.map((button) => (
              <CommandButton key={button.key} button={button} onAction={onAction} onHold={hold} />
            ))}
          </View>
        </View>
      ) : null}

      {info ? (
        // Beside the card, where the hand on the button does not hide it.
        <View style={[styles.infoPlace, { left: insets.left + 8, right: insets.right + 8 + cardWidth + 6, bottom: insets.bottom + 8 }]} pointerEvents="none">
          <InfoPopup info={info} />
        </View>
      ) : null}
    </View>
  );
});

/** Holding a button down for this long opens its popup. Long enough that a slow press is still a press. */
const HOLD_MS = 400;

/** The frame that is drawn around the minimap, in points. */
const MINIMAP_FRAME = 2;
const COMMAND_WIDTH = 74;
/** The picture of a settler on a button, in points along each side. */
const SETTLER_SIZE = 46;
const COMMAND_GAP = 4;
const CARD_PADDING = 8;
const MIN_COLUMNS = 3;
const MAX_COLUMNS = 5;

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
  settlerMark: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settler: {
    width: SETTLER_SIZE,
    height: SETTLER_SIZE,
  },
  arrowShaft: {
    width: 9,
    height: 5,
    backgroundColor: RED,
  },
  arrowTip: {
    width: 0,
    height: 0,
    borderTopWidth: 7,
    borderBottomWidth: 7,
    borderLeftWidth: 9,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: RED,
  },
  pencil: {
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
  },
  pencilEnd: {
    width: 5,
    height: 2,
    marginBottom: 1,
    borderTopLeftRadius: 1.5,
    borderTopRightRadius: 1.5,
  },
  pencilBody: {
    width: 5,
    height: 8,
  },
  pencilTip: {
    borderLeftWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopWidth: 4,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: EDGE,
    backgroundColor: PANEL,
  },
  stock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stockLabel: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '700',
  },
  stockValue: {
    minWidth: 26,
    color: INK,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  era: {
    color: AMBER,
    fontSize: 12,
    fontWeight: '800',
  },
  clock: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  toasts: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 4,
  },
  toast: {
    maxWidth: 340,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: EDGE,
    backgroundColor: PANEL,
  },
  toastGood: {
    borderColor: GREEN,
  },
  toastBad: {
    borderColor: RED,
  },
  toastHint: {
    borderColor: AMBER,
  },
  toastText: {
    color: INK,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  quick: {
    position: 'absolute',
    gap: 4,
  },
  // Together the three are as high as the minimap beside them.
  quickButton: {
    flex: 1,
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: EDGE,
    backgroundColor: PANEL,
  },
  quickAlert: {
    borderColor: AMBER,
  },
  quickLit: {
    borderColor: AMBER,
    backgroundColor: AMBER,
  },
  quickValue: {
    color: INK,
    fontSize: 14,
    lineHeight: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  quickLabel: {
    color: MUTED,
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  card: {
    position: 'absolute',
    padding: CARD_PADDING,
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: EDGE,
    backgroundColor: PANEL,
  },
  // Over the top edge of the card, near the buttons it is about. It can be wider than a small card.
  hintPlace: {
    position: 'absolute',
    right: 0,
    bottom: '100%',
    width: 340,
    marginBottom: 6,
    alignItems: 'flex-end',
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardText: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    color: INK,
    fontSize: 15,
    fontWeight: '800',
  },
  cardDetail: {
    color: MUTED,
    fontSize: 11,
    lineHeight: 14,
  },
  health: {
    height: 4,
    width: 120,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(243, 235, 216, 0.18)',
  },
  healthFill: {
    height: 4,
    backgroundColor: GREEN,
  },
  healthLow: {
    backgroundColor: RED,
  },
  close: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: 'rgba(243, 235, 216, 0.12)',
  },
  closeLabel: {
    color: INK,
    fontSize: 20,
    fontWeight: '600',
    lineHeight: 22,
  },
  queue: {
    flexDirection: 'row',
    gap: COMMAND_GAP,
  },
  queueItem: {
    width: COMMAND_WIDTH,
    height: 30,
    paddingHorizontal: 4,
    justifyContent: 'center',
    gap: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(243, 235, 216, 0.1)',
  },
  queueLabel: {
    color: INK,
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  progress: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(243, 235, 216, 0.2)',
  },
  progressFill: {
    height: 3,
    backgroundColor: AMBER,
  },
  commands: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: COMMAND_GAP,
  },
  command: {
    width: COMMAND_WIDTH,
    minHeight: 54,
    paddingHorizontal: 2,
    paddingVertical: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: 'rgba(243, 235, 216, 0.12)',
  },
  commandGo: {
    backgroundColor: AMBER,
  },
  commandStop: {
    backgroundColor: 'rgba(240, 85, 75, 0.22)',
  },
  commandLit: {
    borderColor: AMBER,
    backgroundColor: 'rgba(242, 179, 61, 0.28)',
  },
  commandDim: {
    opacity: 0.45,
  },
  commandLabel: {
    color: INK,
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  commandLabelGo: {
    color: AMBER_INK,
  },
  commandNote: {
    color: MUTED,
    fontSize: 9,
    fontWeight: '700',
  },
  costRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  costPart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  costValue: {
    color: INK,
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  costShort: {
    color: RED,
  },
  infoPlace: {
    position: 'absolute',
    alignItems: 'flex-end',
  },
  // Not see-through like the other panels: it can lie over the minimap and its buttons.
  info: {
    width: '100%',
    maxWidth: 250,
    padding: 10,
    gap: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AMBER,
    backgroundColor: '#0B100C',
  },
  infoText: {
    color: INK,
    fontSize: 12,
    lineHeight: 16,
  },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  factLabel: {
    color: MUTED,
    fontSize: 11,
    lineHeight: 14,
  },
  factValue: {
    flexShrink: 1,
    color: INK,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    textAlign: 'right',
  },
});
