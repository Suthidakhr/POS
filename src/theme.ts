/**
 * The entire visual palette of the app, in one place.
 *
 * Every colour in every component resolves to a token here — there are no
 * hex literals left in src/components. To rebrand the POS for a different
 * cafe, change the values in `brand` and `status`; nothing else needs editing.
 *
 * The same values are mirrored as CSS custom properties in src/index.css for
 * the few rules that live in real CSS (body background, scrollbars). Keep the
 * two in step.
 *
 * Several near-identical shades are kept distinct rather than merged so that
 * this extraction changed no pixels. Candidates to consolidate when you next
 * touch the design are marked with "≈".
 */
export const colors = {
  // ─── Brand ─────────────────────────────────────────────────────────────────
  primary: '#758650',          // olive — sidebar, headings, confirm buttons
  primaryDark: '#5c6a3e',      // sidebar gradient foot
  primarySoft: '#F0F4EB',      // selected row / reactivate button background
  primaryTint: '#EEF3E8',      // ≈ primarySoft — panel wash
  primaryTintAlt: '#E8F0E0',   // ≈ primarySoft — active card border
  accent: '#B5C267',           // yellow-green — category chips, active state
  highlight: '#FFE27C',        // light yellow — badges, order numbers
  highlightSoft: '#FFFDF5',    // palest yellow — highlighted row background
  cta: '#E8B634',              // golden — Place Order, Register, prices
  ctaText: '#5A4000',          // readable text on top of cta/highlight
  ctaDark: '#c07800',          // pending status text

  // ─── Neutrals ──────────────────────────────────────────────────────────────
  white: '#fff',
  surface: '#F8F9F8',          // page background
  surfaceAlt: '#fafafa',       // ≈ surface — inset panels
  surfaceMuted: '#f8f8f8',     // ≈ surface — disabled / secondary buttons
  surfaceSubtle: '#f5f5f5',    // ≈ surface — cancelled status chip
  border: '#f0f0f0',           // default hairline
  borderStrong: '#e0e0e0',     // input outlines
  borderSoft: '#e8e8e8',       // ≈ borderStrong
  borderMuted: '#eee',         // ≈ border
  beige: '#C9B6A1',            // muted text, subtle borders
  beigeDark: '#8B7355',        // beige text that needs more contrast
  beigeSoft: '#F5F0EC',        // beige-tinted background

  // ─── Text ──────────────────────────────────────────────────────────────────
  textStrong: '#2d2d2d',
  text: '#333',
  textMid: '#5a5a5a',       // mirrors --text-mid in index.css; no component uses it yet
  textMuted: '#555',
  textSubtle: '#666',
  textFaint: '#888',
  textFainter: '#999',
  textPlaceholder: '#aaa',

  // ─── Status ────────────────────────────────────────────────────────────────
  danger: '#ff4d4f',           // destructive action, validation error
  dangerStrong: '#CC3333',     // inactive-account label, delete confirm
  dangerAlt: '#ef4444',        // ≈ danger
  dangerBg: '#fff2f0',
  dangerBgAlt: '#FFF3F3',      // ≈ dangerBg
  dangerBgSoft: '#fef2f2',     // ≈ dangerBg
  dangerBorder: '#ffccc7',
  dangerBorderSoft: '#FFCECE', // ≈ dangerBorder
  success: '#2d6a4f',          // ready status, positive totals
  successBg: '#D8F3DC',
  successBgSoft: '#f0faf0',    // ≈ successBg
  warningBg: '#FFF3CC',        // pending status chip
  info: '#0077b6',             // preparing status
  infoBg: '#E0F4FF',
  live: '#7ED957',             // live-feed connected indicator
} as const

export type ColorToken = keyof typeof colors
