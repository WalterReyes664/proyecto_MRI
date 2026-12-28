const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  crypto = require("crypto"),
  { Store } = require("../store.cjs"),
  files = require("../files.cjs"),
  { modules } = require("../schema.cjs");
test("Ciclo local, permisos, integridad, recuperación y traslado", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mri-local-")),
    key = crypto.randomBytes(32),
    secret = crypto.randomUUID(),
    pwd = crypto.randomUUID(),
    dir = path.join(root, "data");
  let db = new Store(dir, key);
  t.after(() => db.close());
  await assert.rejects(db.setup(secret, " ", ""));
  const { recovery } = await db.setup(
    secret,
    "admin.prueba",
    "Cuenta de prueba",
  );
  const admin = await db.login("admin.prueba", secret);
  db.db.prepare("DELETE FROM settings WHERE key='recoveryOwner'").run();
  assert.equal(db.recoveryOwner(), admin.id);
  await db.saveUser(admin, { ...admin, username: "cuenta.local" });
  await assert.rejects(db.login("admin.prueba", secret));
  await assert.rejects(db.setup(secret, "otro.usuario", ""));
  const u = await db.login("cuenta.local", secret);
  assert.equal(db.dashboard(u).metrics.deteccion.hours, null);
  const data = {
    titulo: "Caso de prueba",
    descripcion: "Ficticio",
    responsable: u.id,
    severidad: "ALTA",
    prioridad: "Media",
    categoria: "Malware",
    estado: "RECIBIDO",
    origen: "Interno",
    zonaHoraria: "America/Santiago",
    fechaDeteccion: "2026-07-02T12:15",
    fechaOcurrencia: "2026-07-02T11:15",
  };
  const op = crypto.randomUUID(),
    e = db.save(u, "eventos", data, op);
  assert.equal(e.id, db.save(u, "eventos", data, op).id);
  const i = db.convert(u, e.id);
  assert.equal(db.convert(u, e.id).id, i.id);
  assert.equal(db.all("timeline").length, 1);
  assert.equal(db.dashboard(u).metrics.deteccion.hours, 1);
  for (const [kind, m] of Object.entries(modules)) {
    if (["incidentes", "eventos"].includes(kind)) continue;
    const r = {};
    for (const f of m.fields)
      if (f.required)
        r[f.key] =
          f.options[0] ||
          {
            incident: i.id,
            contact: db.all("contactos")[0]?.id,
            user: u.id,
            date: "2026-07-01",
            "datetime-local": "2026-07-01T12:00",
          }[f.type] ||
          "Ejemplo";
    const saved = db.save(u, kind, r, crypto.randomUUID());
    assert.ok(saved.code);
    assert.throws(() => db.save(u, kind, { ...saved, rev: 0 }));
  }
  for (const kind of ["tecnologias", "superficie"]) {
    const original = db.all(kind)[0];
    assert.equal(original.estado, "Pendiente");
    const review = db.save(u, kind, {
      ...original,
      estado: "En revisión",
      notaSeguimiento: "Equipo avisado",
      activosVinculados: [
        {
          nombre: "Equipo local",
          identificador: "PC-01",
          estado: "En curso",
          comentario: "Cambio programado",
        },
      ],
    });
    assert.equal(db.list(u, kind, { scope: "sinResolver" }).length, 1);
    assert.throws(
      () => db.save(u, kind, { ...review, estado: "Solucionada" }),
      /activos abiertos/,
    );
    const closed = db.save(u, kind, {
      ...review,
      estado: "Solucionada",
      activosVinculados: [
        { ...review.activosVinculados[0], estado: "Solucionada" },
      ],
      notaSeguimiento: "Validado",
    });
    assert.equal(closed.seguimiento.at(-2).comentario, "Equipo avisado");
    assert.equal(db.dashboard(u).alertas.find((a) => a.kind === kind).count, 0);
    const reopened = db.save(u, kind, { ...closed, estado: "En curso" });
    assert.equal(db.dashboard(u).alertas.find((a) => a.kind === kind).count, 1);
    assert.equal(reopened.seguimiento.at(-1).autor, u.id);
  }
  const manual = db.save(
    u,
    "incidentes",
    { ...data, estado: "ABIERTO" },
    crypto.randomUUID(),
  );
  const modified = db.save(u, "incidentes", {
    ...manual,
    titulo: "Cambio verificado",
  });
  assert.equal(
    db.list(u, "incidentes", { search: "Cambio verificado", severidad: "ALTA" })
      .length,
    1,
  );
  assert.equal(modified.rev, 2);
  assert.equal(db.db.prepare("PRAGMA user_version").get().user_version, 1);
  const tmp = crypto.randomUUID();
  await db.saveUser(u, {
    username: "consulta",
    name: "Prueba",
    active: true,
    role: "AUDITOR",
    password: tmp,
  });
  let a = await db.login("consulta", tmp);
  assert.throws(() => db.list(a, "incidentes"));
  await db.changePassword(a, tmp, pwd);
  a = await db.login("consulta", pwd);
  assert.throws(() => db.save(a, "eventos", data, crypto.randomUUID()));
  assert.equal(db.list(a, "incidentes").length, 2);
  const f = path.join(root, "archivo.txt");
  fs.writeFileSync(f, "Datos ficticios");
  const ev = files.addEvidence(db, u, i.id, f);
  assert.equal(
    files.readEvidence(db, u, ev.id).bytes.toString(),
    "Datos ficticios",
  );
  const bak = path.join(root, "respaldo.mribak");
  await files.createBackup(db, pwd, bak, u);
  await assert.rejects(files.unpackBackup(bak, secret));
  db.save(u, "eventos", data, crypto.randomUUID());
  const restored = await files.restoreBackup(
    db,
    bak,
    pwd,
    (k) => Buffer.from("simulación"),
    root,
    u,
  );
  db = restored.store;
  assert.ok(fs.existsSync(restored.preventive));
  assert.equal(db.all("eventos").length, 1);
  assert.equal(
    files.readEvidence(db, u, ev.id).bytes.toString(),
    "Datos ficticios",
  );
  await db.recover(recovery, pwd);
  await assert.rejects(db.recover(recovery, secret));
  await db.login("cuenta.local", pwd);
  assert.ok(
    !JSON.stringify(db.auditList(await db.login("cuenta.local", pwd))).includes(
      pwd,
    ),
  );
  for (let n = 0; n < 5; n++)
    await assert.rejects(db.login("consulta", secret));
  await assert.rejects(db.login("consulta", pwd), { status: 429 });
});
