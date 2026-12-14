import { createHash } from "node:crypto";
const pin = process.argv[2];
if (!pin) { console.error("Usage: npm run hash-pin -- <PIN>"); process.exit(1); }
console.log(createHash("sha256").update(pin).digest("hex"));
