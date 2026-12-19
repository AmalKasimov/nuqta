import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["data/**", "**/node_modules/**", "**/.next/**", "**/next-env.d.ts", "services/**", ".claude/**", "supabase/**"] },
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }] } },
);
