import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
    ...next,
    globalIgnores([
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
    ]),
]);
