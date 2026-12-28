import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "src/generated/**", "next-env.d.ts", "prototype.html", "playwright-report/**"] },
  ...next,
  ...typescript,
  {
    // Screens and API routes go through src/server, which checks permissions.
    files: ["src/app/**", "src/components/**", "src/lib/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@/generated/*", "@prisma/*", "pg"], message: "Read the database through src/server." },
            { group: ["@/server/ledger/*"], message: "Points move through task and shop rules only." },
          ],
        },
      ],
    },
  },
];

export default config;
