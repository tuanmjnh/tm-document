import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
    ...next,
    {
        rules: {
            // Next 15 without React Compiler: eslint-plugin-react-hooks v7's React Compiler
            // HIR analyzer hangs/OOMs on complex editor/viewer files; keep classic hook rules active.
            "react-hooks/static-components": "off",
            "react-hooks/use-memo": "off",
            "react-hooks/preserve-manual-memoization": "off",
            "react-hooks/incompatible-library": "off",
            "react-hooks/immutability": "off",
            "react-hooks/globals": "off",
            "react-hooks/refs": "off",
            "react-hooks/set-state-in-effect": "off",
            "react-hooks/error-boundaries": "off",
            "react-hooks/purity": "off",
            "react-hooks/set-state-in-render": "off",
            "react-hooks/unsupported-syntax": "off",
            "react-hooks/config": "off",
            "react-hooks/gating": "off",
        },
    },
    globalIgnores([
        ".aistudio/**",
        ".git/**",
        ".next/**",
        ".open-next/**",
        ".wrangler/**",
        ".vercel/**",
        ".netlify/**",
        "dist/**",
        "build/**",
        "node_modules/**",
        "public/**",
        "private/**",
        "scripts/**",
        "docs/**",
        "next-env.d.ts",
        "*.tsbuildinfo",
    ]),
]);
