---
name: motionslides
description: Inspect and author MotionSlides presentations through the remote MCP server while preserving native layout, motion, and revision safety.
---

# MotionSlides MCP playbook

1. Call `list_projects` (or `create_project`), read `motionslides://projects/{projectId}/outline`, then call `getSlideContext` only for slides you intend to edit.
2. Prefer `batch_operations` for related diagram, table, or multi-slide work. Pass `expectedRevision` from the latest outline; on a conflict, reread before retrying.
3. Design for 1280x720. Default to `#0b0c16`, crisp white typography, translucent blue nodes, and readable light connectors. Preserve element and row IDs across slides for `magic-move`.
4. Use native features:
   - `addTableElement` with stable row IDs and `row:<rowId>:left|right` connector ports.
   - `setLineFlow` with `forward`, `packet`, or `dash-and-packet` and `slow`, `normal`, or `fast` speed.
   - `createCodeWalkthrough` with `highlightLines`, `dimUnfocusedLines`, and `lineTones`.
5. Review the returned audit. Fix contrast, density, and orphaned-connector warnings before finishing. If the token only grants `propose`, leave a suggestion for human review instead of attempting a direct write.
