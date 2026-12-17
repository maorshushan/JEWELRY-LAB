# JEWELRY LAB

**by Maor Shushan** · [jewelrylab.maorshushan.com](https://jewelrylab.maorshushan.com)

A browser-based studio for designing rings. Shape a band, stack creative filters on it, set and drag stones, pick metals and sizes, see the weight, and export a print-ready 3D model or a high-resolution photo. It runs entirely in the browser and works on desktop and on phones, with touch.

## Features

- **Home page**: all your pieces as cards with thumbnails, collections, search, sort (recent or A–Z), and per-piece actions (rename, duplicate, move to a collection, delete). Also backup and restore, and ten starter designs to remix.
- **New piece**: choose the type of jewelry (rings now; pendants, earrings, hoops and bracelets are on the way), a base shape or starter design, ring size, metal, name and collection. Your last choices are remembered.
- **Base rings**: comfort, flat, D-shape, round and square wire, knife edge, concave, wide cigar, tapered solitaire, signets (small round, oval, square, large chunky, pinky), and statement shapes (bold dome, saddle). Every dimension can be edited in millimetres.
- **Filter stack**: live and reorderable. Every filter has its own parameters that update in real time, plus an angular *region* (whole ring, top, bottom, sides…):
  - Liquid Metal (with an animated *Live flow*), Dripping Coat, Twist, Wave Band, Ripples
  - Crystal Facets, Hammered, Organic Cells, Rough Noise / lava, Rope Braid, Glitch
  - Engraved Pattern (knurl, lines, milgrain dots, scales, waves, checker, Greek key)
  - Stamp: pick a symbol from a gallery, type your own text, draw a shape, or load an SVG or black-and-white image (with threshold and invert). Embossed or debossed, single or repeated. Edges use a signed distance field with a bevel the mesh can resolve, so they stay smooth at every quality setting.
- **Stones**: 12 cuts (round, oval, cushion, princess, emerald, asscher, pear, marquise, trillion, baguette, cabochon, pearl) and 26 gem materials, with custom tints. Settings: 4 or 6 prongs, bezel, flush (gypsy), or bare.
  - Drag stones directly on the ring with a mouse or a finger. The stone stays exactly under the pointer and slides along the edge without jumping to the far side. Each drag is a single undo step.
  - Tap to place, mirrored twins, pavé rows, and random scatter.
- **Inlays**: channels of opal, enamel, turquoise, wood, carbon, glow resin and more.
- **Metals**: 19 alloys with real densities, 4 finishes (polished, satin, brushed, matte), and custom tints.
- **Weight and cost**: metal weight from the exact mesh volume, a comparison across all metals, total carats, a minimum wall-thickness check, and an optional price per gram.
- **Sizing**: a US / EU (IL) / UK / JP size chart, a guide to measuring your finger, and an on-screen ring measurer calibrated with a bank card.
- **Rendering**: studio HDR lighting (5 presets). Gems are ray-traced through their facet planes in a shader, with dispersion, absorption and sparkle bloom.
- **Export**:
  - 3D: STL, 3MF and OBJ (millimetres), and GLB (metres, with materials). The band is a single watertight mesh.
  - Photo: PNG at 2K, 4K or 6K (2K and 4K on phones), rendered from the current view with the finest mesh and no selection outline.
- **Projects**: saved locally in the browser (IndexedDB) and organised into collections. Includes automatic thumbnails, backup and restore, share links, undo/redo and autosave. Going back to the home page saves the piece first.
- **Mobile**: a bottom sheet, a tab bar, touch gestures, and camera framing that keeps the ring visible above the sheet.

## Privacy

Everything runs on your device. Designs are stored in your browser's local storage and IndexedDB. Share links carry the design compressed inside the URL itself. There is no server and no tracking.

## Getting started

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open http://127.0.0.1:5173.

To build a static site in `dist/`, which you can host anywhere:

```bash
npm run build
```

## Project structure

```
src/
  geometry/   ring mesh (parametric grid), filters, stamp masks (SDF), stone settings, noise
  gems/       cut generators and the ray-traced gem shader
  scene/      three.js / react-three-fiber viewer, ring, stones, pointer & touch interaction
  home/       home page (pieces, collections) and the New piece modal
  styles/     design tokens (tokens.css) and shared jl- components (components.css)
  ui/         editor panels: Shape, Filters, Stones, Metal, Size, Export
  export/     STL / 3MF / OBJ / GLB writers, weight report, photo export
  storage/    IndexedDB projects and collections, share links
  data/       metals, gems, inlays, ring sizes, presets
public/hdr/   studio lighting maps
public/starters/  rendered thumbnails of the starter designs
```

Design system: colours, type, spacing and components are defined as tokens in `src/styles/tokens.css` and `src/styles/components.css`. Change them there, not in individual components.

Tech: React, TypeScript, Vite, three.js, @react-three/fiber and drei, postprocessing, zustand, three-mesh-bvh, fflate.

## Roadmap

- One-off engravings on the outside or inside of the band, draggable like stones
- Pendants (for a necklace or earrings), bracelets, and hoop earrings in different sizes and thicknesses
- Merging stone settings with the band into one solid for casting
- Running filters in a web worker for smoother editing on slower phones

## License

[MIT](LICENSE) © 2026 Maor Shushan.

### Third-party

- The studio lighting HDRs in `public/hdr/` and the gem-rendering approach (tracing rays through convex facet planes) come from [Mobicat's Jewels](https://github.com/shaarmander/mobicats-jewels), MIT. See [`public/hdr/LICENSE-mobicat.txt`](public/hdr/LICENSE-mobicat.txt).
- npm dependencies are under MIT, except `postprocessing`, which is under the Zlib license.
- Fonts: Fraunces and Manrope, bundled via `@fontsource-variable`, under the SIL Open Font License 1.1.
