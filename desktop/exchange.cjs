"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const {
  fail,
  passwordPolicy,
  backupKey,
  encrypt,
  decrypt,
} = require("./security.cjs");
const { readEvidence, sha } = require("./files.cjs");
const { modules } = require("./schema.cjs");
const limit = 180 * 1024 * 1024,
  header = Buffer.from("MRICASE1");
function related(store, user, r) {
  const all = [r];
  if (r.kind === "incidentes") {
    if (r.eventoId) all.push(store.get(user, "eventos", r.eventoId));
    for (const kind of ["timeline", "actividades", "escalamientos"]) {
      const list = store.list(user, kind, { parentId: r.id });
      list.sort((a, b) =>
        (
          a.fechaAcontecimiento ||
          a.fechaEscalamiento ||
          a.fechaCompromiso ||
          a.createdAt
        ).localeCompare(
          b.fechaAcontecimiento ||
            b.fechaEscalamiento ||
            b.fechaCompromiso ||
            b.createdAt,
        ),
      );
      all.push(...list);
    }
  }
  return all;
}
function complete(store, user, r, display, date) {
  const sections = [],
    attachments = [];
  for (const item of related(store, user, r)) {
    const model = modules[item.kind];
    const values = model.fields
      .filter(
        (f) =>
          f.key !== "categoriaOtra" &&
          item[f.key] !== "" &&
          item[f.key] != null,
      )
      .map((f) => [
        f.label,
        f.key === "categoria" && item.categoria === "Otro" && item.categoriaOtra
          ? item.categoriaOtra
          : display(store, f, item[f.key]),
      ]);
    sections.push({
      title: model.label + " · " + item.code,
      columns: ["Campo", "Detalle"],
      rows: [
        ...values,
        ...(item.respuesta ? [["Comunicaciones", item.respuesta]] : []),
        ["Registrado por", store.user(item.author)?.name || "Sistema"],
        ["Registro", date(item.createdAt)],
        ["Actualización", date(item.updatedAt)],
      ],
    });
    if (item.activosVinculados?.length)
      sections.push({
        title: "Activos relacionados",
        columns: ["Activo", "Seguimiento"],
        rows: item.activosVinculados.map((a) => [
          [a.nombre, a.identificador].filter(Boolean).join(" · "),
          [a.estado, a.comentario].filter(Boolean).join(" · "),
        ]),
      });
    if (item.seguimiento?.length)
      sections.push({
        title: "Historial de seguimiento",
        columns: ["Fecha y autor", "Estado y comentario"],
        rows: item.seguimiento.map((h) => [
          date(h.fecha) + " · " + store.user(h.autor).name,
          [h.estado, h.tipo, h.contacto, h.comentario, ...h.cambios]
            .filter(Boolean)
            .join("\n"),
        ]),
      });
    for (const e of store.evidenceList(user, item.id)) {
      const { bytes } = readEvidence(store, user, e.id);
      const caption = [item.code, e.proofType, e.label || e.name]
        .filter(Boolean)
        .join(" · ");
      sections.push({
        title: "Evidencia · " + caption,
        columns: ["Propiedad", "Valor"],
        rows: [
          ["Archivo original", e.name],
          ["Tipo de prueba", e.proofType || e.type],
          ["Descripción", e.description || "Sin descripción"],
          [
            "Incorporación",
            date(e.createdAt) + " · " + store.user(e.author).name,
          ],
          ["Tipo y tamaño", e.type + " · " + e.size + " bytes"],
          ["Identificador", e.id],
          ["SHA-256", e.sha256],
        ],
      });
      attachments.push({
        name: e.name,
        caption,
        hash: e.sha256,
        id: e.id,
        size: e.size,
      });
    }
  }
  return { title: r.code + " · " + r.titulo, sections, attachments };
}
async function share(store, user, arg, win, current) {
  const { dialog } = require("electron"),
    reports = require("./reports.cjs");
  store.authorize(user, "incidentes", true);
  passwordPolicy(arg.password);
  if (!Object.hasOwn(modules, arg.kind) || arg.kind === "catalogos")
    fail(400, "Seleccione un registro operativo.");
  const report = reports.reportData(store, user, {
    kind: arg.kind,
    id: arg.id,
    format: "pdf",
  });
  const record = store.get(user, arg.kind, arg.id);
  if (report.attachments.reduce((n, a) => n + a.size, 0) > 125 * 1024 * 1024)
    fail(413, "Las pruebas superan 125 MB por expediente.");
  const chosen = await dialog.showOpenDialog(win, {
    title: "Seleccione dónde crear la carpeta cifrada del expediente",
    properties: ["openDirectory", "createDirectory"],
  });
  if (chosen.canceled) return { canceled: true };
  if (current().id !== user.id) fail(401, "Vuelva a iniciar sesión.");
  const root = fs.realpathSync(chosen.filePaths[0]);
  if (
    (root + path.sep)
      .toLowerCase()
      .startsWith((store.dir + path.sep).toLowerCase())
  )
    fail(400, "Seleccione una carpeta fuera de los datos activos.");
  for (const a of report.attachments) {
    a.content = readEvidence(store, user, a.id).bytes.toString("base64");
    delete a.id;
  }
  report.created = new Date().toISOString();
  const salt = crypto.randomBytes(16),
    key = await backupKey(arg.password, salt),
    raw = Buffer.from(JSON.stringify(report));
  if (raw.length > limit - 52)
    fail(413, "El expediente supera el límite de transferencia.");
  const dir = path.join(root, "MRI-" + record.code + "-" + Date.now());
  fs.mkdirSync(dir);
  fs.writeFileSync(
    path.join(dir, "Registro.mri"),
    Buffer.concat([header, salt, encrypt(key, raw, "MRI-CASE-v1")]),
    { flag: "wx" },
  );
  fs.writeFileSync(
    path.join(dir, "LEEME.txt"),
    "Registro MRI 2.1 | Copia de consulta. Guarde esta carpeta en su equipo. Inicie Registro MRI con su cuenta local. En Reportes elija Abrir carpeta recibida e indique la contraseña de intercambio entregada por separado. No use Restaurar respaldo.",
  );
  store.audit(user, "EXPEDIENTE_COMPARTIDO", arg.kind, arg.id, {
    archivos: report.attachments.length,
  });
  return { dir };
}
async function read(dir, password) {
  const file = path.join(dir, "Registro.mri");
  if (!fs.existsSync(file))
    fail(400, "Seleccione la carpeta que contiene Registro.mri.");
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.size > limit || st.size < 52)
    fail(422, "Archivo de intercambio inválido.");
  const data = fs.readFileSync(file);
  if (!data.subarray(0, 8).equals(header)) fail(422, "Formato incompatible.");
  const key = await backupKey(password, data.subarray(8, 24));
  try {
    const obj = JSON.parse(
      decrypt(key, data.subarray(24), "MRI-CASE-v1").toString(),
    );
    if (
      typeof obj.title !== "string" ||
      !Array.isArray(obj.sections) ||
      !Array.isArray(obj.attachments)
    )
      throw Error();
    for (const s of obj.sections)
      if (
        typeof s.title !== "string" ||
        !Array.isArray(s.columns) ||
        !Array.isArray(s.rows) ||
        s.rows.some(
          (r) =>
            !Array.isArray(r) ||
            r.length !== 2 ||
            r.some((v) => typeof v !== "string"),
        )
      )
        throw Error();
    for (const a of obj.attachments) {
      if (
        typeof a.name !== "string" ||
        !/^([^\\/:*?"<>|\x00-\x1f]+)\.(pdf|txt|log|csv|json|png|jpe?g|webp|docx|xlsx|pptx|pcapng|pcap|zip)$/i.test(
          a.name,
        ) ||
        typeof a.content !== "string" ||
        sha(Buffer.from(a.content, "base64")) !== a.hash
      )
        throw Error();
    }
    return obj;
  } catch {
    fail(422, "Contraseña incorrecta o expediente dañado.");
  }
}
let received = null;
function clear() {
  received = null;
}
async function view(store, user, action, arg, win, current) {
  const { dialog } = require("electron");
  if (action === "closeCase") {
    clear();
    return true;
  }
  if (action === "openCase") {
    const chosen = await dialog.showOpenDialog(win, {
      title: "Carpeta que contiene Registro.mri",
      properties: ["openDirectory"],
    });
    if (chosen.canceled) return { canceled: true };
    const data = await read(chosen.filePaths[0], arg.password);
    if (current().id !== user.id) fail(401, "Sesión vencida.");
    received = { user: user.id, data };
    store.audit(user, "CONSULTA_EXPEDIENTE");
    return {
      ...data,
      attachments: data.attachments.map(({ name, caption, hash }) => ({
        name,
        caption,
        hash,
      })),
    };
  }
  if (received?.user !== user.id) fail(403, "Abra nuevamente el expediente.");
  const data = received.data,
    a = action === "saveProof" ? data.attachments[arg.index] : null;
  if (action === "saveProof" && !a?.content) fail(404, "Adjunto inexistente.");
  const choice = await dialog.showSaveDialog(win, {
    defaultPath: a ? a.name : "Expediente-MRI.pdf",
    title: "Guardar copia sin cifrar",
  });
  if (choice.canceled) return { canceled: true };
  if (current().id !== user.id) fail(401, "Sesión vencida.");
  if (
    path.extname(choice.filePath).toLowerCase() !==
    (a ? path.extname(a.name).toLowerCase() : ".pdf")
  )
    fail(400, "Mantenga la extensión original.");
  fs.writeFileSync(
    choice.filePath,
    a
      ? Buffer.from(a.content, "base64")
      : await require("./reports.cjs").pdf(data, {}),
  );
  store.audit(user, "EXPORTACION_EXPEDIENTE");
  return { saved: true };
}
module.exports = { complete, share, read, clear, view };
