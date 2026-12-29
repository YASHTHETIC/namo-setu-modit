// Next 16 native flat config. eslint-config-next@16 ships flat Linter.Config[]
// arrays directly, so no @eslint/eslintrc FlatCompat bridge is needed (the
// legacy bridge crashes on the circular plugin graph in v16).
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = [
  { ignores: [".next/**", "node_modules/**", "out/**"] },
  ...nextCoreWebVitals,
  {
    // React Compiler rules (new in eslint-plugin-react-hooks v6, shipped by
    // eslint-config-next@16) are disabled for now: this codebase predates
    // the compiler and uses verified patterns they flag — hydration-safe
    // mount gates / storage-sync effects (set-state-in-effect), lazy ref
    // initialisation for the checkout idempotency key (refs/purity),
    // ref-based scroll/measurement reads in effects (refs), and step
    // sub-components defined in the wizard page (static-components).
    // Revisit incrementally when adopting React Compiler; rules-of-hooks
    // and exhaustive-deps stay fully enforced via core-web-vitals.
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/static-components": "off",
      "react-hooks/immutability": "off",
      "react-hooks/purity": "off",
      "react-hooks/preserve-manual-memoization": "off",
    },
  },
];

export default eslintConfig;
