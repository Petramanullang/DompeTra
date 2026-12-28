// Mengisi rahasia acak yang masih kosong di .env.local. Isian lain tidak disentuh.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync(".env.local")) copyFileSync(".env.example", ".env.local");
let isi = readFileSync(".env.local", "utf8");
for (const nama of ["TELEGRAM_WEBHOOK_SECRET", "SESSION_SECRET", "CRON_SECRET"]) {
  isi = isi.replace(new RegExp(`^${nama}=[ \\t]*(?=\\r?$)`, "m"), `${nama}=${randomBytes(32).toString("hex")}`);
}
writeFileSync(".env.local", isi);
console.log("Berkas .env.local siap. Buka dan isi baris yang masih kosong.");
