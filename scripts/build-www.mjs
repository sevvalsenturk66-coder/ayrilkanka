// Kökteki web oyununu (GitHub Pages ile aynı dosyalar) uygulamanın www klasörüne kopyalar.
import { cpSync, rmSync, mkdirSync } from "node:fs";
rmSync("www", { recursive: true, force: true });
mkdirSync("www");
for (const f of ["index.html", "manifest.webmanifest", "sw.js", "icons", "fonts", "sounds"]) cpSync(f, `www/${f}`, { recursive: true });
console.log("www hazır");
