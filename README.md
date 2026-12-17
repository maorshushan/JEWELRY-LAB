# Ring Studio

A browser-based studio for designing rings: shape a band, stack creative filters on it, set stones, and export a print-ready 3D model. It works on desktop and on phones, with touch.

## Features

- **Base rings**: comfort, flat, D-shape, round and square wire, knife edge, concave, wide, tapered solitaire, signets (small round, oval, square, large, pinky), and statement shapes. Every dimension can be edited in millimetres.
- **Filter stack**, live and reorderable, with per-filter parameters and an angular *region* (whole ring, top, bottom…):
  Liquid Metal (animated *Live flow*), Dripping Coat, Twist, Wave Band, Crystal Facets, Hammered, Organic Cells, Rough Noise / lava, Ripples, Rope Braid, Engraved Pattern (knurl, lines, milgrain, scales, waves, checker, Greek key), Glitch, and Stamp (a symbol or custom text, embossed or debossed, single or repeated).
- **Stones**: 12 cuts (round, oval, cushion, princess, emerald, asscher, pear, marquise, trillion, baguette, cabochon, pearl) and 26 gem materials, with custom tints. Settings: 4 or 6 prongs, bezel, flush (gypsy), or bare. Drag stones directly on the ring with a mouse or finger, use a mirrored twin, add pavé rows, or scatter stones at random.
- **Inlays**: channels of opal, enamel, turquoise, wood, carbon, glow resin…
- **Rendering**: studio HDR lighting. Gems are ray-traced through their facet planes in a shader, with dispersion, absorption and sparkle bloom.
- **Metals**: 19 alloys with real densities, 4 finishes, and custom tints.
- **Weight and cost**: metal weight from the exact mesh volume, a comparison across all metals, total carats, a minimum wall-thickness check, and an optional price per gram.
- **Sizing**: US/EU(IL)/UK/JP size chart, a measuring guide, and an on-screen ring measurer calibrated with a bank card.
- **Export**: STL, 3MF, OBJ (mm) and GLB (with materials). The band is a single watertight mesh.
- **Projects**: saved locally (IndexedDB) and organised into collections, with thumbnails, backup and restore, share links, undo/redo and autosave.

## Run

```bash
npm install
npm run dev
```

## Credits

The studio lighting HDRs and the gem-rendering approach (tracing rays through convex facet planes) come from
[Mobicat's Jewels](https://github.com/shaarmander/mobicats-jewels) (MIT).
