import next from "@next/eslint-plugin-next";
import ts from "typescript-eslint";
import { fileURLToPath } from "node:url";
export default ts.config(
  {
    ignores: [
      "**/.next/**",
      "**/android/**",
      "**/ios/**",
      "**/.expo/**",
      "**/dist/**",
      "**/next-env.d.ts",
      "**/node_modules/**",
    ],
  },
  ...ts.configs.recommended,
  { plugins: { "@next/next": next } },
  {
    files: ["apps/*web/app/**/*.tsx", "apps/*web/app/**/*.ts"],
    settings: {
      next: {
        rootDir: ["marketplace-web", "erp-web"].map((name) =>
          fileURLToPath(new URL("./apps/" + name + "/", import.meta.url)),
        ),
      },
    },
    rules: { ...next.configs.recommended.rules },
  },
);
