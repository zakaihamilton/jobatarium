# Jobatarium Design System

**Aesthetic Direction:** Industrial Dispatch / Precision Workshop  
**Visual References:** Linear, Teenage Engineering manuals, industrial dispatch boards, technical print specs.

---

## Color Palette

| Token                  | Light Mode (Drafting Paper) | Dark Mode (Cast Iron) | Role                                                    |
| ---------------------- | --------------------------- | --------------------- | ------------------------------------------------------- |
| `--pf-background`      | `#f4f1ea`                   | `#12110f`             | Primary canvas                                          |
| `--pf-surface`         | `#fbf9f5`                   | `#1a1815`             | Primary surface / panels                                |
| `--pf-surface-raised`  | `#ebe6dc`                   | `#24211d`             | Headers, code blocks, callouts, raised surfaces         |
| `--pf-text`            | `#181512`                   | `#f2ede4`             | Primary ink                                             |
| `--pf-muted`           | `#645c53`                   | `#9c9387`             | Secondary copy, labels, timestamps                      |
| `--pf-border`          | `#d8d1c5`                   | `#2e2a25`             | Hairline dividers                                       |
| `--pf-border-strong`   | `#b8afa0`                   | `#474139`             | Emphasized frame borders                                |
| `--pf-accent`          | `#b84a1e`                   | `#e87743`             | Burnt copper accent (primary CTAs, active nav, kickers) |
| `--pf-accent-contrast` | `#fffaf5`                   | `#1a110b`             | Text on accent fills                                    |
| `--pf-accent-soft`     | `#f2dfd4`                   | `#3a2318`             | Soft accent fill (running state)                        |
| `--pf-success`         | `#245c3e`                   | `#6ec494`             | Completed / healthy state                               |
| `--pf-warning`         | `#8c5a14`                   | `#e5b25d`             | Queued / warning state                                  |
| `--pf-danger`          | `#a63228`                   | `#ef8a7e`             | Failed / destructive state                              |

---

## Typography

Loaded via `next/font/google` in `src/app/layout.tsx`:

- **Display (`--pf-font-display`):** `Space Grotesk` (`500`, `600`, `700`) — Used for `.brand-lockup`, headings (`h1`–`h3`, `.pf-page-title`), metric numerals, and landing titles.
- **Body (`--pf-font`):** `IBM Plex Sans` (`400`, `500`, `600`, `700`) — Used for UI copy, form labels, and table cells.
- **Monospace (`--pf-font-mono`):** `IBM Plex Mono` (`400`, `500`, `600`) — Used for eyebrows, uppercase metadata labels (`11px`, `0.07em–0.1em` letter-spacing), table headers, job IDs, handler names, and code blocks.

Always apply `font-variant-numeric: tabular-nums` on metrics, counters, timestamps, and table columns.

---

## Geometry & Surface Rules

- **Crisp radii:** `--pf-radius-sm: 2px`, `--pf-radius-md: 4px`, `--pf-radius-lg: 6px`.
- **Zero diffuse drop shadows:** `--pf-shadow: none`. Hierarchy comes from surface tone shifts (`--pf-surface` vs `--pf-surface-raised`) and crisp `1px solid var(--pf-border)` / `--pf-border-strong` hairlines.
- **Telemetry Strip Pattern:** Metric groups (`.stats-grid`, `.preview-metrics`) render as a single unified bordered strip divided by `1px` hairlines (`border-left: 1px solid var(--pf-border)`), never as four separate floating cards with gaps.
- **Landing Texture:** `.page` in `welcome.module.css` uses a subtle `24px` architectural dot grid via `radial-gradient` against `--pf-border-strong`.

---

## Do Not

- **Do not** revert to `Inter`, `Geist`, or `--pf-suite-*` sage-green defaults.
- **Do not** add soft blurred box shadows (`box-shadow`) to cards or panels.
- **Do not** wrap every metric or section in floating `border-radius: 12px` cards.
- **Do not** introduce purple/indigo/teal gradients or tinted circular icon badges.
