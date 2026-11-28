# ScholarLens Design System — MASTER

> Synthesized via `ui-ux-pro-max` (Micro SaaS + AI/Chatbot Platform + Knowledge Base palettes, Space Grotesk / Inter / JetBrains Mono pairing, Minimal Swiss + Bento hierarchy, WCAG 2.2 AA light/dark parity).

## 1. Visual Direction
- **Style:** Editorial Swiss Research Workspace — crisp 1px borders, high-contrast surfaces, subtle elevation, generous readability for academic prose, zero visual clutter.
- **Modes:** Full Light Mode & Dark Mode parity via semantic CSS variables (`data-theme="dark"` / `.dark`).

## 2. Color Tokens

| Token | Light | Dark | Role |
|---|---|---|---|
| `--sl-bg` | `#F8FAFC` | `#090D16` | App canvas |
| `--sl-surface` | `#FFFFFF` | `#111827` | Cards, panels, modals |
| `--sl-surface-subtle` | `#F1F5F9` | `#172033` | Nested wells, abstract extracts, inputs |
| `--sl-surface-hover` | `#E2E8F0` | `#1E293B` | Hover / active pills |
| `--sl-ink` | `#0F172A` | `#F8FAFC` | Primary text (≥ 14:1 contrast) |
| `--sl-ink-muted` | `#475569` | `#94A3B8` | Secondary text (≥ 4.5:1 contrast) |
| `--sl-border` | `#E2E8F0` | `#1E293B` | Crisp 1px dividers & card edges |
| `--sl-primary` | `#4F46E5` | `#818CF8` | Primary brand CTA, active links |
| `--sl-primary-hover` | `#4338CA` | `#6366F1` | Hover state |
| `--sl-primary-soft` | `#EEF2FF` | `rgba(99, 102, 241, 0.16)` | Primary pills & highlights |
| `--sl-accent` | `#0891B2` | `#22D3EE` | AI retrieval & active chunk accent |
| `--sl-verified` | `#059669` | `#34D399` | Verified citations & READY status |
| `--sl-verified-soft` | `#ECFDF5` | `rgba(16, 185, 129, 0.16)` | Verified citation surface |
| `--sl-danger` | `#DC2626` | `#F87171` | Refusals, encrypted/failed states |
| `--sl-danger-soft` | `#FEF2F2` | `rgba(239, 68, 68, 0.16)` | Error alert surfaces |

## 3. Typography
- **Headings:** `Space Grotesk` (weights 500–700, tight tracking `-0.02em`)
- **Body / UI:** `Inter` (weights 400–600, `tabular-nums` for metrics & similarity scores)
- **Monospace:** `JetBrains Mono` (DOIs, chunk refs, stages, latency)

## 4. Accessibility & Interaction Rules
- Every interactive control has a visible `focus-visible` ring (`2px solid var(--sl-primary)`).
- `@media (prefers-reduced-motion: reduce)` disables non-essential animations & transitions.
- Decorative icons use `aria-hidden="true"`; icon-only buttons have descriptive `aria-label`.
- Badges/chips use `whitespace-nowrap` and combine icon + label (color is never the sole indicator).
- Hover/press states use color/border/shadow transitions without shifting layout bounds.
