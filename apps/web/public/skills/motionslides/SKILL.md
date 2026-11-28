---
name: motionslides
description: Inspect and author MotionSlides presentations through the remote MCP server while preserving native layout, motion, and revision safety.
---

# MotionSlides MCP playbook

1. Call `list_projects` (or `create_project`), read `motionslides://projects/{projectId}/outline`, then call `getSlideContext` only for slides you intend to edit.
2. Prefer `batch_operations` for related diagram, table, or multi-slide work. Pass `expectedRevision` from the latest outline; on a conflict, reread before retrying.
3. Design for 1280x720 with a 60–30–10 palette: 60% atmospheric canvas, 30% structural neutrals, and at most 10% vivid accent. Preserve element and row IDs across slides for `magic-move`.
4. Use native features:
   - `addTableElement` with stable row IDs and `row:<rowId>:left|right` connector ports.
   - `setLineFlow` with `forward`, `packet`, or `dash-and-packet` and `slow`, `normal`, or `fast` speed.
   - `createCodeWalkthrough` with `highlightLines`, `dimUnfocusedLines`, and `lineTones`.
5. Review the returned audit. Fix contrast, density, and orphaned-connector warnings before finishing. If the token only grants `propose`, leave a suggestion for human review instead of attempting a direct write.

## Art direction

- Prefer an asymmetric archetype over a centered bullet wall: `hero-title`, `kpi-spotlight`, `bento-pillars`, `split-narrative`, `architecture-diagram`, `code-deepdive`, or `action-roadmap`.
- Display titles should be 56–64px, bold, and tightly tracked (`-0.02em`). Body copy should be 14–16px. Kicker badges should be 12px uppercase with `0.12em` tracking.
- Keep most cards neutral glass (`rgba(255,255,255,0.03)` with `rgba(255,255,255,0.08)` borders). Reserve indigo, cyan, emerald, or amber for a focal metric, primary system node, badge, or accent bar.
- Use restrained gradient atmosphere, for example `radial-gradient(circle at 50% 0%, #151828 0%, #070709 65%)`, rather than a flat black canvas or a rainbow wash.
- For diagrams, provide hierarchical `layer` paths such as `AWS Cloud / VPC / Private Subnet`. Let ELK route orthogonal connectors and spread ports; do not emulate connectors with text glyphs or shape borders.

## Example batch

```json
{
  "projectId": "project-id",
  "expectedRevision": 4,
  "deliveryMode": "write",
  "operations": [
    {
      "tool": "synthesizeDeckFromDocument",
      "args": {
        "documentTitle": "Quarterly product review",
        "theme": "linear-obsidian",
        "slides": [
          { "name": "Opening", "title": "A clearer path to activation", "blueprint": "hero-title", "intent": "title" },
          { "name": "Momentum", "title": "Momentum at a glance", "blueprint": "kpi-spotlight", "intent": "metrics", "charts": [{ "title": "Core metrics", "chartType": "bar", "data": [{ "label": "Activation", "value": 68 }, { "label": "Retention", "value": 81 }, { "label": "NPS", "value": 54 }] }] },
          { "name": "Product bets", "title": "Three product bets", "blueprint": "bento-pillars", "intent": "summary" },
          { "name": "Roadmap", "title": "What ships next", "blueprint": "action-roadmap", "intent": "summary" }
        ]
      }
    }
  ]
}
```

Responses from project-creating and deck-editing tools include `projectUrl` and `embedUrl`; surface those links so the user can open or embed the resulting deck directly.
