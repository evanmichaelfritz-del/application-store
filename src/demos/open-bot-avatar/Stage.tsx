import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { CARD_CSS } from './cardCss';
import { COLOR_ROW, DEFAULT_PRESET_ID, PRESETS, presetById, type PresetGroup } from './presets';
import { mountAvatar, subscribeFrames, type AvatarMaterial, type AvatarOptions, type MountedAvatar } from './vendor/core/dom';
import { fluffy } from './vendor/core/dom/materials/fluffy';
import { glass } from './vendor/core/dom/materials/glass';
import { validateAvatar } from './vendor/core';
import type { AvatarDefinition, AvatarMood, AvatarState } from './vendor/core/types';

const STATES: readonly AvatarState[] = ['idle', 'thinking', 'working', 'waiting', 'blocked', 'done'];
const MOODS: readonly AvatarMood[] = ['neutral', 'happy'];
type Finish = 'flat' | 'fluffy' | 'glass';
const FINISHES: readonly Finish[] = ['flat', 'fluffy', 'glass'];
const GROUPS: readonly PresetGroup[] = ['Examples', 'More'];
/**
 * If Fluffy or Glass is showing, a frame over 250 ms counts only when the
 * avatar's own paint is at least 40% of that frame, or when no other long
 * work overlapped it. Three counted frames in a row switch the finish to
 * Flat, and the first two frames after Fluffy or Glass is chosen are skipped.
 * One own paint of at least 1000 ms switches the finish to Flat on that paint,
 * using the full paint time, not only the part that falls inside the frame.
 * A paint in the first frame after Fluffy or Glass is chosen is not counted.
 * Browsers that cannot see other long work on the page
 * use three slow frames in a row over 250 ms instead. A hidden page does not
 * count, and showing the page again resets the clock. A frame on time clears
 * the run.
 */
const STALL_MS = 250;
const STALL_FRAMES = 3;
/** Frames to ignore after Fluffy or Glass starts, covering the first paint. */
const WARMUP_FRAMES = 2;
/** A gap this full of the avatar's paint counts even when that paint is a long task. */
const PAINT_SHARE = 0.4;
/** An own paint this long switches to Flat. Measured from measure() to draw(), not clipped to the gap. */
const STALL_CAP_MS = 1000;

interface TimeSpan {
  start: number;
  end: number;
}

function spanOverlaps(span: TimeSpan, start: number, end: number): boolean {
  return span.start < end && span.end > start;
}

/**
 * Clipped time of paints that start inside the gap. A paint that started
 * earlier does not leak in, and a paint is not counted again in the next gap.
 */
function paintInGap(spans: readonly TimeSpan[], start: number, end: number): { painted: number; pending: TimeSpan[] } {
  let painted = 0;
  const pending: TimeSpan[] = [];
  for (const span of spans) {
    if (span.start < start || span.start >= end) {
      if (span.start >= end) pending.push(span);
      continue;
    }
    const to = Math.min(span.end, end);
    if (to > span.start) painted += to - span.start;
  }
  return { painted, pending };
}

function stateLabel(state: AvatarState): string {
  switch (state) {
    case 'idle':
      return 'Idle';
    case 'thinking':
      return 'Thinking';
    case 'working':
      return 'Working';
    case 'waiting':
      return 'Waiting';
    case 'blocked':
      return 'Blocked';
    case 'done':
      return 'Done';
    default: {
      const never: never = state;
      return never;
    }
  }
}

function moodLabel(mood: AvatarMood): string {
  switch (mood) {
    case 'neutral':
      return 'Neutral';
    case 'happy':
      return 'Happy';
    default: {
      const never: never = mood;
      return never;
    }
  }
}

function finishLabel(finish: Finish): string {
  switch (finish) {
    case 'flat':
      return 'Flat';
    case 'fluffy':
      return 'Fluffy';
    case 'glass':
      return 'Glass';
    default: {
      const never: never = finish;
      return never;
    }
  }
}

function finishValue(finish: Finish): AvatarMaterial {
  switch (finish) {
    case 'flat':
      return 'flat';
    case 'fluffy':
      return fluffy;
    case 'glass':
      return glass;
    default: {
      const never: never = finish;
      return never;
    }
  }
}

function useCardCss(): void {
  useEffect(() => {
    if (document.getElementById('oba-card-css')) return;
    const style = document.createElement('style');
    style.id = 'oba-card-css';
    style.textContent = CARD_CSS;
    document.head.appendChild(style);
  }, []);
}

type GlKind = 'none' | 'software' | 'gpu';
let glKind: GlKind | null = null;

/**
 * `none` when the page has no WebGL2. `software` for SwiftShader, llvmpipe,
 * and other software renderers. `gpu` for a real GPU string. The server has
 * no canvas, so it reports `gpu` and does not cache that answer.
 */
function webglKind(): GlKind {
  if (glKind !== null) return glKind;
  if (typeof document === 'undefined') return 'gpu';
  glKind = 'none';
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return glKind;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  glKind = /swiftshader|llvmpipe|software/i.test(renderer) ? 'software' : 'gpu';
  return glKind;
}

function softwareWebGL(): boolean {
  return webglKind() === 'software';
}

function startingFinish(): Finish {
  return webglKind() === 'gpu' ? 'fluffy' : 'flat';
}

function stallLine(finish: 'fluffy' | 'glass'): string {
  switch (finish) {
    case 'fluffy':
      return 'Fluffy was too slow here, so the finish is Flat.';
    case 'glass':
      return 'Glass was too slow here, so the finish is Flat.';
    default: {
      const never: never = finish;
      return never;
    }
  }
}

function startingPreset() {
  const preset = presetById(DEFAULT_PRESET_ID);
  if (!preset) throw new Error('cat preset missing');
  return preset;
}

const initial = startingPreset();

/** One live avatar and the controls that drive it. */
export function OpenBotAvatarStage({ credit }: { credit?: ReactNode }) {
  useCardCss();
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<MountedAvatar | null>(null);
  const [compact, setCompact] = useState(false);
  const [definition, setDefinition] = useState<AvatarDefinition>(initial.definition);
  const [color, setColor] = useState(initial.color);
  const [finish, setFinish] = useState<Finish>(startingFinish);
  const [avatarState, setAvatarState] = useState<AvatarState>('idle');
  const [mood, setMood] = useState<AvatarMood>('neutral');
  const [followPointer, setFollowPointer] = useState(true);
  const [presetId, setPresetId] = useState(DEFAULT_PRESET_ID);
  const [json, setJson] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [stall, setStall] = useState<string | null>(null);

  const options: AvatarOptions = {
    definition,
    color,
    material: finishValue(finish),
    state: avatarState,
    mood,
    followPointer,
    reducedMotion: 'system',
    label: definition.name,
  };
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const software = softwareWebGL();

  useLayoutEffect(() => {
    const parent = frameRef.current?.parentElement;
    setCompact(!!parent && parent.clientWidth > 0 && parent.clientWidth < 480);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const avatar = mountAvatar(host, {
      ...optionsRef.current,
      still: compact,
      followPointer: compact ? false : optionsRef.current.followPointer,
    });
    avatarRef.current = avatar;
    return () => {
      avatar.destroy();
      avatarRef.current = null;
    };
  }, [compact]);
  useEffect(() => {
    avatarRef.current?.update(optionsRef.current);
  }, [definition, color, finish, avatarState, mood, followPointer]);

  useEffect(() => {
    if (compact || (finish !== 'fluffy' && finish !== 'glass')) return;
    const line = stallLine(finish);
    let last = performance.now();
    let slow = 0;
    let raf = 0;
    let warmup = WARMUP_FRAMES;
    let t0 = 0;
    let paints: TimeSpan[] = [];
    const tasks: TimeSpan[] = [];
    // Subscribed after mountAvatar. The vendor clock measures every subscriber,
    // then draws them in that order. t0 is this subscriber's measure, which is
    // after the avatar's measure and before a draw. This draw runs after the
    // avatar's draw. The avatar is the only subscriber registered before this
    // one, so the span is that avatar's own paint.
    const unsubscribe = subscribeFrames({
      measure() {
        t0 = performance.now();
      },
      draw() {
        const end = performance.now();
        const dt = end - t0;
        if (dt > 0) paints.push({ start: t0, end });
        // Warmup is still WARMUP_FRAMES on the first paint. The next paint of
        // at least 1000 ms switches here. flushSync commits Flat before the
        // browser can start another overdue software frame.
        if (!document.hidden && warmup < WARMUP_FRAMES && dt >= STALL_CAP_MS) {
          flushSync(() => {
            setStall(line);
            setFinish('flat');
          });
        }
        return false;
      },
    });
    let tasksObserved = false;
    let observer: PerformanceObserver | null = null;
    const noteTask = (entry: PerformanceEntry) => {
      tasks.push({ start: entry.startTime, end: entry.startTime + entry.duration });
    };
    try {
      observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) noteTask(entry);
      });
      observer.observe({ type: 'longtask', buffered: true });
      tasksObserved = true;
    } catch {
      observer = null;
    }
    const drainTasks = () => {
      if (!observer) return;
      for (const entry of observer.takeRecords()) noteTask(entry);
    };
    const resetClock = () => {
      slow = 0;
      last = performance.now();
      paints = [];
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') resetClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const tick = (now: number) => {
      const gapStart = last;
      const gap = now - gapStart;
      last = now;
      drainTasks();
      const folded = paintInGap(paints, gapStart, now);
      paints = folded.pending;
      const painted = folded.painted;
      if (document.hidden) {
        slow = 0;
        raf = requestAnimationFrame(tick);
        return;
      }
      if (warmup > 0) {
        warmup -= 1;
        slow = 0;
        // The frame time is a few milliseconds before this frame's paint, so
        // that paint is still pending. Leave it for the next check.
        raf = requestAnimationFrame(tick);
        return;
      }
      let overlapped = false;
      if (tasksObserved) {
        for (const task of tasks) {
          if (spanOverlaps(task, gapStart, now)) {
            overlapped = true;
            break;
          }
        }
      }
      const kept: TimeSpan[] = [];
      for (const task of tasks) {
        if (task.end > gapStart) kept.push(task);
      }
      tasks.length = 0;
      for (const task of kept) tasks.push(task);
      // Safari and Firefox have no long-task entries. Three slow frames in a
      // row over 250 ms still drop, including three 400 ms JavaScript tasks.
      // That matches main.
      if (!tasksObserved) {
        if (gap > STALL_MS) {
          slow += 1;
          if (slow >= STALL_FRAMES) {
            setStall(line);
            setFinish('flat');
            return;
          }
        } else {
          slow = 0;
        }
      } else {
        const ownPaint = gap > 0 && painted >= gap * PAINT_SHARE;
        const quiet = !overlapped;
        // An own paint under 40% that overlaps a long task does not count.
        if (gap > STALL_MS && (ownPaint || quiet)) {
          slow += 1;
          if (slow >= STALL_FRAMES) {
            setStall(line);
            setFinish('flat');
            return;
          }
        } else {
          slow = 0;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [compact, finish]);

  function choosePreset(id: string): void {
    const preset = presetById(id);
    if (!preset) return;
    setPresetId(id);
    setDefinition(preset.definition);
    setColor(preset.color);
    setErrors([]);
  }

  function importJson(): void {
    const text = json.trim();
    if (!text) {
      setErrors(['Paste an avatar JSON object.']);
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      const message = error instanceof SyntaxError ? error.message : 'Invalid JSON';
      setErrors([message]);
      return;
    }
    const result = validateAvatar(parsed);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    const known = presetById(result.value.id);
    setDefinition(result.value);
    setPresetId(known ? result.value.id : '');
    if (known) setColor(known.color);
    setErrors([]);
  }

  useEffect(() => {
    if (errors.length === 0) return;
    const list = document.querySelector('[data-testid="oba-errors"]');
    const panel = list?.closest('.oba-panel');
    if (panel instanceof HTMLElement) panel.scrollTop = panel.scrollHeight;
  }, [errors]);

  const title = presetId ? definition.name : `Imported · ${definition.name}`;

  return (
    <div ref={frameRef} className={compact ? 'oba oba-compact' : 'oba'} data-testid="open-bot-avatar">
      <div className="oba-stage">
        <div ref={hostRef} className="oba-avatar-host" data-testid="oba-avatar" />
        {compact ? null : credit}
      </div>
      {compact ? null : (
      <div className="oba-panel">
        <p className="oba-name" data-testid="oba-name">
          {title}
        </p>
        <div className="oba-field" role="group" aria-label="State">
          <span className="oba-label">State</span>
          <div className="oba-states">
            {STATES.map((state) => (
              <button
                key={state}
                type="button"
                className="oba-chip"
                aria-pressed={avatarState === state}
                data-testid={`oba-state-${state}`}
                onClick={() => setAvatarState(state)}
              >
                {stateLabel(state)}
              </button>
            ))}
          </div>
        </div>
        <div className="oba-pair">
          <div className="oba-field" role="group" aria-label="Mood">
            <span className="oba-label">Mood</span>
            <div className="oba-row">
              {MOODS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="oba-chip"
                  aria-pressed={mood === item}
                  data-testid={`oba-mood-${item}`}
                  onClick={() => setMood(item)}
                >
                  {moodLabel(item)}
                </button>
              ))}
            </div>
          </div>
          <div className="oba-field" role="group" aria-label="Finish">
            <span className="oba-label">Finish</span>
            <div className="oba-row">
              {FINISHES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="oba-chip"
                  aria-pressed={finish === item}
                  data-testid={`oba-material-${item}`}
                  onClick={() => {
                    setStall(null);
                    setFinish(item);
                  }}
                >
                  {finishLabel(item)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="oba-field">
          <span className="oba-label">Pointer</span>
          <button
            type="button"
            role="switch"
            className="oba-switch"
            aria-checked={followPointer}
            data-testid="oba-follow"
            onClick={() => setFollowPointer((value) => !value)}
          >
            Eyes follow cursor
          </button>
        </div>
        {stall || (software && finish === 'flat') ? (
          <p className="oba-stall" role="status" data-testid="oba-stall">
            {stall ?? 'Software WebGL starts on Flat.'}
          </p>
        ) : null}
        <div className="oba-field">
          <span className="oba-label">Preset</span>
          <div className="oba-presets">
            {GROUPS.map((group) => (
              <div key={group} className="oba-preset-group" role="group" aria-label={group}>
                <span className="oba-group-name">{group}</span>
                <div className="oba-row">
                  {PRESETS.filter((preset) => preset.group === group).map((preset) => (
                    <button
                      key={preset.definition.id}
                      type="button"
                      className="oba-chip"
                      aria-pressed={presetId === preset.definition.id}
                      data-testid={`oba-preset-${preset.definition.id}`}
                      onClick={() => choosePreset(preset.definition.id)}
                    >
                      {preset.definition.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="oba-field" role="group" aria-label="Colour">
          <span className="oba-label">Colour</span>
          <div className="oba-swatches">
            {COLOR_ROW.map((swatch) => (
              <button
                key={swatch.value}
                type="button"
                className="oba-swatch"
                style={{ background: swatch.value }}
                aria-label={swatch.name}
                aria-pressed={color.toLowerCase() === swatch.value}
                data-testid={`oba-color-${swatch.value.slice(1)}`}
                onClick={() => setColor(swatch.value)}
              />
            ))}
          </div>
        </div>
        <label className="oba-field">
          <span className="oba-label">JSON</span>
          <textarea
            className="oba-json"
            value={json}
            spellCheck={false}
            aria-label="Avatar JSON"
            aria-invalid={errors.length > 0}
            aria-describedby={errors.length > 0 ? 'oba-json-errors' : undefined}
            data-testid="oba-json"
            placeholder="Paste an avatar definition"
            onChange={(event) => setJson(event.target.value)}
          />
        </label>
        <button type="button" className="oba-import" data-testid="oba-import" onClick={importJson}>
          Import
        </button>
        {errors.length > 0 ? (
          <ul className="oba-errors" id="oba-json-errors" role="alert" data-testid="oba-errors">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : null}
      </div>
      )}
    </div>
  );
}
