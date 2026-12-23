const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto"),
  { spawnSync } = require("child_process");
const root = path.resolve(__dirname, "..");
process.chdir(root);
const run = spawnSync(
  process.execPath,
  [
    "node_modules/electron-builder/cli.js",
    "--win",
    "nsis",
    "portable",
    "--x64",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PATH: path.dirname(process.execPath) + ";" + process.env.PATH,
    },
  },
);
if (run.status !== 0) process.exit(1);
const sums = ["RegistroMRI-Portable.exe", "RegistroMRI-Setup.exe"].map(
  (name) => {
    fs.copyFileSync("release/" + name, name);
    return (
      crypto.createHash("sha256").update(fs.readFileSync(name)).digest("hex") +
      "  " +
      name
    );
  },
);
fs.writeFileSync("SHA256SUMS.txt", sums.join("\n") + "\n");
console.log(sums);
