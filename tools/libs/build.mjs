// Packs three.js and D3 into one file each, so that the site needs no other server.
import { build } from "esbuild";
import { resolve } from "node:path";
const common = { bundle: true, minify: true, format: "esm", legalComments: "none", target: "safari16.4" };
await build({ ...common, entryPoints: ["three-entry.js"], outfile: "../../lib/three.js",
  plugins: [{ name: "one-three", setup: (b) => b.onResolve({ filter: /^three$/ }, () => ({ path: resolve("node_modules/three/build/three.webgpu.js") })) }] });
await build({ ...common, entryPoints: ["d3-entry.js"], outfile: "../../lib/d3.js" });
