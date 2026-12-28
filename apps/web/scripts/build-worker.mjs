// Bundles the worker (src/worker/index.ts) into dist/worker.mjs. Our own code
// and the @nom-nom/* workspace packages (TypeScript source) are bundled;
// everything from node_modules stays external and is loaded at run time.
import { build } from "esbuild";

await build({
  entryPoints: ["src/worker/index.ts"],
  outfile: "dist/worker.mjs",
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  sourcemap: true,
  logLevel: "info",
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  plugins: [
    {
      name: "external-node-modules",
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) => {
          if (args.path.startsWith("@/") || args.path.startsWith("@nom-nom/")) return undefined;
          return { path: args.path, external: true };
        });
      },
    },
  ],
});
