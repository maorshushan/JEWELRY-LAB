# The JEWELRY LAB file format (`.jlab`)

A `.jlab` file holds one piece. It is plain UTF-8 JSON, so it can be read, diffed and
version-controlled, and other tools can generate it. The app writes it from
**Export → JEWELRY LAB file** or from a piece's menu on the home page. It opens it
with **Open** on the home page, or when you drop the file onto the page.

- Extension: `.jlab`
- Media type: `application/vnd.jewelrylab+json`
- Units: millimetres and degrees, unless a field says otherwise

## Top level

```json
{
  "format": "jewelry-lab/piece",
  "version": 1,
  "app": { "name": "JEWELRY LAB", "url": "https://jewelrylab.maorshushan.com" },
  "savedAt": "2026-12-17T12:00:00.000Z",
  "piece": {
    "type": "ring",
    "name": "Heart Signet",
    "design": { "...": "see below" },
    "thumbnail": "data:image/jpeg;base64,..."
  }
}
```

| Field | Meaning |
| --- | --- |
| `format` | Always `"jewelry-lab/piece"`. This is how the app recognises the file. |
| `version` | Format version, currently `1`. The app still opens a file from a newer version: it reads the fields it knows and ignores the rest. |
| `savedAt` | When the file was written (ISO 8601). |
| `piece.type` | The kind of jewelry: `"ring"`, `"bracelet"`, `"hoops"`, `"pendant"` or `"earrings"`. Same as `design.kind`. |
| `piece.name` | The piece's name. It takes precedence over `design.name`. |
| `piece.design` | The design itself (below). |
| `piece.thumbnail` | Optional. A small JPEG preview as a data URL. It may be `null`. |

## `design`

```json
{
  "name": "Heart Signet",
  "shape": {
    "profile": "signet-oval",
    "innerDiameter": 17.3,
    "width": 3, "thickness": 1.8,
    "topWidth": 12.5, "topThickness": 5, "topFocus": 6,
    "dome": 0.75, "innerComfort": 0.5, "edge": 0.4,
    "concave": 0, "plateau": 0, "flatTop": 1.6,
    "protectInner": true
  },
  "filters": [
    { "id": "k3j9x2a1", "type": "stamp", "enabled": true,
      "params": { "glyph": "♥", "size": 6, "depth": -0.4, "angle": 90, "regionSpan": 360 } }
  ],
  "stones": [
    { "id": "p0q8w7e6", "cut": "round", "gem": "diamond", "size": 6.5,
      "u": 0.25, "v": 0, "rotation": 0, "tilt": 0, "lift": 0,
      "setting": "prong6", "settingMetal": null, "mirror": false }
  ],
  "inlays": [],
  "metal": { "id": "y18", "finish": "polished", "customColor": null }
}
```

- **kind**: `"ring"` (the default when missing), `"bracelet"`, `"hoops"`, `"pendant"` or `"earrings"`. Bracelets and hoops are built on the same band as rings. Pendants and earrings are a solid plate instead (see `shape.plate`).
- **shape**: the base band. `innerDiameter` sets the ring size (US 7 is 17.3 mm); for a bracelet it is the inside width the wide way, for hoops the inside diameter of one hoop. `oval` (1 or more, default 1) squashes the band top to bottom by that ratio. `gap` (mm, default 0) opens the band, as in a cuff or a hoop, centred at `gapAt` degrees (90 is the top, 270 the bottom). `post` (mm) adds an ear post of that diameter across the opening of a hoop. `width` and `thickness` are measured at the bottom of the ring, and `topWidth` and `topThickness` at the top. `dome`, `innerComfort` and `edge` are profile exponents: below 1 gives a boxier profile, 1 a round one. `flatTop` shaves a signet face flat, in mm.
  - For pendants and earrings, `innerDiameter` is the height of the piece in mm (without its fitting) and `shape.plate` holds the rest: `outline` (`circle`, `oval`, `heart`, `drop`, `cushion`, `hexagon`, `shield`, `star`, `flower` or `bar`), `width` (mm), `thickness` (mm at the edge), `dome` and `backDome` (mm the front and back bulge out), `edge` (0 to 1, how round the edge is), `fitting` (`loop` or `bail` for pendants, `post` or `hook` for earrings, or `none`), `wire` (the fitting's wire diameter, mm), `loopSize` (the inside diameter of a loop or bail, mm), and `fitX` and `fitY` (optional, mm: a post moves from the centre of the back, a loop or hook from the top of the outline). `protectInner` keeps filters off the back.
  - `shape.split` (optional, rings and bangles) splits the band into two strands on both shoulders: `enabled`, `from` (degrees from the top where the split starts), `to` (degrees from the top where the strands join again; 0 is right at the top), `spread` (mm between the strands at their widest) and `strand` (each strand's width as a share of the band's, 0.25 to 0.75). It is ignored on an open band (a cuff) and when an openwork centrepiece opens the band.
  - `shape.hollow` (optional) hollows the inside of a band, or the back of a pendant or earring: `enabled` and `wall` (mm of metal left over the hollow, also the width of the rails or rim; 0.4 to 3). It is ignored on an openwork pendant or earring and on hoops.
  - `shape.openwork` (optional) adds a pierced centrepiece: `enabled`, `frame` (`ogee`, `quatrefoil`, `circle`, `diamond`, `hexagon`, `heart` or `none`), `motif` (`fleur`, `flower`, `star`, `cross`, `petals` or `none`), `size` and `across` (mm along and across the band), `wire` (line width, mm), `thickness` (mm), `cutBand` (open the band under it) and `lift` (mm off the band). With `motif` `custom`, `glyph` is a stamp source as for the stamp filter (a symbol, `text` with `text`, or `custom` with `mask`), drawn as solid metal; `symmetry` repeats it round the middle, `kaleido` mirrors each copy, and `elemSize`, `elemOffset` (fractions of the frame) and `elemTurn` (degrees) size, place and turn it. On pendants and earrings it replaces the solid body and takes its size from the outline, so `size`, `across`, `cutBand` and `lift` are ignored there.
- **filters**: applied in order, from top to bottom. `type` is a filter id: `stamp`, `fluid`, `melt`, `twist`, `wave`, `crystal`, `hammered`, `organic`, `noise`, `ripple`, `rope`, `pattern`, `milgrain`, `floral`, `nest` (wrap around a stone; `stone` is its number, from 1) or `glitch`. Every filter also takes a region: `regionCenter`, `regionSpan` and `regionFeather` (degrees around), and on bands `regionAcross` (`all`, `centre`, `edges`, `front` or `back`) with `regionAcrossWidth` (a fraction of the half-width). A filter falls back to its default for any parameter that `params` leaves out.
  - On pendants and earrings, only `stamp`, `fluid`, `hammered`, `organic`, `noise`, `milgrain`, `floral`, `ripple` and `pattern` apply. `ripple` takes `style` (`sunburst`, `lines` or `rings`); `milgrain`, `floral`, `ripple` and `pattern` take `side` (`front`, `back` or `both`). The stamp then uses `side` (`front` or `back`), `offsetX` and `offsetY` (−0.5 to 0.5 of the width and height) and `radial` (copies round the middle) in place of `angle`, `across`, `repeat` and `spread`.
  - `stamp` also takes `repeat` (copies), `spread` (degrees the copies cover; 360 spaces them all the way round) and `mirror` (adds the mirror image on the other side of the top, or of a plate's centre line).
  - Stamp `glyph` is a symbol character, `"text"` (which uses `params.text`), or `"custom"` (which uses `params.mask`).
  - `mask` is a 1-bit image: `m1:<size>:<base64>`. The base64 is raw-deflated bits, row by row from the top-left, least significant bit first. A 1 means stamped.
- **stones**: `u` is the position around the ring (0 to 1, where 0.25 is the top), and `v` is the position across the profile (−0.5 to 0.5). On pendants and earrings, `u` goes around the outline (0.25 is the top) and `v` runs from the centre of the front (0) over the edge to the centre of the back (±0.5). `size` is the girdle width in mm. `settingMetal` is `null` when the setting uses the band's metal. `ox` and `oz` (optional, mm) move a stone within the flat plane touching the surface at `u`, `v` (along the band and across it): the stones of a cluster share one `u`, `v` and spread out with these, so they form one flat head. `group` (optional) is shared by stones that were added together (a pavé row, a cluster or a scatter), and `groupName` names the group; grouped stones are selected, moved, changed and deleted together until they are ungrouped. `name` (optional) is your own name for a stone, and `hidden` (optional) leaves it out of the view, renders, exports and weight. `cup` (optional, bezel only) makes the bezel a short open cup round the stone instead of a collar down to the surface, as halo stones have. Filters also take an optional `name`; a filter with `enabled` false is hidden.
- **inlays**: channels set into the outer face. `center` and `width` are fractions of the face, and `arcCenter` and `arcSpan` are in degrees.
- **metal**: a metal id such as `y18`, `w18`, `r18`, `pt950`, `ag925` or `ti`, a finish (`polished`, `satin`, `brushed` or `matte`), and an optional `customColor` (hex).

When the app reads a file, it fills in any missing field with a default, so a hand-written file only needs the fields it cares about. Unknown fields are kept but have no effect.

A JSON file that is just a `design` object, without the wrapper, also opens.

## Backups are different

**Backup** on the home page writes a different file (`jewelry-lab-backup-YYYY-MM-DD.json`). It holds every piece and every collection. **Open** recognises both kinds of file.
