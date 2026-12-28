// Prepare the offline Windows installer for GitHub source archives.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

process.chdir(path.resolve(__dirname, ".."));
const setup = fs.readFileSync("RegistroMRI-Setup.exe");
const hash = crypto.createHash("sha256").update(setup).digest("hex");
if (!fs.readFileSync("SHA256SUMS.txt", "utf8").split(/\r?\n/).includes(hash + "  RegistroMRI-Setup.exe"))
  throw new Error("Compruebe SHA256SUMS.txt antes de generar el instalador.");

const chunk = 40 * 1024 * 1024;
const count = Math.ceil(setup.length / chunk);
const source = fs.readFileSync("scripts/Instalador.cs", "utf8")
  .replace("VERSION_MRI", require("../package.json").version)
  .replace("PART_COUNT", String(count))
  .replace("EXPECTED_HASH", hash.toUpperCase());

fs.mkdirSync("release", { recursive: true });
fs.writeFileSync(path.resolve("release","Instalador.cs"), source);
const exe = "Instalar Registro MRI.exe";
const compiler = path.join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
execFileSync(compiler, [
  "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/codepage:65001",
  "/win32icon:" + path.resolve("build","icon.ico"), "/out:" + exe, path.resolve("release","Instalador.cs"),
], { stdio: "inherit" });

fs.mkdirSync("instalacion", { recursive: true });
for (let i = 0; i < count; i++) {
  const name = "instalacion/RegistroMRI." + String(i + 1).padStart(3, "0");
  fs.writeFileSync(name, setup.subarray(i * chunk, (i + 1) * chunk));
}
execFileSync(path.resolve(exe), ["--verificar"]);
console.log("Instalador sin conexión verificado", hash);
