import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["data/**", "**/.venv/**", "**/node_modules/**", "**/.next/**", "**/next-env.d.ts", "services/**", ".claude/**", "supabase/**", "refs/**", "scripts/*.mjs", "apps/web/scripts/*.mjs", "apps/web/public/**"] },
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }] } },
);
