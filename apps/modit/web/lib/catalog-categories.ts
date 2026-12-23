/**
 * Category taxonomy — extracted from product-data.ts so shell/home code can
 * import the 20-category list without dragging the 1.45MB static product
 * catalog into every page's JS bundle. product-data.ts re-exports both for
 * compatibility with existing importers.
 */

export interface Category {
  name: string;
  slug: string;
  description: string;
  icon: string;
  productCount: number;
  subCategories: { name: string; slug: string; productCount: number }[];
}

export const categories: Category[] = [
  { name: "Cement", slug: "cement", description: "OPC, PPC, Ready Mix", icon: "cement", productCount: 14, subCategories: [
    { name: "OPC Cement", slug: "opc", productCount: 3 },
    { name: "PPC Cement", slug: "ppc", productCount: 4 },
    { name: "Ready Mix", slug: "ready-mix", productCount: 3 },
  ]},
  { name: "Painting", slug: "painting", description: "Paints, Primers, Putty", icon: "paint", productCount: 98, subCategories: [
    { name: "Exterior Paint", slug: "exterior", productCount: 5 },
    { name: "Interior Paint", slug: "interior", productCount: 5 },
    { name: "Primer", slug: "primer", productCount: 6 },
    { name: "Putty", slug: "putty", productCount: 5 },
    { name: "Enamel", slug: "enamel", productCount: 3 },
    { name: "Accessories", slug: "accessories", productCount: 10 },
  ]},
  { name: "Lighting", slug: "lighting", description: "LED, Downlights, Strip Lights", icon: "lighting", productCount: 45, subCategories: [
    { name: "LED Downlight", slug: "downlight", productCount: 5 },
    { name: "Strip Light", slug: "strip", productCount: 3 },
    { name: "Tube Light", slug: "tube", productCount: 2 },
    { name: "COB Light", slug: "cob", productCount: 3 },
    { name: "Rope Light", slug: "rope", productCount: 2 },
    { name: "Accessories", slug: "accessories", productCount: 2 },
  ]},
  { name: "Tiling", slug: "tiling", description: "Adhesives, Waterproofing", icon: "tiles", productCount: 68, subCategories: [
    { name: "Adhesive", slug: "adhesive", productCount: 8 },
    { name: "Waterproofing", slug: "waterproofing", productCount: 4 },
    { name: "Grout", slug: "grout", productCount: 2 },
  ]},
  { name: "Conduits & GI Boxes", slug: "conduits", description: "PVC conduits, junction boxes", icon: "electrical", productCount: 37, subCategories: []},
  { name: "Hardware & Tools", slug: "hardware-tools", description: "Hand tools, power tools", icon: "tools", productCount: 103, subCategories: []},
  { name: "Hinges, Channels & Handles", slug: "hinges", description: "Hinges, channels, handles", icon: "hardware", productCount: 104, subCategories: []},
  { name: "Pipes & Tanks", slug: "pipes", description: "CPVC pipes, fittings, tanks", icon: "plumbing", productCount: 116, subCategories: []},
  { name: "Sanitary & Bath", slug: "sanitary", description: "Basins, faucets, showers", icon: "sanitary", productCount: 157, subCategories: []},
  { name: "Waterproofing", slug: "waterproofing", description: "Waterproof coatings", icon: "waterproof", productCount: 21, subCategories: []},
  { name: "Fans & Exhaust", slug: "fans", description: "Ceiling fans, exhaust", icon: "fan", productCount: 42, subCategories: []},
  { name: "Door Locks & Hardware", slug: "locks", description: "Mortise locks, handles", icon: "lock", productCount: 52, subCategories: []},
  { name: "Fevicol Adhesives", slug: "fevicol", description: "Wood adhesives", icon: "adhesive", productCount: 56, subCategories: []},
  { name: "Home Appliances & Power", slug: "appliances", description: "Inverters, batteries", icon: "appliance", productCount: 56, subCategories: []},
  { name: "Kitchen Sinks & Faucets", slug: "kitchen", description: "Steel sinks, faucets", icon: "kitchen", productCount: 40, subCategories: []},
  { name: "Plywood, MDF & HDHMR", slug: "plywood", description: "Plywood boards, laminates", icon: "wood", productCount: 44, subCategories: []},
  { name: "Switches & Sockets", slug: "switches", description: "Modular switches", icon: "switch", productCount: 166, subCategories: []},
  { name: "Designer Tiles", slug: "tiles", description: "Floor and wall tiles", icon: "tiles", productCount: 19, subCategories: []},
  { name: "Wardrobe & Bed Fittings", slug: "wardrobe", description: "Channels, handles, rails", icon: "wardrobe", productCount: 25, subCategories: []},
  { name: "Wires, MCB & Boards", slug: "electrical", description: "House wires, MCB", icon: "electrical", productCount: 42, subCategories: []},
];

