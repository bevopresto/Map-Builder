// Copies the map app (../index.html, the same page as the browser version) into desktop/app before running or building.
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "..", "index.html"), dir = path.join(__dirname, "..", "app");
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(src, path.join(dir, "index.html"));
console.log("Copied index.html into desktop/app");
