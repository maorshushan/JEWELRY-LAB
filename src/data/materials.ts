export interface MetalPreset {
  id: string;
  name: string;
  color: string;
  density: number; // g/cm³
  group: string;
}

// Typical alloy densities. Real values vary slightly by alloy recipe.
export const METALS: MetalPreset[] = [
  { id: "y24", name: "24K Yellow Gold", color: "#f4c24f", density: 19.32, group: "Gold" },
  { id: "y22", name: "22K Yellow Gold", color: "#f1c25e", density: 17.8, group: "Gold" },
  { id: "y18", name: "18K Yellow Gold", color: "#eec170", density: 15.5, group: "Gold" },
  { id: "y14", name: "14K Yellow Gold", color: "#e9c27f", density: 13.1, group: "Gold" },
  { id: "y10", name: "10K Yellow Gold", color: "#e3c48c", density: 11.6, group: "Gold" },
  { id: "w18", name: "18K White Gold", color: "#dcdad3", density: 15.6, group: "Gold" },
  { id: "w14", name: "14K White Gold", color: "#d6d4cc", density: 12.9, group: "Gold" },
  { id: "r18", name: "18K Rose Gold", color: "#e8a98e", density: 15.1, group: "Gold" },
  { id: "r14", name: "14K Rose Gold", color: "#e4a790", density: 13.0, group: "Gold" },
  { id: "pt950", name: "Platinum 950", color: "#d8d8d6", density: 20.7, group: "White metals" },
  { id: "pd950", name: "Palladium 950", color: "#cfccc8", density: 12.0, group: "White metals" },
  { id: "ag925", name: "Sterling Silver 925", color: "#e6e6e6", density: 10.36, group: "White metals" },
  { id: "ti", name: "Titanium", color: "#b9b6b1", density: 4.51, group: "Modern" },
  { id: "blackrh", name: "Black Rhodium (on silver)", color: "#3b3b3e", density: 10.36, group: "Modern" },
  { id: "tungsten", name: "Tungsten Carbide", color: "#8f9193", density: 15.6, group: "Modern" },
  { id: "steel", name: "Stainless Steel 316L", color: "#c4c5c6", density: 8.0, group: "Modern" },
  { id: "bronze", name: "Bronze", color: "#c98e52", density: 8.8, group: "Base metals" },
  { id: "brass", name: "Brass", color: "#d9b25c", density: 8.5, group: "Base metals" },
  { id: "copper", name: "Copper", color: "#d4805a", density: 8.96, group: "Base metals" },
];

export const metalById = (id: string) => METALS.find((m) => m.id === id) ?? METALS[2];

export const FINISHES = {
  polished: { label: "Polished", roughness: 0.06, anisotropy: 0 },
  satin: { label: "Satin", roughness: 0.28, anisotropy: 0 },
  brushed: { label: "Brushed", roughness: 0.32, anisotropy: 0.85 },
  matte: { label: "Sandblasted", roughness: 0.55, anisotropy: 0 },
} as const;

export interface GemPreset {
  id: string;
  name: string;
  color: string; // body colour seen through ~3 mm of stone
  ior: number;
  dispersion: number;
  density: number; // g/cm³, used for carat weight
  kind: "faceted" | "opaque" | "opal" | "pearl";
  roughness?: number;
}

export const GEMS: GemPreset[] = [
  { id: "diamond", name: "Diamond", color: "#ffffff", ior: 2.418, dispersion: 0.044, density: 3.52, kind: "faceted" },
  { id: "moissanite", name: "Moissanite", color: "#fbfff6", ior: 2.65, dispersion: 0.104, density: 3.21, kind: "faceted" },
  { id: "blackdiamond", name: "Black Diamond", color: "#1a1a1c", ior: 2.418, dispersion: 0.044, density: 3.52, kind: "faceted" },
  { id: "champagne", name: "Champagne Diamond", color: "#f1d3a1", ior: 2.418, dispersion: 0.044, density: 3.52, kind: "faceted" },
  { id: "ruby", name: "Ruby", color: "#d0102e", ior: 1.77, dispersion: 0.018, density: 4.0, kind: "faceted" },
  { id: "sapphire", name: "Blue Sapphire", color: "#1f45c9", ior: 1.77, dispersion: 0.018, density: 4.0, kind: "faceted" },
  { id: "pinksapphire", name: "Pink Sapphire", color: "#f27bb0", ior: 1.77, dispersion: 0.018, density: 4.0, kind: "faceted" },
  { id: "yellowsapphire", name: "Yellow Sapphire", color: "#f7c933", ior: 1.77, dispersion: 0.018, density: 4.0, kind: "faceted" },
  { id: "emerald", name: "Emerald", color: "#11a35a", ior: 1.58, dispersion: 0.014, density: 2.72, kind: "faceted" },
  { id: "amethyst", name: "Amethyst", color: "#9b4fd6", ior: 1.55, dispersion: 0.013, density: 2.65, kind: "faceted" },
  { id: "citrine", name: "Citrine", color: "#f3a522", ior: 1.55, dispersion: 0.013, density: 2.65, kind: "faceted" },
  { id: "aquamarine", name: "Aquamarine", color: "#8fd6ea", ior: 1.58, dispersion: 0.014, density: 2.7, kind: "faceted" },
  { id: "topaz", name: "London Blue Topaz", color: "#2c7d9e", ior: 1.62, dispersion: 0.014, density: 3.53, kind: "faceted" },
  { id: "tourmaline", name: "Paraíba Tourmaline", color: "#20d8c8", ior: 1.63, dispersion: 0.017, density: 3.06, kind: "faceted" },
  { id: "garnet", name: "Garnet", color: "#7a0c16", ior: 1.79, dispersion: 0.027, density: 3.9, kind: "faceted" },
  { id: "peridot", name: "Peridot", color: "#a6d930", ior: 1.67, dispersion: 0.02, density: 3.34, kind: "faceted" },
  { id: "morganite", name: "Morganite", color: "#f6b9a8", ior: 1.59, dispersion: 0.014, density: 2.8, kind: "faceted" },
  { id: "opal", name: "Opal", color: "#e9f1f4", ior: 1.45, dispersion: 0, density: 2.1, kind: "opal", roughness: 0.15 },
  { id: "blackopal", name: "Black Opal", color: "#18233a", ior: 1.45, dispersion: 0, density: 2.1, kind: "opal", roughness: 0.15 },
  { id: "turquoise", name: "Turquoise", color: "#3fbfb4", ior: 1.61, dispersion: 0, density: 2.7, kind: "opaque", roughness: 0.35 },
  { id: "onyx", name: "Black Onyx", color: "#0c0c0d", ior: 1.54, dispersion: 0, density: 2.65, kind: "opaque", roughness: 0.05 },
  { id: "lapis", name: "Lapis Lazuli", color: "#1f3d9a", ior: 1.5, dispersion: 0, density: 2.8, kind: "opaque", roughness: 0.3 },
  { id: "moonstone", name: "Moonstone", color: "#dfe7f2", ior: 1.52, dispersion: 0, density: 2.6, kind: "opal", roughness: 0.25 },
  { id: "malachite", name: "Malachite", color: "#138a55", ior: 1.65, dispersion: 0, density: 3.9, kind: "opaque", roughness: 0.2 },
  { id: "pearl", name: "Pearl", color: "#f4efe6", ior: 1.53, dispersion: 0, density: 2.7, kind: "pearl", roughness: 0.22 },
  { id: "blackpearl", name: "Tahitian Pearl", color: "#3d4550", ior: 1.53, dispersion: 0, density: 2.7, kind: "pearl", roughness: 0.2 },
];

export const gemById = (id: string) => GEMS.find((g) => g.id === id) ?? GEMS[0];

export interface InlayPreset {
  id: string;
  name: string;
  group: "Stones" | "Enamel & resin" | "Organic" | "Metal";
  color: string;
  roughness: number;
  iridescence?: number;
  emissive?: number;
  clearcoat?: number;
  /** procedural texture, tinted from the colour (see scene/inlayTextures.ts) */
  pattern?: "wood" | "opal" | "malachite" | "turquoise" | "lapis" | "carbon" | "meteorite";
  /** a metal inlay: the id of a metal in METALS */
  metal?: string;
}

export const INLAYS: InlayPreset[] = [
  { id: "opal", name: "Opal", group: "Stones", color: "#e4eef0", roughness: 0.08, iridescence: 0.35, clearcoat: 1, pattern: "opal" },
  { id: "blackopal", name: "Black Opal", group: "Stones", color: "#14203a", roughness: 0.06, iridescence: 0.35, clearcoat: 1, pattern: "opal" },
  { id: "turquoise", name: "Turquoise", group: "Stones", color: "#3fbfb4", roughness: 0.35, pattern: "turquoise" },
  { id: "malachite", name: "Malachite", group: "Stones", color: "#138a55", roughness: 0.2, clearcoat: 0.6, pattern: "malachite" },
  { id: "lapis", name: "Lapis Lazuli", group: "Stones", color: "#1f3d9a", roughness: 0.3, clearcoat: 0.4, pattern: "lapis" },
  { id: "onyx", name: "Black Onyx", group: "Stones", color: "#0b0b0c", roughness: 0.04, clearcoat: 1 },
  { id: "enamel-red", name: "Red Enamel", group: "Enamel & resin", color: "#b5121b", roughness: 0.08, clearcoat: 1 },
  { id: "enamel-blue", name: "Blue Enamel", group: "Enamel & resin", color: "#123c9c", roughness: 0.08, clearcoat: 1 },
  { id: "enamel-white", name: "White Enamel", group: "Enamel & resin", color: "#f1efe9", roughness: 0.1, clearcoat: 1 },
  { id: "glow", name: "Glow Resin", group: "Enamel & resin", color: "#57ffd2", roughness: 0.2, emissive: 2.2 },
  { id: "wood", name: "Dark Wood", group: "Organic", color: "#5a3720", roughness: 0.55, clearcoat: 0.3, pattern: "wood" },
  { id: "wood-light", name: "Light Wood", group: "Organic", color: "#b98a57", roughness: 0.55, clearcoat: 0.3, pattern: "wood" },
  { id: "carbon", name: "Carbon Fiber", group: "Organic", color: "#1b1c1e", roughness: 0.25, clearcoat: 1, pattern: "carbon" },
  { id: "meteorite", name: "Meteorite", group: "Metal", color: "#8d9297", roughness: 0.3, pattern: "meteorite", metal: "steel" },
  { id: "m-y18", name: "Yellow Gold", group: "Metal", color: "#eec170", roughness: 0.06, metal: "y18" },
  { id: "m-r18", name: "Rose Gold", group: "Metal", color: "#e8a98e", roughness: 0.06, metal: "r18" },
  { id: "m-w18", name: "White Gold", group: "Metal", color: "#dcdad3", roughness: 0.06, metal: "w18" },
  { id: "m-ag", name: "Silver", group: "Metal", color: "#e6e6e6", roughness: 0.06, metal: "ag925" },
  { id: "m-cu", name: "Copper", group: "Metal", color: "#d4805a", roughness: 0.06, metal: "copper" },
  { id: "m-blackrh", name: "Black Rhodium", group: "Metal", color: "#3b3b3e", roughness: 0.06, metal: "blackrh" },
];

export const INLAY_GROUPS = ["Stones", "Enamel & resin", "Organic", "Metal"] as const;

export const inlayById = (id: string) => INLAYS.find((m) => m.id === id) ?? INLAYS[0];
