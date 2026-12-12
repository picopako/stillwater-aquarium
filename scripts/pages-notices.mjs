import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const contents = [
  "Stillwater Aquarium • PicoPako\nOriginal creator: Candela683\nhttps://github.com/Candela683/stillwater-aquarium",
  await read("LICENSE"),
  await read("THIRD_PARTY_NOTICES.md"),
  "Three.js\n" + await read("node_modules/three/LICENSE"),
  "three-mesh-bvh\n" + await read("node_modules/three-mesh-bvh/LICENSE"),
];
await writeFile(new URL("dist/credits.txt", root), contents.join("\n\n----------------------------------------\n\n"));
