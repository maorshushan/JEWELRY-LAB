import type { Design } from "../types";
import { baseShape, basesFor, makeFilter, makeStone } from "../data/presets";
import { kindOf } from "../data/kinds";
import { FILTERS } from "../geometry/filters";
import { GEMS, METALS } from "../data/materials";
import { CUTS } from "../gems/cuts";

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function surprise(current: Design): Design {
  const kind = kindOf(current);
  const base = pick(basesFor(kind));
  const plate = kind === "pendant" || kind === "earrings";
  // a plate takes its base's own height: a drop is much taller than a stud
  const shape = baseShape(base.id, plate ? undefined : current.shape.innerDiameter);
  const pool = plate
    ? ["fluid", "hammered", "organic", "noise", "stamp"]
    : ["fluid", "melt", "twist", "wave", "crystal", "hammered", "organic", "noise", "ripple", "rope", "pattern", "glitch"];
  const n = 1 + Math.floor(Math.random() * 2.4);
  const filters = Array.from({ length: n }, () => {
    const type = pick(pool);
    const params: Record<string, number | boolean | string> = {};
    for (const p of FILTERS[type].params) {
      if (p.type === "range") {
        const t = 0.25 + Math.random() * 0.5; // stay in the tasteful middle
        const v = p.min + (p.max - p.min) * t;
        params[p.key] = Math.round(v / p.step) * p.step;
      } else if (p.type === "select") params[p.key] = pick(p.options).value;
      else if (p.type === "seed") params[p.key] = Math.floor(Math.random() * 9999);
    }
    return makeFilter(type, params);
  });
  const metal = pick(METALS.filter((m) => m.group !== "Base metals" || Math.random() < 0.3));
  const stones = [];
  if (kind === "ring" && Math.random() < 0.6) {
    const gem = pick(GEMS);
    const cut = gem.kind === "pearl" ? "pearl" : gem.kind === "faceted" ? pick(CUTS.filter((c) => c.id !== "pearl" && c.id !== "cabochon")).id : "cabochon";
    stones.push(makeStone({ gem: gem.id, cut, size: 3 + Math.random() * 4, setting: pick(["prong4", "prong6", "bezel", "flush"] as const) }));
  }
  return {
    ...current,
    name: pick(["Nebula", "Tidal", "Ember", "Glacier", "Orbit", "Mirage", "Lumen", "Solstice", "Fable", "Velvet Storm"]) + " " + { ring: "Ring", bracelet: base.group === "Cuffs" ? "Cuff" : "Bangle", hoops: "Hoops", pendant: "Pendant", earrings: base.group === "Studs" ? "Studs" : "Drops" }[kind],
    shape,
    filters,
    stones,
    inlays: !plate && Math.random() < 0.15 ? [{ id: Math.random().toString(36).slice(2), material: pick(["opal", "turquoise", "glow", "enamel-blue", "malachite"]), center: 0, width: 0.4, depth: 0.5, arcCenter: 90, arcSpan: 360 }] : [],
    metal: { id: metal.id, finish: pick(["polished", "polished", "satin", "brushed"] as const), customColor: null },
  };
}
