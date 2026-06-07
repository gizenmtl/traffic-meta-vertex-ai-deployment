const fs = require("fs");

const raw = fs.readFileSync("./data/golden_cases_local.json", "utf8")
  .replace(/^\uFEFF/, "")
  .trim();

const cases = JSON.parse(raw);
const instance = cases[0].instance;

const keywords = [
  "hiz", "hız",
  "yas", "yaş",
  "saat",
  "hava",
  "yol",
  "arac", "araç",
  "hasar",
  "kaza",
  "olus", "oluş",
  "say"
];

console.log("Toplam kolon sayısı:", Object.keys(instance).length);
console.log("\nİlgili olabilecek kolonlar:\n");

for (const key of Object.keys(instance)) {
  const lower = key.toLocaleLowerCase("tr-TR");

  if (keywords.some(k => lower.includes(k))) {
    console.log(`${key}: ${JSON.stringify(instance[key])}`);
  }
}
