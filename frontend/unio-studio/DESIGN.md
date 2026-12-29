# UNIO Studio design

A developer tool for building, testing and releasing agents. People stay in it for long sessions, so it is
quiet, dense and readable.

- **Theme:** dark by default (an IDE-like tool used next to editors), with a complete light theme.
- **Colour:** neutral graphite surfaces and one accent (teal). The accent marks the primary action, the current
  place and the selected node. Green, amber and red are used only for real state.
- **Type:** the platform UI face for interface text; monospace only for code, identifiers and logs.
- **Shape:** 6px controls, 8px panels. No gradients, glows or blur. Shadows only on dialogs.
- **Layout:** the workspace is files (left), canvas or editor (centre), properties (right), diagnostics, log and
  console (bottom). Each screen is organised around the decision made on it.
- **Motion:** only running delegation edges animate.
- **Primitives:** `src/components/ui.tsx` follows the shadcn/ui pattern (Radix behaviour, variants with cva).
