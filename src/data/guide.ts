// The jewellery guide: what each part of a piece is, and how a piece is made. Every entry has a
// short line (the (i) tooltips next to controls) and a longer explanation (the Guide).

export interface GuideEntry {
  id: string;
  term: string;
  /** one or two sentences, for the tooltip */
  short: string;
  /** paragraphs for the guide */
  body: string[];
  /** related entries */
  see?: string[];
}

export interface GuideChapter {
  id: string;
  title: string;
  intro: string;
  entries: GuideEntry[];
}

export const GUIDE: GuideChapter[] = [
  {
    id: "process",
    title: "How a piece is made",
    intro:
      "Most fine jewellery today starts as a 3D model, like the one you are making here, and is cast in metal by the lost-wax method, an idea several thousand years old. These are the steps between your design and a finished piece.",
    entries: [
      {
        id: "design",
        term: "Design and 3D model (CAD)",
        short: "The piece drawn in 3D on a computer. It is the master that the wax or resin model is printed from.",
        body: [
          "Jewellers call the 3D model the CAD (computer-aided design). It sets every size exactly: the ring size, the thickness of the band, where each stone sits and how deep its seat is.",
          "JEWELRY LAB is a design tool of this kind. When you export the metal as an STL or 3MF file, a jeweller or a casting service can print it and cast it. Most still check the file and adjust details for their own way of working, so send them the spec sheet too.",
        ],
        see: ["printing", "export-formats", "spec-sheet"],
      },
      {
        id: "printing",
        term: "Printing the model",
        short: "The 3D file is printed in a castable wax or resin, in fine layers. This print is what gets cast.",
        body: [
          "Jewellery printers build the model in layers a few hundredths of a millimetre thick, in a wax or a special resin that burns away cleanly. Very fine details, like milgrain beads or thin openwork, must be big enough for the printer to draw: most can print details of about 0.3 mm and up.",
          "For one-off pieces the print is cast directly. For a series, the jeweller casts one master in metal, makes a rubber mould of it, and injects wax copies into the mould.",
        ],
        see: ["casting", "design"],
      },
      {
        id: "casting",
        term: "Lost-wax casting",
        short: "The wax is set in plaster, burnt out in a kiln, and molten metal is poured into the hollow it leaves.",
        body: [
          "The wax or resin model is attached to a wax stem (a sprue) and set in a flask of investment, a fine plaster. In a kiln the wax melts and burns away, leaving its exact shape as a hollow. Molten metal is then forced into the hollow, by a vacuum or by spinning the flask. When it has cooled, the plaster is washed away.",
          "Metal flows badly into thin places: walls under about 0.6 mm and prongs under about 0.7 mm may not fill, or come out porous. That is why the app warns about thin walls and thin prongs.",
        ],
        see: ["sprue", "wall-thickness", "printing"],
      },
      {
        id: "sprue",
        term: "Sprue",
        short: "The channel the metal flows in through. It is cut off after casting, and its mark is filed smooth.",
        body: [
          "Each piece is joined to a central 'tree' by one or more sprues. After casting the piece is cut off the tree and the stub is filed and polished away. The caster places the sprues where they are easy to clean up, usually on the inside of a ring.",
          "Weights in this app are for the piece alone, without sprues. The caster also melts a little extra metal for them.",
        ],
        see: ["casting", "weight"],
      },
      {
        id: "cleanup",
        term: "Clean-up and filing",
        short: "After casting the jeweller files, sands and pre-polishes the rough metal, before the stones go in.",
        body: [
          "A fresh casting has a matt, slightly rough skin and the marks of the sprues. The jeweller files and sands it smooth, opens up the stone seats if needed and checks the ring size; a ring can be stretched or reduced a little at this stage.",
          "Cleaning up removes a few hundredths of a millimetre of metal. That's another reason designs keep a little more metal than the bare minimum.",
        ],
        see: ["setting", "polishing"],
      },
      {
        id: "setting",
        term: "Stone setting",
        short: "A setter seats each stone and closes the metal over it: bending prongs, pushing a bezel, or raising tiny beads.",
        body: [
          "Stones are not glued in: they are held by metal. The setter fits each stone into its seat, then bends the prongs over the crown, burnishes a bezel down over the girdle, or pushes metal over the edge of a flush stone.",
          "For this the seat must be the right shape and size: a cone for the pavilion and a ledge for the girdle. When you export 'Metal only' with seats on, the app cuts these seats into the metal for you.",
        ],
        see: ["seat", "prong", "bezel", "flush"],
      },
      {
        id: "polishing",
        term: "Polishing and finishing",
        short: "The last step: polishing to a mirror shine, or giving the metal a satin, brushed or matte texture.",
        body: [
          "Polishing works through ever finer compounds on wheels and brushes until the metal shines. A finish such as satin or brushed is then applied with fine abrasive wheels, a brush or blasting.",
          "Plating, for example rhodium on white gold, is applied last.",
        ],
        see: ["finish", "rhodium"],
      },
      {
        id: "hallmark",
        term: "Hallmark",
        short: "A tiny stamp that states the metal's purity (like 750 for 18K gold). In many countries it is required by law.",
        body: [
          "Hallmarks are struck or lasered on the inside of a ring or the back of a pendant. Plan a small, flat, plain spot for it: a fully textured inside makes hallmarking harder.",
        ],
        see: ["karat"],
      },
    ],
  },
  {
    id: "ring",
    title: "Parts of a ring",
    intro: "Rings have their own vocabulary. These are the names a jeweller will use for each part.",
    entries: [
      {
        id: "shank",
        term: "Band (shank)",
        short: "The part that goes round the finger. Jewellers call it the shank.",
        body: [
          "The shank can be the same all the way round, or grow towards the top to carry a stone. In this app, 'Width' and 'Thickness' are at the bottom of the band, and 'Top width' and 'Top thickness' at the top; 'Top concentration' sets how quickly it grows between them.",
          "Comfortable everyday bands are about 2 to 6 mm wide and 1.4 to 2 mm thick. A band under about 1.2 mm thick can bend in wear.",
        ],
        see: ["profile", "shoulders", "ring-size"],
      },
      {
        id: "shoulders",
        term: "Shoulders",
        short: "The parts of the band on each side of the top, where it rises to the head or centre stone.",
        body: [
          "Shoulders are often decorated with small stones or split into two strands (a split shank). They also stiffen the band where it carries the weight of the head.",
        ],
        see: ["split-shank", "head"],
      },
      {
        id: "head",
        term: "Head (setting)",
        short: "The part that holds the centre stone above the band: the prongs or bezel and the frame under it.",
        body: [
          "A ring's head is made of the prongs or bezel, the gallery (the frame under the stone) and the post that joins it to the band. Heads can be raised (the stone sits high and catches light from the sides) or low (more practical and less likely to catch on clothes).",
          "The 'Height' control on a stone lifts it and its setting.",
        ],
        see: ["prong", "bezel", "gallery"],
      },
      {
        id: "gallery",
        term: "Gallery",
        short: "The open frame under a raised stone, joining its prongs. It holds the prongs in place and lets light in.",
        body: [
          "The app adds a gallery rail under the girdle of a raised prong setting. On vintage-style rings the gallery is often pierced or engraved, so it shows from the side.",
        ],
        see: ["head", "prong"],
      },
      {
        id: "profile",
        term: "Profile (cross-section)",
        short: "The shape of the band if you cut it across: flat, round (court), D-shaped, knife edge…",
        body: [
          "The profile shapes how a ring looks and feels. Common profiles: flat (straight sides and top), D-shape (flat inside, domed outside), court or comfort (domed inside and out), knife edge (rising to a ridge) and concave (dished outside).",
          "In this app 'Outer dome' shapes the outside, 'Inner comfort' the inside, 'Edge roundness' the corners and 'Concave' scoops the outside.",
        ],
        see: ["comfort-fit", "shank"],
      },
      {
        id: "comfort-fit",
        term: "Comfort fit",
        short: "A band rounded on the inside, so it slides over the knuckle easily and sits softly on the finger.",
        body: [
          "A comfort-fit ring touches the finger over less of its width and has no sharp inner edges. It often feels a half size larger than a flat-inside ring of the same size; some jewellers size it slightly smaller to make up for that.",
          "When 'Filters keep inside smooth' is on, textures like hammering stay on the outside.",
        ],
        see: ["profile", "ring-size"],
      },
      {
        id: "ring-size",
        term: "Ring size",
        short: "The inside diameter of the ring. Each country uses its own scale (US, EU, UK, JP); they all mean a diameter in mm.",
        body: [
          "US and Canadian sizes go up by about 0.8 mm of diameter per size; European sizes are the inside circumference in millimetres; UK sizes use letters. In this app the size is always stored as the inside diameter in millimetres.",
          "Fingers are larger when warm and in the evening. Wide bands (over 6 mm) fit tighter, so people usually take a quarter or half size more.",
        ],
        see: ["comfort-fit"],
      },
      {
        id: "signet",
        term: "Signet",
        short: "A ring with a flat top (the face), traditionally engraved with initials or a crest.",
        body: [
          "Signet faces can be round, oval, square or cushion-shaped. 'Flat top (shave)' cuts the top flat to make the face, and 'Squareness' squares its corners.",
        ],
        see: ["engraving"],
      },
      {
        id: "split-shank",
        term: "Split shank",
        short: "A band that divides into two strands on the shoulders and joins again at the top.",
        body: [
          "A split shank makes a ring look lighter and wider at the top without adding much metal, and gives a raised centre stone a natural frame. Keep each strand at least about 1.2 mm wide and thick so it does not bend.",
        ],
        see: ["shoulders", "shank"],
      },
      {
        id: "eternity",
        term: "Eternity band",
        short: "A band set with stones all the way round (full) or across the top half (half eternity).",
        body: [
          "A full eternity band can't be resized afterwards, since there's no plain metal to cut. That's why many people choose a half eternity.",
        ],
        see: ["pave", "ring-size"],
      },
      {
        id: "openwork",
        term: "Openwork (piercing)",
        short: "Metal cut through in a pattern, so you can see through it. Also called pierced work or filigree-style.",
        body: [
          "Openwork makes a piece lighter and lets light pass through. The bars of metal that are left must be strong enough: about 0.8 mm across and thick for a pendant, more on a ring that is knocked in daily wear. Each part must also be joined to the rest, or it falls out: the app warns if the openwork breaks into loose pieces.",
        ],
        see: ["wall-thickness"],
      },
    ],
  },
  {
    id: "pendants",
    title: "Pendants and earrings",
    intro: "Pendants and earrings are flat or domed pieces (in this app, a 'plate') with a fitting to hang them or wear them.",
    entries: [
      {
        id: "plate",
        term: "Body (plate)",
        short: "The main piece of a pendant or earring, with its outline, thickness and front and back domes.",
        body: [
          "A dome on the front catches the light; a flat back sits well against the skin. Pendant bodies are usually 1.2 to 2 mm thick; larger ones are often hollowed from the back to save weight.",
        ],
        see: ["hollowing", "fitting"],
      },
      {
        id: "fitting",
        term: "Fitting (findings)",
        short: "The parts that let you wear a piece: a jump ring or bail for a chain, a post or hook for an ear.",
        body: [
          "Jewellers call these parts findings. Some are cast with the piece (as in this app). Others are bought ready-made and soldered on, like butterfly backs and clasps.",
        ],
        see: ["bail", "jump-ring", "post", "hook"],
      },
      {
        id: "jump-ring",
        term: "Jump ring (loop)",
        short: "A small ring at the top of a pendant that the chain runs through.",
        body: ["Its inside must be larger than the chain's clasp if the pendant is to be put on and taken off the chain: 3 to 5 mm is common. A wire of 0.8 to 1.2 mm is strong enough for most pendants."],
        see: ["bail"],
      },
      {
        id: "bail",
        term: "Bail",
        short: "A larger, elongated loop on a pendant that the chain slides through, often fixed and facing the front.",
        body: ["A bail keeps a pendant facing forward better than a round jump ring, and can be large enough to slide over a thick chain or cord."],
        see: ["jump-ring"],
      },
      {
        id: "post",
        term: "Ear post",
        short: "The straight wire on a stud earring that goes through the ear, held by a butterfly or screw back.",
        body: ["Standard posts are 0.8 mm across (20 gauge) and about 10 to 11 mm long. Posts are often made of a harder alloy than the earring and soldered on, so that they don't bend."],
        see: ["fitting"],
      },
      {
        id: "hook",
        term: "French hook",
        short: "A curved ear wire that hangs a drop earring from the ear, with no back needed.",
        body: ["The hook runs up from the top of the earring, over and through the ear, and down behind. A small rubber stopper on its end keeps it from slipping out."],
        see: ["fitting"],
      },
      {
        id: "hoop",
        term: "Hoop",
        short: "A ring-shaped earring with a hinged or straight post that clicks into its other end.",
        body: ["Hoops are made as a pair, so weights and prices in the app cover both. The opening is where the post enters the hoop."],
      },
      {
        id: "chain-length",
        term: "Chain length",
        short: "How far a necklace hangs: 40–42 cm sits at the base of the neck, 45 cm on the collarbone, 50 cm and more below it.",
        body: ["Choose the chain length together with the pendant's size: a large pendant on a short chain sits awkwardly at the throat."],
      },
    ],
  },
  {
    id: "stones",
    title: "Stones",
    intro: "Every cut stone has the same main parts, whatever its shape. Knowing them helps you see how a stone is held.",
    entries: [
      {
        id: "stone-anatomy",
        term: "Parts of a cut stone",
        short: "Table (the flat top), crown (top), girdle (the widest edge), pavilion (the bottom cone) and culet (the point).",
        body: [
          "The table is the large flat facet on top. The crown is the sloping top part around it. The girdle is the stone's widest, thin edge: the setting grips the stone there. The pavilion is the cone under the girdle, and the culet is its point.",
          "Light enters through the crown, reflects off the pavilion facets and comes back out through the top. That return of light is the stone's brilliance.",
        ],
        see: ["girdle", "culet", "seat"],
      },
      {
        id: "girdle",
        term: "Girdle",
        short: "The thin outer edge of a stone, at its widest point. The setting holds the stone there.",
        body: ["A stone's size is measured across the girdle: in this app, 'Size' is the girdle width in millimetres. For long stones (oval, pear, marquise, emerald) the length is larger than the size."],
        see: ["stone-anatomy", "carat"],
      },
      {
        id: "culet",
        term: "Culet",
        short: "The point at the bottom of a stone. The metal under it must not be too thin, or it breaks through.",
        body: ["A cut stone is about 60% as deep as it is wide, and most of that depth is the pavilion below the girdle. So a sunk stone needs thick metal under it. The 'Ready to make?' check warns when a culet comes too close to the inside of the piece."],
        see: ["stone-anatomy", "light-hole"],
      },
      {
        id: "carat",
        term: "Carat (ct)",
        short: "The weight of a stone: 1 carat = 0.2 grams. A 6.5 mm round diamond weighs about 1 ct.",
        body: [
          "Carat measures weight, not size, so a denser gem of the same size weighs more. A 6.5 mm round sapphire weighs about 1.2 ct, more than a diamond of the same size.",
          "The carats in this app are estimated from the cut's shape and the gem's density. The real weight depends on how deep the cutter made the stone.",
          "Don't confuse it with karat (K), which measures the purity of gold.",
        ],
        see: ["karat", "girdle"],
      },
      {
        id: "cuts",
        term: "Cuts",
        short: "The shape and facet pattern of a stone: round brilliant, oval, pear, emerald (step cut) and many more.",
        body: [
          "Brilliant cuts (round, oval, cushion, pear, marquise, princess, trillion) have many triangular and kite-shaped facets that break light into sparkle. Step cuts (emerald, asscher, baguette) have long parallel facets like stairs; they show a gem's clarity and colour in calm flashes.",
          "Cabochons are smooth, domed stones without facets, used for opaque gems like opal or turquoise. Pearls are round and are glued onto a peg.",
        ],
        see: ["pear", "stone-anatomy"],
      },
      {
        id: "pear",
        term: "Pear (teardrop)",
        short: "A brilliant cut shaped like a drop: round at one end and pointed at the other, about 1.5–1.7× as long as wide.",
        body: ["The point is the fragile part of a pear. A V-shaped prong (or a bezel) usually guards it. Pears are often worn point-up on rings, to make the finger look longer, and point-down on pendants and earrings."],
        see: ["cuts", "prong"],
      },
      {
        id: "gems",
        term: "Gem materials",
        short: "The material of a stone: diamond, sapphire, emerald… Each has its own hardness, density and sparkle.",
        body: [
          "Hardness is measured on the Mohs scale: diamond 10, sapphire and ruby 9, topaz 8, emerald 7.5–8, quartz (amethyst, citrine) 7, opal 5.5–6.5, pearl 2.5–4.5. Gems below about 7 scratch in daily wear, so on a ring they are better in a protective bezel.",
          "Sparkle comes from the refractive index and dispersion: diamond (2.42) and moissanite (2.65) bend light strongly and break it into colours. Lab-grown stones are the same material as natural ones, made in a laboratory.",
        ],
        see: ["bezel", "carat"],
      },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    intro: "The setting is how the metal holds each stone. It changes how the stone looks, how much light reaches it and how well it is protected.",
    entries: [
      {
        id: "prong",
        term: "Prong (claw) setting",
        short: "Metal claws that rise around the stone and bend over its edge. Shows the most of the stone and lets the most light in.",
        body: [
          "Four prongs make a squarer look; six hold the stone more securely and look rounder. A prong must be thick enough to hold and to be re-tipped when it wears: at least about 0.7–0.8 mm for small stones and 1 mm or more for a centre stone. The 'Ready to make?' check warns about thinner prongs.",
          "A V-prong is a folded prong that protects a pointed tip, like the point of a pear or marquise.",
        ],
        see: ["head", "gallery", "bezel"],
      },
      {
        id: "bezel",
        term: "Bezel setting",
        short: "A thin collar of metal all the way round the stone, pushed over its edge. The most secure and protective setting.",
        body: [
          "A bezel covers the girdle completely, so it protects the stone's edges and holds soft stones well. It shows less of the stone from the side and lets in less light, so the stone looks a little smaller and darker than in prongs.",
          "A short bezel cup is used for halo stones around a raised centre.",
        ],
        see: ["prong", "flush", "halo"],
      },
      {
        id: "flush",
        term: "Flush (gypsy) setting",
        short: "The stone is sunk into the metal with its table level with the surface, held by a thin lip of metal round it.",
        body: [
          "Flush-set stones can't catch on anything, which makes them ideal for men's bands and everyday rings. They need thick enough metal under them, because the whole pavilion sinks into the piece, and some metal around them, at least about 0.3 mm to the edge of the band.",
        ],
        see: ["culet", "seat", "scatter"],
      },
      {
        id: "pave",
        term: "Pavé",
        short: "Many small stones set close together, like paving stones, covering a surface with sparkle.",
        body: [
          "In pavé each stone sits in its own seat and is held by tiny beads of metal raised from the surface between the stones. Stones are usually 1 to 2 mm across and need a small gap (about 0.1–0.2 mm) between them, so the beads have room.",
        ],
        see: ["eternity", "seat", "halo"],
      },
      {
        id: "halo",
        term: "Halo",
        short: "A ring of small stones around a centre stone, making it look larger and brighter.",
        body: ["A halo can add half a carat's look to a centre stone for a fraction of the price. The halo stones are usually 1–1.6 mm, set in pavé or in small cups, and follow the centre stone's outline: round, oval, pear or cushion."],
        see: ["pave", "bezel"],
      },
      {
        id: "cluster",
        term: "Cluster",
        short: "Several stones grouped closely into one shape, often a flower, so together they look like one larger stone.",
        body: ["A flower cluster has a centre stone and petals around it. Clusters were popular in Victorian and 1950s jewellery. Each stone still needs its own prongs or beads, so very small stones make for very thin prongs."],
        see: ["prong", "halo"],
      },
      {
        id: "scatter",
        term: "Scatter (starry night)",
        short: "Small stones flush-set at random over a piece, like stars in the sky.",
        body: ["Scatter designs look best with stones of mixed sizes, set flush so they are part of the surface. Each stone still needs metal round it and under it, so the stones keep some space from each other and from the edges."],
        see: ["flush"],
      },
      {
        id: "seat",
        term: "Stone seat",
        short: "The hole cut into the metal that the stone sits in: a cone for the pavilion with a ledge for the girdle.",
        body: [
          "The setter cuts or cleans each seat with a burr of the stone's shape so the stone sits level and tight. A well cast seat saves the setter time.",
          "With 'Cut stone seats and light holes' on, the app's 'Metal only' export already has a seat for every stone.",
        ],
        see: ["light-hole", "setting"],
      },
      {
        id: "light-hole",
        term: "Light hole",
        short: "A small hole under a stone, through the metal. It lets light and cleaning water in, and makes the stone easy to push out if needed.",
        body: ["A stone closed in at the back looks darker. Light holes also stop dirt from building up under the stone."],
        see: ["seat", "culet"],
      },
      {
        id: "setting-metal",
        term: "Setting metal (two-tone)",
        short: "The prongs or bezel can be in another metal than the band, like white-gold prongs on a yellow-gold ring.",
        body: ["White metal prongs make a white diamond look whiter on a yellow or rose gold ring, and are harder wearing. The jeweller casts the head separately and solders it on."],
        see: ["prong", "metal-types"],
      },
    ],
  },
  {
    id: "metals",
    title: "Metals and finishes",
    intro: "Pure gold and silver are too soft for jewellery, so they are mixed with other metals into alloys. The alloy sets the colour, hardness, weight and price.",
    entries: [
      {
        id: "karat",
        term: "Karat (K) and fineness",
        short: "How much pure gold an alloy holds, in 24ths: 18K is 18/24 = 75% gold (stamped 750), 14K is 58.5% (585).",
        body: [
          "24K is pure gold: rich in colour but very soft. 22K is used in traditional jewellery in some countries. 18K is the classic choice for fine jewellery; 14K and 10K are harder, cheaper and slightly paler.",
          "Silver is graded the same way: sterling silver is 925, 92.5% silver. Platinum jewellery is usually 950.",
        ],
        see: ["metal-types", "hallmark"],
      },
      {
        id: "metal-types",
        term: "Metals",
        short: "Yellow, white and rose gold, platinum, palladium, silver and others: each with its own colour, weight and wear.",
        body: [
          "Rose gold gets its colour from copper; white gold from palladium or nickel and is usually rhodium-plated. Platinum is naturally white, heavy (about 1.3× the weight of 18K gold for the same piece) and very durable. Sterling silver is light and affordable but tarnishes.",
          "Titanium, tungsten carbide and stainless steel are worn in modern bands. They are cast or machined in special ways, not by ordinary jewellery casting.",
        ],
        see: ["karat", "weight", "rhodium"],
      },
      {
        id: "rhodium",
        term: "Rhodium plating",
        short: "A very thin, bright white metal layer on white gold (and sometimes silver). It wears off over the years and is renewed.",
        body: ["Under the plating, white gold has a faint warm tint. Plating can also colour a piece, for example black rhodium on silver."],
        see: ["metal-types", "polishing"],
      },
      {
        id: "finish",
        term: "Finish",
        short: "The texture of the metal's surface: polished (mirror), satin (soft sheen), brushed (fine lines) or matte.",
        body: ["Matte and satin finishes hide small scratches at first, but they polish up where the piece rubs. They can be renewed by a jeweller. Finishes can be combined, for example a satin band with polished edges."],
        see: ["polishing"],
      },
      {
        id: "weight",
        term: "Metal weight",
        short: "How much metal the piece needs, worked out from its volume and the metal's density. It drives the price.",
        body: [
          "The app measures the volume of the 3D model and multiplies it by the density of each alloy: 18K yellow gold is about 15.5 g/cm³, platinum 950 about 20.7, sterling silver about 10.4. Real castings differ by a few percent after clean-up, and the caster adds metal for sprues.",
          "To make a piece lighter, make it thinner or narrower, add openwork, or hollow it out.",
        ],
        see: ["hollowing", "sprue"],
      },
    ],
  },
  {
    id: "surface",
    title: "Surface and decoration",
    intro: "Textures and decorations change a plain piece into a personal one. In this app they are 'filters' stacked on the shape.",
    entries: [
      {
        id: "filters",
        term: "Filters (surface effects)",
        short: "Effects that shape the surface of the piece: hammering, twists, engraving, waves… They stack in order.",
        body: [
          "Each filter changes the surface after the one before it, so their order matters. A filter can act on a region of the piece only. Filters that dig into the metal make it thinner, so check 'Thinnest wall' in the Export tab.",
        ],
        see: ["hammered", "engraving", "milgrain"],
      },
      {
        id: "hammered",
        term: "Hammered texture",
        short: "Small flat dents over the surface, like metal shaped with a hammer. It hides scratches and catches light.",
        body: ["Traditionally a jeweller makes it with a polished hammer on the finished piece. In a 3D model it is part of the cast and is then polished."],
        see: ["filters"],
      },
      {
        id: "milgrain",
        term: "Milgrain",
        short: "A row of tiny beads along an edge, like a string of pearls in metal. A classic vintage detail.",
        body: ["Milgrain is traditionally rolled on with a knurled wheel after setting. The beads are tiny, about 0.3 to 0.5 mm, so they need a fine printer and careful polishing to stay crisp."],
        see: ["filters", "printing"],
      },
      {
        id: "engraving",
        term: "Engraving",
        short: "Lines or letters cut into the metal: by hand, by machine or laser, or modelled into the 3D design.",
        body: ["Hand engraving (like floral scrolls) cuts metal away with a sharp graver. Engraving modelled into the design must be at least about 0.2–0.3 mm deep and wide to survive casting and polishing. Initials inside a ring are usually lasered after polishing."],
        see: ["filters", "signet"],
      },
      {
        id: "inlay",
        term: "Inlay and enamel",
        short: "A channel in the metal filled with another material: enamel, resin, wood, stone, opal…",
        body: ["Enamel is glass fused into the metal in a kiln; resin is a hard-setting plastic in many colours. Stone and wood inlays are cut to fit and glued. The channel is usually 0.5–1 mm deep with straight walls."],
      },
    ],
  },
  {
    id: "making",
    title: "Making it right",
    intro: "A design that looks good on screen must also survive casting, setting and years of wear. These rules of thumb are what the app's checks look at.",
    entries: [
      {
        id: "wall-thickness",
        term: "Wall thickness",
        short: "The thinnest metal anywhere in the piece. Under about 0.8 mm it may not cast well or may bend in wear.",
        body: [
          "Rings take knocks every day, so their bands should be at least about 1.2–1.4 mm thick; pendants and earrings can go thinner, but 0.6–0.8 mm is the least most casters accept.",
          "The 'Thinnest wall' line in the Export tab measures this for you.",
        ],
        see: ["casting", "hollowing"],
      },
      {
        id: "hollowing",
        term: "Hollowing",
        short: "Taking metal out of the inside of a ring or the back of a pendant, to make it lighter and cheaper, keeping a set wall.",
        body: [
          "Jewellers hollow heavy pieces from where it doesn't show: a channel under a wide band (leaving rails on its edges), or a recess behind a pendant (leaving a rim). The outside looks the same, but the piece can weigh a third less.",
          "Metal must stay under stones and round fittings, and the wall must stay castable: 0.8 mm is a safe default.",
        ],
        see: ["weight", "wall-thickness"],
      },
      {
        id: "make-check",
        term: "Ready to make? check",
        short: "An automatic check for things a caster or setter would flag: stones too close, over an edge, thin metal under a stone, thin prongs.",
        body: ["The check finds the most common problems, but it doesn't replace a jeweller's eye. A 'problem' will almost certainly fail; a 'check' is worth a look."],
        see: ["wall-thickness", "culet", "prong"],
      },
      {
        id: "export-formats",
        term: "3D file formats",
        short: "STL and 3MF are what printers and casters use; OBJ opens in most 3D software; GLB keeps colours and stones for viewing.",
        body: [
          "STL is the oldest and most common: just the surface, in millimetres. 3MF is newer and can hold several named parts. OBJ is widely read by 3D modelling software. GLB holds materials too, for websites and AR.",
          "For casting send 'Metal only': the band, settings and extras merged into one watertight solid, with seats cut for the stones.",
        ],
        see: ["seat", "spec-sheet"],
      },
      {
        id: "spec-sheet",
        term: "Spec sheet",
        short: "A one- or two-page summary for the jeweller: views and sizes, metal and weight, the stone list and notes.",
        body: ["Send it with the 3D file, so that the jeweller knows which stones to buy, which metal to cast and what you expect, without opening the model."],
        see: ["export-formats"],
      },
    ],
  },
];

export const GUIDE_INDEX: Record<string, { entry: GuideEntry; chapter: GuideChapter }> = Object.fromEntries(
  GUIDE.flatMap((chapter) => chapter.entries.map((entry) => [entry.id, { entry, chapter }])),
);
