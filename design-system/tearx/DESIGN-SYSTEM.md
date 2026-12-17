# TeaRX Design System

Original TeaRX system used by main store, vendors portal and delivery partner.
Tokens: `tokens.css` (vendors/partner copy: `ecosystem.css`).

## Principles
- Premium, minimal, professional; never generic AI slop.
- Liquid glass (iOS 27-inspired, original web implementation): glass only on
  functional layer (nav, dock, cards, modals), refraction/specular edge,
  Ultraclear↔Tinted slider on main (`--glass-tint`).
- Hallmark Dusk palette adapted to tea: dusk green slate, bone, amber signal.
- Rich surfaces, never pure white/black; 1px ultra-subtle borders; one accent.
- Tight-tracked headings; monospace metadata; asymmetric bento over card grids.

## Motion
- Physics-based: spring stiffness 300 / damping 30 feel; entrances
  `cubic-bezier(.22,1,.36,1)`; 80ms hero stagger; GPU-only transform/opacity.
- No linear/default easing. Respect `prefers-reduced-motion` and
  `prefers-reduced-transparency` (solid fallback).

## Components
- Glass card, frosted sticky nav, pill button (press scale .96), segmented
  control, bottom dock, toast, splash, masked order card, wallet card,
  notification list, address card, work-queue card.
- ReactBits (SplitText, SpotlightCard) and Hairline Terrain on main only;
  vendors/partner use the same tokens without heavy JS for 120fps/perf.
- No text selection site-wide except inputs/textareas/selects/contenteditable,
  order IDs and contact links.
- Turnstile on all public forms (main + vendors); fail closed.

## Performance
- Blur only on functional layer; content cards solid; canvas pauses offscreen;
  code-split heavy visuals; target 120fps on capable devices (verify on real
  120Hz hardware — headless 60Hz cannot prove it).

## Accessibility
- Focus rings in amber, contrast scrims over imagery, semantic headings,
  screen-reader text for decorative visuals, touch targets ≥44px.
