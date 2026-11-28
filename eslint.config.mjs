import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "eval/**",
      "next-env.d.ts",
      "coverage/**",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@next/next/no-img-element": "off",
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='$queryRawUnsafe']",
          message:
            "SEC-04: $queryRawUnsafe is strictly forbidden. Use parameterized $queryRaw tagged templates.",
        },
        {
          selector: "CallExpression[callee.property.name='$executeRawUnsafe']",
          message:
            "SEC-04: $executeRawUnsafe is strictly forbidden. Use parameterized $executeRaw tagged templates.",
        },
      ],
    },
  },
];

export default eslintConfig;
