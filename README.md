# Gift Wrap Calculator

Calculate how much wrapping paper is needed for a collection of gifts and generate efficient cutting layouts that minimize paper waste.

**Just want to use it?** See [QUICKSTART.md](QUICKSTART.md) for step-by-step instructions to run it on your own computer, no development experience needed.

## Project status

Planning stage. The features below are requirements and proposals, not implemented functionality.

## Core features

- Add multiple rectangular gift boxes by length, width, height, name and quantity.
- Support inches and centimeters with consistent internal units.
- Calculate the required rectangular sheet for each gift, including adjustable seam overlap and end-fold allowances.
- Evaluate all distinct box orientations and permitted sheet rotations.
- Enter wrapping paper roll widths and available lengths.
- Optimize cuts across the entire gift list, rather than optimizing each gift independently.
- Report paper required, rolls needed, utilization, waste and gifts that cannot fit.
- Display a labeled, dimensioned cutting diagram and instructions for placing each box on its sheet.
- Allow users to adjust dimensions and recalculate.

## Product lookup

- Look up product names and **outer retail packaging dimensions**, not assembled product dimensions or shipping carton dimensions.
- Look up LEGO sets by set number (implemented, using Brickset).
- Look up other products by barcode (implemented, using UPCitemdb's free plan). Its sizes come from shop listings, may be the item rather than the box, and are often missing, so they are low confidence.
- Investigate the [Brickset API](https://brickset.com/article/52664/api-version-3-documentation/) for LEGO packaging dimensions and [BrickLink](https://www.bricklink.com/) as a secondary source.
- Store the source and confidence of retrieved dimensions, allow manual corrections, and cache verified measurements locally.
- Always support manual entry when lookup fails or packaging dimensions are missing.

Provider access, licensing, quotas and actual dimension availability must be verified before implementation. Avoid mandatory paid subscriptions.

## Paper inventory

- Track multiple rolls with names, occasions, widths and remaining lengths.
- Track rectangular leftover sheets and reuse them when practical.
- Wrap in sessions: pick the gifts to wrap now and an occasion, and the app suggests the paper of that occasion that fits them all and leaves the least over. Rotation can optionally be turned off.
- Keep a gift inventory with who each gift is for.
- Update inventory after the user confirms actual cuts.

## Optimization approach

For a conventional rectangular-box wrap, choose an axial box length A, cross-sectional width B and height C. An initial sheet-size model is:

- Around the box: 2 × (B + C) + seam overlap.
- Along the box: A + 2 × end allowance.

The end allowance must be sufficient for the chosen folding method; a starting conservative default is C/2 per end plus a configurable margin, subject to physical validation. Evaluate distinct axis permutations and permitted sheet rotations.

Treat the resulting alternatives as a two-dimensional rectangular strip-packing or finite-bin-packing problem. Choose one valid sheet per gift and place sheets without overlap or exceeding available paper boundaries.

Prioritize wrapping all gifts, then minimizing new paper purchases and roll length consumed, with waste and ease of cutting as secondary objectives. Preserve usable remnants where practical. Prefer practical straight-cut layouts, and distinguish reusable leftovers from discarded waste.

Start with a deterministic heuristic and consider an exact or bounded solver such as Google OR-Tools CP-SAT. Do not claim global optimality unless the solver establishes it. Validate all generated layouts and report infeasible gifts explicitly.

## Proposed technology stack

The stack is a suggestion, not a finalized requirement.

- Vue 3 and TypeScript: responsive, mobile-friendly UI/PWA.
- TypeScript calculation and optimization engine in `src/engine`, running in the browser. A backend (e.g. ASP.NET Core) is optional and only needed if product lookup requires server-side API keys.
- Inventory and settings are saved as versioned JSON in browser localStorage. The product dimension cache (Phase 4) may need IndexedDB or a backend.
- SVG: scaled cutting diagrams.
- Google OR-Tools: optional optimization solver.

Keep the calculation and optimization engine independent of the UI and product lookup providers. Store API credentials securely outside source control.

## Development roadmap

1. Manual box and roll entry, sheet-size calculations and unit tests.
2. Multi-gift cutting optimizer with rotation, feasibility checks and visual diagrams.
3. Multiple rolls, leftover sheets and persistent inventory.
4. LEGO set number lookup with manual fallback.
5. Mobile usability and printable cut plans.
6. Advanced optimization and optional alternative wrapping techniques.

## Testing and acceptance criteria

- Verify calculations for known box sizes, axis permutations, quantities and unit conversions.
- Physically test default fold allowances on representative boxes.
- Ensure every planned gift has a valid sheet and all cuts fit within their assigned paper without overlap.
- Handle insufficient paper, oversized boxes, missing dimensions and provider errors gracefully.
- Compare optimization results with a simple sequential-cut baseline.
- Ensure printed and on-screen diagrams match the calculated cut dimensions.
