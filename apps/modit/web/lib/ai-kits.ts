import { getProductById } from "./product-data.ts";
import { resolveKitWithLookup, type ProjectKit, type ResolvedKit } from "./ai-kits-core.ts";

export {
  PROJECT_KITS,
  findKitsByQuery,
  resolveKitFromCatalog,
  type KitItem,
  type ProjectKit,
  type ResolvedKitItem,
  type ResolvedKit,
} from "./ai-kits-core.ts";

/** Resolve kit items against the static catalog (Node tests / offline callers). */
export function resolveKit(kit: ProjectKit): ResolvedKit {
  return resolveKitWithLookup(kit, getProductById);
}
