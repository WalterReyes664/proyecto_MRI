"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  zlib = require("node:zlib");
const { Store } = require("./store.cjs");
const {
  fail,
  encrypt,
  decrypt,
  backupKey,
  passwordPolicy,
} = require("./security.cjs");
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const extensions = new Set([
  ".pdf",
  ".txt",
  ".log",
  ".csv",
  ".json",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".docx",
  ".xlsx",
  ".pptx",
  ".pcap",
  ".pcapng",
  ".zip",
]);
function evidencePath(store, id) {
  if (!uuid.test(id)) fail(400, "Identificador de evidencia inválido.");
  return path.join(store.dir, "evidence", id + ".bin");
}
function addEvidence(
  store,
  user,
  recordId,
  file,
  description = "",
  info = {},
  batch = null,
) {
  store.authorize(user, "evidencias", true);
  const row = store.db
    .prepare("SELECT kind FROM records WHERE id=? AND deleted=0")
    .get(recordId);
  if (!row) fail(404, "Registro inexistente.");
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 25 * 1024 * 1024)
    fail(400, "Seleccione un archivo regular de hasta 25 MB.");
  const extension = path.extname(file).toLowerCase();
  if (!extensions.has(extension))
    fail(
      400,
      "Extensión no permitida. Use documentos, imágenes, texto, capturas PCAP o ZIP.",
    );
  if (typeof description !== "string" || description.length > 2000)
    fail(400, "Descripción demasiado extensa.");
  const label = String(info.label || "").trim(),
    proofType = String(info.proofType || "").trim();
  if (label.length > 120 || proofType.length > 80)
    fail(400, "Nombre o tipo de prueba demasiado largo.");
  const bytes = fs.readFileSync(file);
  if (info.digest && sha(bytes) !== info.digest)
    fail(409, "El archivo cambió desde la selección. Vuelva a adjuntarlo.");
  const id = crypto.randomUUID(),
    meta = {
      name: path.basename(file),
      label,
      proofType,
      size: bytes.length,
      type: extension.slice(1).toUpperCase(),
      sha256: sha(bytes),
      description,
    };
  fs.mkdirSync(path.join(store.dir, "evidence"), { recursive: true });
  const target = evidencePath(store, id);
  fs.writeFileSync(target, encrypt(store.key, bytes, "evidence-file:" + id), {
    flag: "wx",
  });
  try {
    const persist = () => {
      store.db
        .prepare("INSERT INTO evidence VALUES(?,?,?,?,?)")
        .run(
          id,
          recordId,
          user.id,
          new Date().toISOString(),
          store.pack(meta, "evidence:" + id),
        );
      store.audit(user, "EVIDENCIA_INCORPORADA", row.kind, recordId, {
        evidenceId: id,
        ...meta,
      });
      const r = store.getRaw(row.kind, recordId);
      const incident =
        row.kind === "incidentes"
          ? r
          : r.parentId
            ? store.getRaw("incidentes", r.parentId)
            : null;
      if (incident)
        store.auto(
          user,
          incident,
          "Evidencia incorporada",
          meta.name + " · Registro " + r.code,
        );
    };
    if (batch) {
      persist();
      batch.push(target);
    } else store.tx(persist);
  } catch (e) {
    fs.unlinkSync(target);
    throw e;
  }
  return { ...meta, id };
}
function readEvidence(store, user, id) {
  store.authorize(user, "evidencias");
  const r = store.db.prepare("SELECT * FROM evidence WHERE id=?").get(id);
  if (!r) fail(404, "Evidencia inexistente.");
  const meta = store.unpack(r.meta, "evidence:" + id),
    bytes = decrypt(
      store.key,
      fs.readFileSync(evidencePath(store, id)),
      "evidence-file:" + id,
    );
  if (sha(bytes) !== meta.sha256)
    fail(422, "La evidencia no coincide con el hash registrado.");
  return { meta, bytes, recordId: r.record_id };
}
async function createBackup(store, password, destination, user) {
  passwordPolicy(password);
  const temp = path.join(
    store.dir,
    "snapshot-" + crypto.randomUUID() + ".sqlite",
  );
  try {
    store.db.prepare("VACUUM INTO ?").run(temp);
    const files = {};
    const evidence = store.db.prepare("SELECT id FROM evidence").all();
    for (const { id } of evidence) {
      files[id] = fs.readFileSync(evidencePath(store, id)).toString("base64");
    }
    const snapshot = fs.readFileSync(temp);
    const bundle = {
      format: 2,
      created: new Date().toISOString(),
      key: store.key.toString("base64"),
      database: snapshot.toString("base64"),
      databaseHash: sha(snapshot),
      evidence: files,
    };
    const payload = Buffer.from(JSON.stringify(bundle));
    if (payload.length > 512 * 1024 * 1024)
      fail(
        413,
        "El respaldo supera 512 MB. Reduzca evidencias o solicite soporte para este volumen.",
      );
    const salt = crypto.randomBytes(16),
      key = await backupKey(password, salt);
    const output = Buffer.concat([
      Buffer.from("MRIBAK02"),
      salt,
      encrypt(key, zlib.gzipSync(payload), "MRI-backup-v2"),
    ]);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const partial = destination + "." + crypto.randomUUID() + ".tmp";
    try {
      fs.writeFileSync(partial, output, { flag: "wx" });
      fs.renameSync(partial, destination);
    } finally {
      if (fs.existsSync(partial)) fs.unlinkSync(partial);
    }
    store.setSetting("lastBackup", new Date().toISOString());
    store.audit(user, "RESPALDO_CREADO", "respaldos", "", {
      filename: path.basename(destination),
      bytes: output.length,
    });
    return { bytes: output.length };
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}
async function unpackBackup(file, password) {
  const stat = fs.statSync(file);
  if (stat.size > 512 * 1024 * 1024) fail(413, "Respaldo demasiado grande.");
  const bytes = fs.readFileSync(file);
  if (bytes.subarray(0, 8).toString() !== "MRIBAK02")
    fail(400, "No es un respaldo compatible de Registro MRI v2.");
  const key = await backupKey(password, bytes.subarray(8, 24));
  let b;
  try {
    b = JSON.parse(
      zlib
        .gunzipSync(decrypt(key, bytes.subarray(24), "MRI-backup-v2"), {
          maxOutputLength: 512 * 1024 * 1024,
        })
        .toString(),
    );
  } catch {
    fail(
      422,
      "No se pudo abrir el respaldo. Verifique la contraseña y la integridad del archivo.",
    );
  }
  if (
    b.format !== 2 ||
    typeof b.database !== "string" ||
    typeof b.key !== "string" ||
    !b.evidence ||
    typeof b.evidence !== "object"
  )
    fail(422, "Formato de respaldo inválido.");
  b.key = Buffer.from(b.key, "base64");
  b.database = Buffer.from(b.database, "base64");
  if (b.key.length !== 32 || sha(b.database) !== b.databaseHash)
    fail(422, "Respaldo incompleto.");
  return b;
}
async function restoreBackup(
  store,
  file,
  password,
  sealKey,
  preventiveDir,
  user,
) {
  const b = await unpackBackup(file, password),
    parent = path.dirname(store.dir),
    stage = path.join(parent, "restore-" + crypto.randomUUID()),
    previous = path.join(parent, "previous-" + crypto.randomUUID());
  fs.mkdirSync(path.join(stage, "evidence"), { recursive: true });
  let check,
    closed = false,
    moved = false;
  try {
    fs.writeFileSync(path.join(stage, "mri.sqlite"), b.database);
    for (const [id, base64] of Object.entries(b.evidence)) {
      if (!uuid.test(id) || typeof base64 !== "string")
        fail(422, "Evidencia inválida en respaldo.");
      fs.writeFileSync(
        path.join(stage, "evidence", id + ".bin"),
        Buffer.from(base64, "base64"),
      );
    }
    check = new Store(stage, b.key);
    if (
      check.db.prepare("PRAGMA integrity_check").get().integrity_check !==
        "ok" ||
      check.db.prepare("PRAGMA foreign_key_check").all().length
    )
      fail(422, "La base de datos del respaldo no supera la validación.");
    if (!check.initialized()) fail(422, "El respaldo no contiene usuarios.");
    for (const r of check.db.prepare("SELECT * FROM records").all())
      check.view(r);
    for (const e of check.db.prepare("SELECT * FROM evidence").all()) {
      const m = check.unpack(e.meta, "evidence:" + e.id),
        raw = decrypt(
          b.key,
          fs.readFileSync(evidencePath(check, e.id)),
          "evidence-file:" + e.id,
        );
      if (sha(raw) !== m.sha256) fail(422, "Evidencia incompleta en respaldo.");
    }
    check.users();
    check.setSetting("backupEnabled", false);
    check.db.exec(
      "DELETE FROM settings WHERE key IN ('backupPassword','backupDirectory','lastAutoBackup')",
    );
    check.audit(null, "RESPALDO_RESTAURADO", "respaldos", "", {
      sourceDate: b.created,
    });
    check.close();
    check = null;
    fs.writeFileSync(path.join(stage, "key.bin"), sealKey(b.key));
    let preventive = null;
    if (store.initialized()) {
      preventive = path.join(
        preventiveDir,
        "MRI-preventivo-" +
          new Date().toISOString().replace(/[:.]/g, "-") +
          ".mribak",
      );
      await createBackup(store, password, preventive, user);
    }
    store.close();
    closed = true;
    fs.renameSync(store.dir, previous);
    moved = true;
    try {
      fs.renameSync(stage, store.dir);
    } catch (e) {
      fs.renameSync(previous, store.dir);
      moved = false;
      throw e;
    }
    return { store: new Store(store.dir, b.key), preventive, previous };
  } catch (e) {
    if (check) check.close();
    if (closed && !moved) e.reopen = true;
    throw e;
  } finally {
    if (fs.existsSync(stage))
      fs.rmSync(stage, { recursive: true, force: true });
  }
}
module.exports = {
  addEvidence,
  readEvidence,
  createBackup,
  unpackBackup,
  restoreBackup,
  sha,
};
