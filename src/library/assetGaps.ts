/**
 * Known gaps from the Oct 14, 2026 asset audit (main a201892).
 * Keyed by catalog slug. Only FAIL rows are listed, and only the gaps that
 * row's "What's missing" cell states. Yogesh Orb Creator and Yogesh Thinking
 * Orbs passed and are absent. The nine orb-family cards log the measured
 * Canvas2D coverage residual and the live-card paint lag.
 */
const MAE_METHOD =
  'MAE is the mean per-channel absolute difference over the full canvas RGB at device pixels.';
const LIVE_LAG = 'The live card paints about 32 ms behind this Copy.';

export const ASSET_GAPS: Readonly<Record<string, readonly string[]>> = {
  'orb-working': [
    '64px coverage compensation (radius +0.12, alpha ×1.08) leaves reduced-motion mean luma at 28.72 versus live 28.79 (was 27.43) and MAE at 1.04 (was 1.72).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-thinking': [
    '64px coverage compensation (radius +0.12, alpha ×1.08) leaves reduced-motion mean luma at 32.50 versus live 32.58 (was 30.60) and MAE at 0.78 (was 2.28).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-searching': [
    '64px coverage compensation (radius +0.12, alpha ×1.08) leaves reduced-motion mean luma at 32.80 versus live 33.02 (was 30.21) and MAE at 2.37 (was 3.16).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-solving': [
    '64px coverage compensation (radius +0.12, alpha ×1.08) leaves reduced-motion mean luma at 33.99 versus live 34.72 (was 31.47) and MAE at 2.23 (was 3.64).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-agent-thinking': [
    '20px coverage compensation (radius ×1.26 +0.02, alpha ×1.12) leaves reduced-motion mean luma at 40.30 versus live 39.41 (was 34.63) and MAE at 2.57 (was 4.84).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-agent-listening': [
    '20px coverage compensation (radius ×1.26 +0.02, alpha ×1.12) leaves reduced-motion mean luma at 44.22 versus live 43.63 (was 36.62) and MAE at 4.04 (was 7.09).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-agent-planning': [
    '20px coverage compensation (radius ×1.26 +0.02, alpha ×1.12) leaves reduced-motion mean luma at 47.44 versus live 48.00 (was 38.04) and MAE at 3.52 (was 9.96).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-agent-shaping': [
    '20px coverage compensation (radius ×1.26 +0.02, alpha ×1.12) leaves reduced-motion mean luma at 55.11 versus live 55.20 (was 42.18) and MAE at 11.21 (was 13.17). The morph dots still miss the live edge.',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'orb-state-picker': [
    '20px Working uses radius ×1.12 +0.03 and alpha ×0.92 (luma 27.12 versus live 26.74, MAE 2.15; was 32.11 and 5.52). Searching uses radius ×1.18 +0.06 and alpha ×1.02 (luma 27.52 versus live 27.52, MAE 3.84; was 29.43 and 4.94). Connecting uses radius ×1.10 +0.02 and alpha ×1.12 (luma 18.92 versus live 19.10, MAE 1.07; was 21.69 and 3.00). The other 20px states keep radius ×1.26 +0.02 and alpha ×1.12: Solving luma 33.44 versus 33.48 (MAE 7.28), Listening 33.77 versus 33.12 (MAE 4.34), Composing 37.38 versus 38.04 (MAE 3.81), Breathing 29.81 versus 28.82 (MAE 2.79). 64px keeps radius +0.12 and alpha ×1.08: Working 17.26 versus 17.37 (MAE 1.14), Searching 21.48 versus 21.72 (MAE 2.54), Solving 22.74 versus 23.52 (MAE 2.38), Listening 20.37 versus 20.57 (MAE 1.80), Connecting 20.07 versus 19.88 (MAE 1.25), Composing 31.41 versus 32.24 (MAE 3.55), Breathing 21.32 versus 21.40 (MAE 0.84).',
    MAE_METHOD,
    LIVE_LAG,
  ],
  'drag-drop-physics': [
    'Phone widths are a known gap. The board is measured at a 1280 desktop and stays 213×192. It does not reflow.',
    "The puff halo edge is a smooth haze. The public demo's outline wanders more irregularly.",
    "This asset's photo is the CC0 rose crop below. A different portrait is not this board.",
  ],
  'preview-tools': [
    '95.8 KB but still the generic template: code is inlined (byte-matches Copy), but there are no per-state tables, gotchas or parity checklist, and it carries the boilerplate.',
    'Unused .trigger.',
  ],
  'abrar-overview': [
    'No explicit setup/gotchas section; states are partial (static dashboard).',
  ],
  'gooey-plus-menu': [
    'Phone widths are a known gap. On the asset page at 1280 the original\'s stage is 202×200 around the 200×140 group. The Copy centers that group on the document background and has no fixed stage.',
  ],
  'avatar-group-hover': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the row; the Copy keeps its fixed stage.',
  ],
  'card-resize': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the card; the Copy keeps its fixed stage.',
  ],
  'card-stack-hover': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the hit target; the Copy keeps its fixed stage.',
  ],
  'confetti-burst': ['Phone widths are a known gap.'],
  'error-state-shake': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the field; the Copy has no fixed stage.',
    'The Copy\'s Submit control is the shared trigger: 32px tall, 13px, white, with a 1px border. The original\'s button is 28px tall, 12px, on the animate fill, 8px under a 20px spacer.',
  ],
  gooey: [],
  'liquid-metal': [
    "Copy's Play resume continues seamlessly from the paused frame. This is an intentional deviation from live, which jumps ahead by the pause duration.",
  ],
  'input-clear-dissolve': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the field; the Copy keeps its fixed stage.',
  ],
  'icon-swap': [
    'Phone widths are a known gap. On the asset page at 1280 the original\'s stage is 50×200 around the 48px chip. The Copy centers that chip on the document background and has no fixed stage.',
  ],
  'menu-dropdown': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the menu; the Copy keeps its fixed stage.',
  ],
  'modal-open-close': [],
  'notification-badge': [
    'Phone widths are a known gap. On the asset page at narrow widths the original\'s stage shrinks to the bell and clips the Animate button; the Copy keeps its fixed stage.',
    'A second click within about 100 ms restarts the sampled curve, so the pose jumps; the end pose is the same.',
  ],
  'number-pop-in': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the digits; the Copy keeps its fixed stage.',
  ],
  'page-side-by-side': [
    'Phone widths are a known gap. On the asset page at 1280 the original\'s stage is 212×200 around the 210×88 pager. The Copy centers that pager on the document background and has no fixed stage.',
  ],
  'shimmer-text': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the line; the Copy keeps its fixed stage.',
  ],
  'skeleton-reveal': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the row; the Copy keeps its fixed stage.',
    'The original toggles on the button only. The Copy also reveals after 900ms, then the button toggles.',
  ],
  'success-check': [
    'Phone widths are a known gap. On the asset page at narrow widths the original\'s stage shrinks to the badge and clips the Animate button; the Copy keeps its fixed stage.',
    'A second click within about 100 ms restarts the sampled curve, so the pose jumps; the end pose is the same.',
  ],
  'tabs-sliding': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the bar; the Copy keeps its fixed stage.',
  ],
  'text-states-swap': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the line; the Copy keeps its fixed stage.',
  ],
  'texts-reveal': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the column; the Copy keeps its fixed stage.',
  ],
  'tilt-3d': [
    'Phone widths are a known gap. On the asset page at 1280 the original\'s stage is 212×200 around the 210×128 card. The Copy centers that card on the document background and has no fixed stage.',
  ],
  'spacing-tuner': [
    'Phone widths are a known gap. The 1440×1080 stage scales with the card, but parity is desktop web at 1280.',
    'The revert dip runs −2 px from 9.400 to 9.480 s vs the original\'s 9.367–9.500 s, and the sidebar chip returns to 184 at about 9.355 s vs 9.333 s.',
    'The phase-1 counter\'s first change is one frame late (184 at 1.000 s, where the original shows 185).',
  ],
  'tooltip-open-close': [
    'Phone widths are a known gap. On the asset page the original\'s stage shrinks to the row; the Copy keeps its fixed stage.',
  ],
  'adam-sidebar-transitions': [
    'Phone widths are a known gap. Below 960px the 960×520 stage scales down to the container. Parity is desktop web at 1280.',
  ],
  'arc-charge': [
    'Phone widths are a known gap.',
  ],
  glisse: [
    'The wallpaper is a drawn scene inlined in the file, not a photo.',
    'The stage shows the Continuous, Stepped and Disabled sliders together.',
    'The lens stays in place. Dragging moves the wallpaper behind it.',
    'The type is system-ui.',
    'Checked in desktop Chrome only. Safari was not checked.',
  ],
  'open-bot-avatar': [
    'The card does not reflow for phone widths.',
    'The stage does not hold a second avatar.',
    'The six built-in states are the full set. The state row cannot grow past them, and a state defined in JSON is not supported.',
    'Fluffy and Glass need WebGL2. Without it the body draws flat. On software WebGL the card starts on Flat, and pressing Fluffy or Glass can freeze the page for several seconds. On a real GPU the card starts on Fluffy. If Fluffy or Glass is showing, a frame over 250 ms counts only when the avatar\'s own paint is at least 40% of that frame, or when no other long work overlapped it. Three counted frames in a row switch the finish to Flat, and the first two frames after Fluffy or Glass is chosen are skipped. One own paint of at least 1000 ms switches the finish to Flat on that paint, using the full paint time, not only the part that falls inside the frame. A paint in the first frame after Fluffy or Glass is chosen is not counted. Browsers that cannot see other long work on the page use three slow frames in a row over 250 ms instead. A hidden page does not count, and showing the page again resets the clock. A frame on time clears the run. The panel says so.',
    'Dragging the stage does not rotate the avatar.',
    'Checked in desktop Chrome only. Safari was not checked.',
  ],
  'image-generation-loader': [
    'Phone widths are a known gap. The card is measured at a 1280 desktop and stays 168×168. It does not reflow.',
    'A second load picks a different photo and a different wait, so a side-by-side frame will not match. The settled photo still matches its own file within 1 luma.',
    'During the wake, the live field is about 8–10 luma from the baked still at 48×48. That still is the placeholder, drawn until the first bitmap.',
    'Copy\'s Reveal button sits under the card. The page button sits at the stage\'s bottom-right and has the hover and pressed fills above. The mosaic and the phase clock are the asset.',
  ],
};
