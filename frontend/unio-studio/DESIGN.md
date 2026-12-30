# UNIO Studio design

A developer tool for building, testing and releasing agents. People stay in it for long sessions, so it is
readable first, and it should be welcoming to someone opening it for the first time.

- **Theme:** dark by default (an IDE-like tool used next to editors), with a complete light theme.
- **Colour:** deep ink-blue neutrals and one accent (teal) for the primary action, the current place and the
  root agent. Green, amber and red are used only for real state. Each kind of canvas node (model, tool, server,
  knowledge, memory, step) has its own hue, used only on its icon and its selection ring, so a graph can be read
  at a glance.
- **Type:** Figtree, self-hosted (the Content-Security-Policy allows no CDN): open shapes that stay clear in dense
  screens. 14px body. Monospace only for code, identifiers and logs.
- **Icons:** Phosphor. Regular weight in controls, duotone where an icon names a kind of thing, filled for the
  current place. An icon always sits next to a label or has an accessible name.
- **Shape:** 8px controls, 12px cards within a panel, 16px panels. No gradients, glows or blur. A soft shadow
  lifts panels and canvas nodes off the background.
- **Layout:** the workspace is files (left), canvas or editor (centre), properties (right), diagnostics, log and
  console (bottom). Each screen is organised around the decision made on it. Navigation collapses to icons on
  narrow windows.
- **Empty states:** say what will appear and give the action that fills it.
- **Motion:** only running delegation edges animate, and nothing does when reduced motion is requested.
- **Primitives:** `src/components/ui.tsx` follows the shadcn/ui pattern (Radix behaviour, variants with cva).
