import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
    ...next,
    globalIgnores([
        ".next/**",
        ".open-next/**",
        "dist/**",
        "build/**",
        "node_modules/**",
        "public/**",
        "scripts/**",
        "next-env.d.ts",
    ]),
]);
