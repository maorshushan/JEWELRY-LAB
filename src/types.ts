export type ParamValue = number | boolean | string;

export interface FilterInstance {
  id: string;
  type: string;
  enabled: boolean;
  params: Record<string, ParamValue>;
  /** your own name for it, shown in the layers panel */
  name?: string;
}

export interface ShapeParams {
  profile: string; // preset id, informational
  innerDiameter: number; // mm
  width: number; // mm (at bottom of ring)
  thickness: number; // mm (at bottom of ring)
  topWidth: number; // mm (at top of ring)
  topThickness: number; // mm
  topFocus: number; // how concentrated the top widening is (1 = gradual, 6 = sharp)
  dome: number; // outer exponent: <1 boxy, 1 round, 2 pointed (knife)
  innerComfort: number; // inner exponent: small = flat inner, 1 = round comfort fit
  edge: number; // side exponent: small = square edges, 1 = round
  concave: number; // 0..1 dish the outer face
  plateau: number; // 0..1, makes the widened top keep its width (square signet faces)
  flatTop: number; // mm shaved flat off the top (signet face). 0 = off
  protectInner: boolean; // filters leave the finger side untouched
  oval?: number; // 1 = round; >1 = an ellipse this many times wider than tall (bangles)
  gap?: number; // mm opening along the centre line; 0 = closed (cuffs, hoops)
  gapAt?: number; // degrees where the opening is centred (270 = bottom, 90 = top)
  post?: number; // mm diameter of an ear post bridging the gap (hoop earrings); 0 = none
  /** Pendants and stud/drop earrings are a solid plate, not a band. Its height is innerDiameter. */
  plate?: PlateParams;
  /** a pierced (openwork) centrepiece on top of a ring or bracelet */
  openwork?: OpenworkParams;
  /** the band splits into two strands on each shoulder and joins again under the top */
  split?: SplitParams;
  /** take metal out of the inside of a band, or the back of a pendant or earring, to make it lighter */
  hollow?: HollowParams;
}

export interface HollowParams {
  enabled: boolean;
  wall: number; // mm of metal left between the hollow and the outside (also the rails' and rim's width)
}

export interface SplitParams {
  enabled: boolean;
  from: number; // degrees from the top where the split starts (on both sides)
  to: number; // degrees from the top where the strands join again (0 = at the very top)
  spread: number; // mm of opening between the strands at their widest
  strand: number; // each strand's width as a share of the band's (0.3 to 0.7)
}

export type OpenFrame = "ogee" | "quatrefoil" | "circle" | "diamond" | "hexagon" | "heart" | "none";
export type OpenMotif = "fleur" | "flower" | "star" | "cross" | "petals" | "custom" | "none";

export interface OpenworkParams {
  enabled: boolean;
  frame: OpenFrame; // the outline, drawn as a wire
  motif: OpenMotif; // what fills it, joined to the frame
  size: number; // mm along the band
  across: number; // mm across the band
  wire: number; // mm, width of the frame and the motif's lines
  thickness: number; // mm
  cutBand: boolean; // open the band under the centrepiece, so it can be seen through
  lift: number; // mm above the band's centre line
  /** motif "custom": a stamp source (a symbol, "text" or "custom" with `mask`), as solid metal */
  glyph?: string;
  mask?: string;
  text?: string;
  /** copies of the custom element around the middle (1 = just one) */
  symmetry?: number;
  /** mirror each copy, like a kaleidoscope: makes fleurs and mandalas */
  kaleido?: boolean;
  /** element size and its distance out from the middle, as fractions of the frame; turn in degrees */
  elemSize?: number;
  elemOffset?: number;
  elemTurn?: number;
}

export type Outline = "circle" | "oval" | "heart" | "drop" | "cushion" | "hexagon" | "shield" | "star" | "bar" | "flower";
export type Fitting = "loop" | "bail" | "post" | "hook" | "none";

export interface PlateParams {
  outline: Outline;
  width: number; // mm, across (height is shape.innerDiameter)
  thickness: number; // mm at the edge
  dome: number; // mm the front bulges beyond the edge
  backDome: number; // mm the back bulges (0 = flat back)
  edge: number; // 0..1 roundness of the edge (1 = fully round)
  fitting: Fitting; // pendants: loop or bail; earrings: post (stud) or hook (drop)
  wire: number; // mm diameter of the loop, bail, post or hook wire
  loopSize: number; // mm inside diameter of the loop / bail
  fitX?: number; // mm the fitting moves sideways from the centre line
  fitY?: number; // mm the fitting moves up (a post: from the centre; a loop or hook: from the top)
}

export type Kind = "ring" | "bracelet" | "hoops" | "pendant" | "earrings";
/** Kinds built as a solid plate rather than a band. */
export const PLATE_KINDS: Kind[] = ["pendant", "earrings"];

export type CutId =
  | "round" | "oval" | "cushion" | "princess" | "emerald" | "pear" | "marquise" | "trillion" | "baguette"
  | "asscher" | "cabochon" | "pearl";

export type SettingType = "prong4" | "prong6" | "bezel" | "flush" | "none";

export interface Stone {
  id: string;
  cut: CutId;
  gem: string; // gem preset id
  color?: string; // optional custom tint (overrides preset)
  size: number; // girdle width in mm
  u: number; // around the ring, 0..1 (0.25 = top)
  v: number; // across the profile, -0.5..0.5 (0 = outer middle)
  rotation: number; // degrees around the stone's own axis
  tilt: number; // degrees, tilt across the band
  lift: number; // mm extra height
  setting: SettingType;
  settingMetal: string | null; // null = same as ring
  mirror: boolean; // also place a mirrored twin
  /** mm offsets in the flat plane touching the surface at (u, v): x along the band, z across. Clusters use these to sit as one flat head. */
  ox?: number;
  oz?: number;
  /** Stones added together (a pavé row, a cluster, a scatter) share a group: they select, move and change together. */
  group?: string;
  groupName?: string;
  /** your own name for it, shown in the layers panel */
  name?: string;
  /** hidden stones stay in the design but are left out of the view, renders, exports and weight */
  hidden?: boolean;
  /** a bezel that is only a short open cup round the stone, not a collar down to the surface (halo stones: the cups join into the halo's frame) */
  cup?: boolean;
}

export interface Inlay {
  id: string;
  material: string;
  color?: string;
  /** surface finish of a metal inlay (defaults to the opposite of the band: satin on polished, polished otherwise) */
  finish?: "polished" | "satin" | "brushed" | "matte";
  center: number; // -0.5..0.5 across the outer face
  width: number; // 0..1 fraction of the outer face
  depth: number; // mm
  arcCenter: number; // degrees (90 = top)
  arcSpan: number; // degrees (360 = all around)
}

export interface MetalChoice {
  id: string; // metal preset id
  finish: "polished" | "satin" | "brushed" | "matte";
  customColor: string | null;
}

export interface Design {
  kind?: Kind; // missing = "ring" (older files)
  name: string;
  shape: ShapeParams;
  filters: FilterInstance[];
  stones: Stone[];
  inlays: Inlay[];
  metal: MetalChoice;
}
