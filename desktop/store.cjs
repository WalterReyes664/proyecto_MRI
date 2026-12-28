"use strict";
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { modules } = require("./schema.cjs");
const {
  fail,
  encrypt,
  decrypt,
  passwordHash,
  passwordVerify,
} = require("./security.cjs");
const now = () => new Date().toISOString();
const tracked = (kind) => ["tecnologias", "superficie"].includes(kind);
const resolved = (status) => ["Mitigada", "Solucionada"].includes(status);
function followUp(data, old, input, user) {
  const clean = (v, max) => {
    if (typeof v !== "string" || v.length > max)
      fail(400, "Revise los datos de seguimiento.");
    return v.trim();
  };
  const comment = clean(input.notaSeguimiento ?? "", 2000);
  const assets = input.activosVinculados ?? old?.activosVinculados ?? [];
  if (!Array.isArray(assets) || assets.length > 100)
    fail(400, "Se admiten hasta 100 activos por registro.");
  const seen = new Set();
  data.activosVinculados = assets.map((a) => {
    const nombre = clean(a.nombre, 160),
      identificador = clean(a.identificador ?? "", 200),
      estado = clean(a.estado, 25),
      comentario = clean(a.comentario ?? "", 500);
    if (
      !nombre ||
      !["Pendiente", "En revisión", "En curso", "Solucionada"].includes(estado)
    )
      fail(400, "Cada activo debe tener nombre y estado.");
    const key = (identificador || nombre).toLowerCase();
    if (seen.has(key))
      fail(400, "Activo duplicado. Revise los identificadores.");
    seen.add(key);
    return { nombre, identificador, estado, comentario };
  });
  if (
    resolved(data.estado) &&
    data.activosVinculados.some((a) => !resolved(a.estado))
  )
    fail(
      400,
      "Quedan activos abiertos. Actualice sus estados antes de cerrar el hallazgo.",
    );
  const previous = old?.activosVinculados || [];
  const delta = data.activosVinculados
    .filter(
      (a) => !previous.some((b) => JSON.stringify(a) === JSON.stringify(b)),
    )
    .map(
      (a) =>
        a.nombre +
        " " +
        a.identificador +
        " · " +
        a.estado +
        (a.comentario ? " · " + a.comentario : ""),
    );
  for (const a of previous)
    if (
      !data.activosVinculados.some(
        (b) => (b.identificador || b.nombre) === (a.identificador || a.nombre),
      )
    )
      delta.push("Desvinculado · " + a.nombre + " " + a.identificador);
  data.seguimiento = [...(old?.seguimiento || [])];
  const tipo = clean(input.tipoMovimiento || "Actualización", 40);
  if (
    ![
      "Actualización",
      "Solicitud enviada",
      "Recordatorio",
      "Respuesta recibida",
      "Validación técnica",
    ].includes(tipo)
  )
    fail(400, "Tipo de movimiento inválido.");
  const contacto = clean(input.interlocutor || "", 140);
  if (tipo !== "Actualización" && !comment)
    fail(400, "Describa el movimiento de seguimiento.");
  const fecha = now();
  data.respuesta =
    tipo === "Respuesta recibida"
      ? "Respuesta recibida"
      : ["Solicitud enviada", "Recordatorio"].includes(tipo)
        ? "Esperando respuesta"
        : old?.respuesta || "Sin solicitud";
  data.desdeRespuesta =
    tipo === "Solicitud enviada" ||
    (tipo === "Recordatorio" && old?.respuesta !== "Esperando respuesta") ||
    tipo === "Respuesta recibida"
      ? fecha
      : old?.desdeRespuesta || "";
  data.fechaSolucion = resolved(data.estado) ? old?.fechaSolucion || fecha : "";
  data.reapertura =
    old && resolved(old.estado) && !resolved(data.estado)
      ? fecha
      : old?.reapertura || "";
  if ((old?.proximaRevision || "") !== data.proximaRevision)
    delta.push(
      "Próxima revisión · " +
        (data.proximaRevision?.split("-").reverse().join("/") ||
          "Sin programar"),
    );
  if (comment || contacto || old?.estado !== data.estado || delta.length)
    data.seguimiento.push({
      fecha,
      autor: user.id,
      estado: data.estado,
      comentario: comment,
      cambios: delta,
      tipo,
      contacto,
    });
  if (JSON.stringify(data).length > 240000)
    fail(413, "El seguimiento supera el límite del registro.");
}
class Store {
  constructor(dir, key) {
    this.dir = dir;
    this.key = key;
    fs.mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(path.join(dir, "mri.sqlite"));
    this.db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;",
    );
    this.migrate();
  }
  migrate() {
    const v = this.db.prepare("PRAGMA user_version").get().user_version;
    if (v > 1) fail(409, "Esta base pertenece a una versión más reciente.");
    if (v === 0)
      this.tx(() => {
        this.db.exec(`
 CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE COLLATE NOCASE,name BLOB NOT NULL,hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('ADMIN','ANALISTA','AUDITOR')),active INTEGER NOT NULL DEFAULT 1,must_change INTEGER NOT NULL DEFAULT 0,failed INTEGER NOT NULL DEFAULT 0,locked_until INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE records(id TEXT PRIMARY KEY,kind TEXT NOT NULL,code TEXT UNIQUE NOT NULL,data BLOB NOT NULL,parent_id TEXT REFERENCES records(id) ON DELETE RESTRICT,source_event TEXT UNIQUE REFERENCES records(id) ON DELETE RESTRICT,author TEXT NOT NULL REFERENCES users(id),created TEXT NOT NULL,updated TEXT NOT NULL,rev INTEGER NOT NULL DEFAULT 1,deleted INTEGER NOT NULL DEFAULT 0,operation_key TEXT UNIQUE);
 CREATE INDEX record_kind ON records(kind,deleted,updated);CREATE INDEX record_parent ON records(parent_id);CREATE INDEX record_author ON records(author);
 CREATE TABLE counters(kind TEXT NOT NULL,year INTEGER NOT NULL,value INTEGER NOT NULL,PRIMARY KEY(kind,year));
 CREATE TABLE audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at TEXT NOT NULL,user_id TEXT REFERENCES users(id),action TEXT NOT NULL,kind TEXT,record_id TEXT,data BLOB NOT NULL);CREATE INDEX audit_time ON audit(at);
 CREATE TABLE evidence(id TEXT PRIMARY KEY,record_id TEXT NOT NULL REFERENCES records(id),author TEXT NOT NULL REFERENCES users(id),created TEXT NOT NULL,meta BLOB NOT NULL);CREATE INDEX evidence_record ON evidence(record_id);
 CREATE TABLE settings(key TEXT PRIMARY KEY,value BLOB NOT NULL);
 CREATE TABLE migrations(version INTEGER PRIMARY KEY,applied TEXT NOT NULL);INSERT INTO migrations VALUES(1,datetime('now'));PRAGMA user_version=1;
 `);
      });
  }
  tx(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  pack(v, id) {
    return encrypt(this.key, Buffer.from(JSON.stringify(v)), id);
  }
  unpack(v, id) {
    return JSON.parse(decrypt(this.key, v, id).toString());
  }
  setting(k, fallback) {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key=?")
      .get(k);
    return row ? this.unpack(row.value, "setting:" + k) : fallback;
  }
  setSetting(k, v) {
    this.db
      .prepare(
        "INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(k, this.pack(v, "setting:" + k));
  }
  audit(user, action, kind = "", id = "", data = {}) {
    this.db
      .prepare(
        "INSERT INTO audit(at,user_id,action,kind,record_id,data) VALUES(?,?,?,?,?,?)",
      )
      .run(now(), user?.id || null, action, kind, id, this.pack(data, "audit"));
  }
  users() {
    return this.db
      .prepare("SELECT * FROM users ORDER BY username")
      .all()
      .map((u) => this.publicUser(u));
  }
  publicUser(u) {
    return {
      id: u.id,
      username: u.username,
      name: this.unpack(u.name, "user:" + u.id),
      role: u.role,
      active: !!u.active,
      mustChange: !!u.must_change,
      version: u.version,
    };
  }
  user(id) {
    const u = this.db.prepare("SELECT * FROM users WHERE id=?").get(id);
    return u ? this.publicUser(u) : null;
  }
  initialized() {
    return !!this.db.prepare("SELECT id FROM users LIMIT 1").get();
  }
  recoveryOwner() {
    const id =
      this.setting("recoveryOwner", null) ||
      this.db
        .prepare(
          "SELECT user_id FROM audit WHERE action='CONFIGURACION_INICIAL' ORDER BY id LIMIT 1",
        )
        .get()?.user_id;
    if (!id || this.user(id)?.role !== "ADMIN")
      fail(409, "No se encontró al administrador de recuperación.");
    return id;
  }
  async setup(password, username, name) {
    if (
      typeof username !== "string" ||
      !/^[a-zA-Z0-9._-]{3,80}$/.test(username.trim())
    )
      fail(
        400,
        "El usuario debe tener de 3 a 80 caracteres. Use letras sin tilde, números, punto, guion o guion bajo.",
      );
    username = username.trim();
    if (typeof name !== "string" || name.trim().length > 200)
      fail(400, "Nombre para mostrar inválido.");
    name = name.trim() || username;

    if (this.initialized())
      fail(409, "La configuración inicial ya fue completada.");
    const hash = await passwordHash(password),
      id = crypto.randomUUID(),
      recovery = crypto.randomBytes(24).toString("base64url");
    this.tx(() => {
      if (this.initialized()) fail(409, "Ya existe administrador.");
      this.db
        .prepare(
          "INSERT INTO users(id,username,name,hash,role) VALUES(?,?,?,?,?)",
        )
        .run(id, username, this.pack(name, "user:" + id), hash, "ADMIN");
      this.setSetting(
        "recoveryHash",
        crypto.createHash("sha256").update(recovery).digest("hex"),
      );
      this.setSetting("recoveryOwner", id);
      this.audit({ id }, "CONFIGURACION_INICIAL");
    });
    return { recovery };
  }
  async login(username, password) {
    if (typeof username !== "string" || username.length > 100)
      fail(401, "Usuario o contraseña incorrectos.");
    const globalLock = this.setting("loginLock", 0);
    if (globalLock > Date.now())
      fail(429, "Demasiados intentos. Espere 15 minutos.");
    const u = this.db
      .prepare("SELECT * FROM users WHERE username=?")
      .get(username.trim());
    if (u?.locked_until > Date.now())
      fail(429, "Cuenta temporalmente bloqueada. Espere 15 minutos.");
    const fake =
      "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    const valid = await passwordVerify(password, u?.hash || fake);
    if (!u || !u.active || !valid) {
      this.tx(() => {
        if (u)
          this.db
            .prepare(
              "UPDATE users SET failed=failed+1,locked_until=CASE WHEN failed>=4 THEN ? ELSE locked_until END WHERE id=?",
            )
            .run(Date.now() + 15 * 60 * 1000, u.id);
        const attempts = this.setting("loginFailures", 0) + 1;
        this.setSetting("loginFailures", attempts);
        if (attempts >= 10)
          this.setSetting("loginLock", Date.now() + 15 * 60 * 1000);
        this.audit(u, "ACCESO_FALLIDO", "usuarios", "", {
          motivo: "Credenciales rechazadas",
        });
      });
      fail(401, "Usuario o contraseña incorrectos.");
    }
    this.tx(() => {
      this.db
        .prepare("UPDATE users SET failed=0,locked_until=0 WHERE id=?")
        .run(u.id);
      this.setSetting("loginFailures", 0);
      this.setSetting("loginLock", 0);
      this.audit(u, "ACCESO_CORRECTO");
    });
    return this.publicUser(u);
  }
  async changePassword(user, current, next) {
    const row = this.db.prepare("SELECT * FROM users WHERE id=?").get(user.id);
    if (!(await passwordVerify(current, row.hash)))
      fail(400, "La contraseña actual no coincide.");
    const hash = await passwordHash(next);
    this.tx(() => {
      this.db
        .prepare(
          "UPDATE users SET hash=?,must_change=0,version=version+1 WHERE id=?",
        )
        .run(hash, user.id);
      this.audit(user, "CAMBIO_CONTRASENA");
    });
  }
  async recover(code, password) {
    const until = this.setting("recoveryLock", 0);
    if (until > Date.now()) fail(429, "Recuperación bloqueada temporalmente.");
    const expected = String(this.setting("recoveryHash", ""));
    const actual = crypto
      .createHash("sha256")
      .update(String(code || ""))
      .digest("hex");
    if (
      !expected ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual))
    ) {
      const n = this.setting("recoveryFailures", 0) + 1;
      this.setSetting("recoveryFailures", n);
      if (n >= 5) this.setSetting("recoveryLock", Date.now() + 15 * 60 * 1000);
      this.audit(null, "RECUPERACION_FALLIDA");
      fail(401, "Código de recuperación incorrecto.");
    }
    const hash = await passwordHash(password),
      replacement = crypto.randomBytes(24).toString("base64url");
    this.tx(() => {
      this.db
        .prepare(
          "UPDATE users SET hash=?,active=1,failed=0,locked_until=0,must_change=0,version=version+1 WHERE id=?",
        )
        .run(hash, this.recoveryOwner());
      this.setSetting(
        "recoveryHash",
        crypto.createHash("sha256").update(replacement).digest("hex"),
      );
      this.setSetting("recoveryFailures", 0);
      this.setSetting("recoveryLock", 0);
      this.setSetting("loginFailures", 0);
      this.setSetting("loginLock", 0);
      this.audit(null, "RECUPERACION_ADMINISTRATIVA");
    });
    return { recovery: replacement };
  }
  authorize(user, kind, write = false) {
    const current = user && this.user(user.id);
    if (!current || !current.active || current.version !== user.version)
      fail(401, "La sesión terminó. Inicie sesión nuevamente.");
    if (current.mustChange)
      fail(403, "Debe cambiar su contraseña antes de continuar.");
    if (write && current.role === "AUDITOR")
      fail(403, "El rol Consulta / Auditor solo permite lectura.");
    if (
      ["usuarios", "configuracion", "catalogos", "respaldos"].includes(kind) &&
      current.role !== "ADMIN"
    )
      fail(403, "Esta operación requiere MRI / Administrador.");
    return current;
  }
  async saveUser(actor, input) {
    this.authorize(actor, "usuarios", true);
    if (
      !/^[a-zA-Z0-9._-]{3,80}$/.test(input.username || "") ||
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.length > 200 ||
      !["ADMIN", "ANALISTA", "AUDITOR"].includes(input.role)
    )
      fail(400, "Nombre, usuario o rol inválidos.");
    const old = input.id ? this.user(input.id) : null;
    if (input.id && !old) fail(404, "Usuario inexistente.");
    if (
      old &&
      old.id === this.recoveryOwner() &&
      (!input.active || input.role !== "ADMIN")
    )
      fail(
        400,
        "El administrador inicial debe permanecer activo para recuperación.",
      );
    if (old?.id === actor.id && (!input.active || input.role !== "ADMIN"))
      fail(400, "No puede desactivar ni reducir su propio acceso.");
    const duplicate = this.db
      .prepare("SELECT id FROM users WHERE username=?")
      .get(input.username);
    if (duplicate && duplicate.id !== old?.id)
      fail(409, "El nombre de usuario ya existe.");
    let hash;
    if (!old || input.password) hash = await passwordHash(input.password);
    const id = old?.id || crypto.randomUUID();
    this.tx(() => {
      if (old) {
        this.db
          .prepare(
            "UPDATE users SET username=?,name=?,role=?,active=?,version=version+1 WHERE id=?",
          )
          .run(
            input.username,
            this.pack(input.name.trim(), "user:" + id),
            input.role,
            input.active ? 1 : 0,
            id,
          );
        if (hash)
          this.db
            .prepare(
              "UPDATE users SET hash=?,must_change=1,failed=0,locked_until=0 WHERE id=?",
            )
            .run(hash, id);
      } else
        this.db
          .prepare(
            "INSERT INTO users(id,username,name,hash,role,active,must_change) VALUES(?,?,?,?,?,?,1)",
          )
          .run(
            id,
            input.username,
            this.pack(input.name.trim(), "user:" + id),
            hash,
            input.role,
            input.active ? 1 : 0,
          );
      this.audit(
        actor,
        old ? "USUARIO_ACTUALIZADO" : "USUARIO_CREADO",
        "usuarios",
        id,
        {
          anterior: old
            ? { username: old.username, role: old.role, active: old.active }
            : null,
          nuevo: {
            username: input.username,
            role: input.role,
            active: !!input.active,
          },
          passwordReset: !!hash,
        },
      );
    });
    return this.user(id);
  }
  view(row) {
    return {
      ...(tracked(row.kind)
        ? { estado: "Pendiente", activosVinculados: [], seguimiento: [] }
        : {}),
      ...this.unpack(row.data, "record:" + row.id),
      id: row.id,
      kind: row.kind,
      code: row.code,
      parentId: row.parent_id || "",
      eventoId: row.source_event || "",
      author: row.author,
      createdAt: row.created,
      updatedAt: row.updated,
      rev: row.rev,
      deleted: !!row.deleted,
    };
  }
  getRaw(kind, id) {
    const row = this.db
      .prepare("SELECT * FROM records WHERE id=? AND kind=? AND deleted=0")
      .get(id, kind);
    if (!row) fail(404, "Registro inexistente o archivado.");
    return this.view(row);
  }
  get(user, kind, id) {
    this.authorize(user, kind);
    return this.getRaw(kind, id);
  }
  all(kind) {
    return this.db
      .prepare(
        "SELECT * FROM records WHERE kind=? AND deleted=0 ORDER BY updated DESC",
      )
      .all(kind)
      .map((r) => this.view(r));
  }
  list(user, kind, filters = {}) {
    this.authorize(user, kind);
    if (!modules[kind]) fail(400, "Módulo inválido.");
    return this.filter(this.all(kind), filters);
  }
  filter(rows, f = {}) {
    return rows.filter((r) => {
      const stamp =
        r.fechaAcontecimiento ||
        r.fechaDeteccion ||
        r.fechaReporte ||
        r.createdAt;
      const date =
        stamp.length === 10
          ? stamp
          : require("luxon")
              .DateTime.fromISO(stamp, {
                zone: r.zonaHoraria || "America/Santiago",
              })
              .toISODate();
      return (
        (f.scope !== "esperando" ||
          (!resolved(r.estado) && r.respuesta === "Esperando respuesta")) &&
        (f.scope !== "sinResolver" || !resolved(r.estado)) &&
        (!f.scope || f.scope !== "open" || r.estado !== "CERRADO") &&
        (!f.scope ||
          f.scope !== "pending" ||
          !["Completado", "Cancelado"].includes(r.estado)) &&
        (!f.search ||
          JSON.stringify(r)
            .toLocaleLowerCase()
            .includes(String(f.search).toLocaleLowerCase())) &&
        [
          "pais",
          "unidad",
          "responsable",
          "severidad",
          "estado",
          "fase",
          "categoria",
          "tipo",
          "parentId",
        ].every((k) => !f[k] || r[k] === f[k]) &&
        (!f.from || date >= f.from) &&
        (!f.to || date <= f.to)
      );
    });
  }
  options(field, kind) {
    const custom = this.all("catalogos")
      .filter(
        (c) =>
          c.tipo === field.key && c.activo && (!c.modulo || c.modulo === kind),
      )
      .map((c) => c.titulo);
    return [...new Set([...(field.options || []), ...custom])];
  }
  validate(kind, input, old) {
    const schema = modules[kind];
    if (!schema || !input || typeof input !== "object" || Array.isArray(input))
      fail(400, "Formulario inválido.");
    const data = {};
    for (const field of schema.fields) {
      let v = input[field.key] ?? (field.type === "checkbox" ? false : "");
      if (field.type === "checkbox") {
        if (typeof v !== "boolean")
          fail(400, "Campo booleano inválido: " + field.label);
      } else {
        if (
          typeof v !== "string" ||
          v.length > (field.type === "textarea" ? 20000 : 2000)
        )
          fail(400, "Campo inválido: " + field.label);
        v = v.trim();
        if (field.required && !v) fail(400, "Falta " + field.label);
        if (v && ["select", "catalog"].includes(field.type)) {
          const options = this.options(field, kind);
          if (options.length && !options.includes(v) && old?.[field.key] !== v)
            fail(400, "Valor no permitido: " + field.label);
        }
        if (
          v &&
          field.type === "email" &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
        )
          fail(400, "Correo inválido.");
        if (v && ["date", "datetime-local"].includes(field.type)) {
          if (
            !require("luxon").DateTime.fromISO(v, { zone: "UTC" }).isValid ||
            (field.type === "date" && v.length !== 10)
          )
            fail(400, "Fecha inválida: " + field.label);
          if (
            field.type === "datetime-local" &&
            !/[zZ]|[+-]\d{2}:\d{2}$/.test(v)
          ) {
            const { DateTime } = require("luxon");
            const zone = input.zonaHoraria || "America/Santiago";
            const d = DateTime.fromISO(v, { zone });
            if (
              !d.isValid ||
              d.toFormat("yyyy-MM-dd'T'HH:mm") !== v.slice(0, 16)
            )
              fail(400, "Hora inexistente o zona horaria inválida.");
            if (d.getPossibleOffsets().length > 1)
              fail(
                400,
                "Hora ambigua por cambio de horario. Use UTC para este acontecimiento.",
              );
            v = d.toUTC().toISO();
          }
        }
        if (
          v &&
          field.type === "user" &&
          !this.user(v)?.active &&
          old?.[field.key] !== v
        )
          fail(400, "Seleccione un usuario activo.");
        if (v && field.type === "incident") this.getRaw("incidentes", v);
        if (v && field.type === "contact") this.getRaw("contactos", v);
      }
      data[field.key] = v;
    }
    if (["incidentes", "eventos"].includes(kind)) {
      if (data.categoria !== "Otro") data.categoriaOtra = "";
      else if (!data.categoriaOtra || data.categoriaOtra.length > 120)
        fail(400, "Especifique la categoría en 1 a 120 caracteres.");
    }
    if (data.titulo?.length > 255)
      fail(400, "El título admite hasta 255 caracteres.");
    if (
      kind === "eventos" &&
      data.estado === "DESCARTADO" &&
      !data.observaciones
    )
      fail(400, "Justifique el descarte en Observaciones.");
    if (
      kind === "incidentes" &&
      data.estado === "CERRADO" &&
      (!data.acciones || !data.causaRaiz || !data.lecciones)
    )
      fail(400, "Para cerrar, documente acciones, causa raíz y lecciones.");
    if (
      kind === "actividades" &&
      data.estado === "Completado" &&
      !data.fechaCumplimiento
    )
      data.fechaCumplimiento = now();
    if (
      ["eventos", "incidentes"].includes(kind) &&
      data.estado === "CERRADO" &&
      !data.fechaCierre
    )
      data.fechaCierre = now();
    if (old?.automatico) {
      data.automatico = true;
      fail(403, "Los hitos automáticos se conservan sin edición.");
    }
    if (
      data.fechaOcurrencia &&
      data.fechaDeteccion &&
      data.fechaDeteccion < data.fechaOcurrencia
    )
      fail(400, "Detección no puede preceder a ocurrencia.");
    for (const k of ["fechaContencion", "fechaRecuperacion", "fechaCierre"])
      if (data[k] && data.fechaDeteccion && data[k] < data.fechaDeteccion)
        fail(400, "Las fechas de respuesta no pueden preceder a detección.");
    if (JSON.stringify(data).length > 150000)
      fail(400, "Registro demasiado extenso.");
    return data;
  }
  code(kind) {
    const year = Number(
      new Intl.DateTimeFormat("en", {
        year: "numeric",
        timeZone: "America/Santiago",
      }).format(new Date()),
    );
    this.db
      .prepare(
        "INSERT INTO counters VALUES(?,?,1) ON CONFLICT(kind,year) DO UPDATE SET value=value+1",
      )
      .run(kind, year);
    const n = this.db
      .prepare("SELECT value FROM counters WHERE kind=? AND year=?")
      .get(kind, year).value;
    return `${modules[kind].prefix}-${year}-${String(n).padStart(4, "0")}`;
  }
  insert(user, kind, data, { source = null, key = null } = {}) {
    const id = crypto.randomUUID(),
      time = now();
    this.db
      .prepare(
        "INSERT INTO records(id,kind,code,data,parent_id,source_event,author,created,updated,operation_key) VALUES(?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        id,
        kind,
        this.code(kind),
        this.pack(data, "record:" + id),
        data.parentId || null,
        source,
        user.id,
        time,
        time,
        key,
      );
    return this.getRaw(kind, id);
  }
  auto(user, incident, title, description) {
    return this.insert(user, "timeline", {
      titulo: title,
      descripcion: description,
      parentId: incident.id,
      fechaAcontecimiento: now(),
      zonaHoraria: "America/Santiago",
      tipo: "Actualización de estado",
      fase: incident.estado === "CERRADO" ? "Cierre" : "Análisis",
      responsable: user.id,
      estado: "Completado",
      prioridad: "Media",
      automatico: true,
    });
  }
  save(user, kind, input, key, attach) {
    this.authorize(user, kind, true);
    const old = input.id ? this.getRaw(kind, input.id) : null;
    if (old && input.rev !== old.rev)
      fail(409, "Otro cambio fue guardado. Recargue antes de editar.");
    if (!old && (!key || !/^[\w-]{10,100}$/.test(key)))
      fail(400, "Falta identificador de operación.");
    if (!old) {
      const duplicate = this.db
        .prepare("SELECT * FROM records WHERE operation_key=?")
        .get(key);
      if (duplicate) {
        if (duplicate.kind !== kind || duplicate.author !== user.id)
          fail(409, "Operación duplicada.");
        return this.view(duplicate);
      }
    }
    if (
      kind === "eventos" &&
      input.estado === "CONVERTIDO" &&
      !old?.eventoConvertido
    )
      fail(400, "Use la acción Convertir a incidente.");
    const data = this.validate(kind, input, old);
    if (tracked(kind)) followUp(data, old, input, user);
    if (old?.eventoConvertido) {
      data.eventoConvertido = old.eventoConvertido;
      data.estado = "CONVERTIDO";
    }
    return this.tx(() => {
      let saved;
      if (old) {
        this.db
          .prepare(
            "UPDATE records SET data=?,parent_id=?,updated=?,rev=rev+1 WHERE id=?",
          )
          .run(
            this.pack(data, "record:" + old.id),
            data.parentId || null,
            now(),
            old.id,
          );
        saved = this.getRaw(kind, old.id);
      } else saved = this.insert(user, kind, data, { key });
      this.audit(user, old ? "MODIFICACION" : "CREACION", kind, saved.id, {
        anterior: old || null,
        nuevo: saved,
      });
      if (kind === "incidentes")
        this.auto(
          user,
          saved,
          old ? "Incidente actualizado" : "Incidente registrado",
          old
            ? "Campos modificados: " +
                Object.keys(data)
                  .filter((k) => data[k] !== old[k])
                  .join(", ")
            : saved.titulo,
        );
      if (["actividades", "escalamientos"].includes(kind) && saved.parentId)
        this.auto(
          user,
          this.getRaw("incidentes", saved.parentId),
          modules[kind].label + ": " + saved.titulo,
          "Estado: " + saved.estado,
        );
      if (attach) attach(saved);
      return saved;
    });
  }
  convert(user, id) {
    this.authorize(user, "incidentes", true);
    return this.tx(() => {
      const source = this.getRaw("eventos", id);
      const existing = this.db
        .prepare("SELECT * FROM records WHERE source_event=?")
        .get(id);
      if (existing) return this.view(existing);
      if (source.estado === "DESCARTADO")
        fail(400, "Un evento descartado debe reabrirse antes de convertirlo.");
      const data = {
        ...Object.fromEntries(
          modules.incidentes.fields.map((f) => [f.key, source[f.key] || ""]),
        ),
        titulo: source.titulo,
        descripcion: source.descripcion,
        estado: "ABIERTO",

        zonaHoraria: source.zonaHoraria || "America/Santiago",
      };
      const incident = this.insert(user, "incidentes", data, { source: id });
      const updated = {
        ...source,
        estado: "CONVERTIDO",
        eventoConvertido: incident.id,
      };
      this.db
        .prepare("UPDATE records SET data=?,rev=rev+1,updated=? WHERE id=?")
        .run(this.pack(updated, "record:" + id), now(), id);
      this.auto(
        user,
        incident,
        "Evento convertido: " + source.code,
        "Se conserva el evento original y su vínculo. Consulte sus evidencias en el evento relacionado.",
      );
      this.audit(user, "CONVERSION_EVENTO", "eventos", id, {
        incidente: incident.id,
        anterior: source,
        nuevo: updated,
      });
      return incident;
    });
  }
  archive(user, kind, id, rev) {
    this.authorize(user, kind, true);
    if (user.role !== "ADMIN") fail(403, "Solo MRI puede archivar.");
    const old = this.getRaw(kind, id);
    if (old.rev !== rev) fail(409, "Recargue el registro antes de archivar.");
    if (
      kind === "contactos" &&
      this.all("escalamientos").some((r) => r.contactoId === id)
    )
      fail(409, "El contacto tiene escalamientos asociados.");
    if (old.automatico) fail(403, "No se archivan hitos automáticos.");
    if (
      this.db
        .prepare(
          "SELECT id FROM records WHERE (parent_id=? OR source_event=?) AND deleted=0 LIMIT 1",
        )
        .get(id, id) ||
      old.eventoId ||
      old.eventoConvertido
    )
      fail(409, "El registro tiene relaciones activas; no puede archivarse.");
    this.tx(() => {
      this.db
        .prepare("UPDATE records SET deleted=1,rev=rev+1,updated=? WHERE id=?")
        .run(now(), id);
      this.audit(user, "ARCHIVADO", kind, id, { anterior: old });
    });
    return true;
  }
  auditList(user, filters = {}) {
    this.authorize(user, "auditoria");
    if (user.role === "ANALISTA")
      fail(403, "Auditoría disponible para MRI y Consulta / Auditor.");
    return this.db
      .prepare("SELECT * FROM audit ORDER BY id DESC LIMIT 5000")
      .all()
      .map((r) => ({ ...r, data: this.unpack(r.data, "audit") }))
      .filter(
        (r) =>
          (!filters.from || r.at.slice(0, 10) >= filters.from) &&
          (!filters.to || r.at.slice(0, 10) <= filters.to) &&
          (!filters.search ||
            JSON.stringify(r)
              .toLowerCase()
              .includes(filters.search.toLowerCase())),
      );
  }
  dashboard(user, filters = {}) {
    this.authorize(user, "dashboard");
    const incidents = this.filter(this.all("incidentes"), filters),
      events = this.filter(this.all("eventos"), filters),
      activities = this.filter(this.all("actividades"), filters);
    const durations = (start, end) => {
      const values = incidents
        .filter((r) => r[start] && r[end])
        .map((r) => (Date.parse(r[end]) - Date.parse(r[start])) / 3600000)
        .filter((v) => v >= 0);
      return {
        hours: values.length
          ? values.reduce((a, b) => a + b, 0) / values.length
          : null,
        samples: values.length,
      };
    };
    const group = (rows, key) =>
      Object.entries(
        rows.reduce((a, r) => {
          const k =
            key === "mes"
              ? (r.fechaDeteccion || r.createdAt).slice(0, 7)
              : r[key] || "Sin registrar";
          a[k] = (a[k] || 0) + 1;
          return a;
        }, Object.create(null)),
      ).sort((a, b) => a[0].localeCompare(b[0]));
    return {
      alertas: ["tecnologias", "superficie"].map((kind) => ({
        kind,
        label: modules[kind].label,
        count: this.filter(this.all(kind), { scope: "sinResolver" }).length,
        waiting: this.filter(this.all(kind), { scope: "esperando" }).length,
      })),
      total: incidents.length,
      abiertos: incidents.filter((r) => r.estado !== "CERRADO").length,
      cerrados: incidents.filter((r) => r.estado === "CERRADO").length,
      criticos: incidents.filter((r) => r.severidad === "CRITICA").length,
      eventos: events.length,
      convertidos: events.filter((r) => r.eventoConvertido).length,
      pendientes: activities.filter(
        (r) => !["Completado", "Cancelado"].includes(r.estado),
      ),
      metrics: {
        deteccion: durations("fechaOcurrencia", "fechaDeteccion"),
        contencion: durations("fechaDeteccion", "fechaContencion"),
        recuperacion: durations("fechaDeteccion", "fechaRecuperacion"),
        resolucion: durations("fechaDeteccion", "fechaCierre"),
      },
      charts: {
        mes: group(incidents, "mes"),
        pais: group(incidents, "pais"),
        unidad: group(incidents, "unidad"),
        severidad: group(incidents, "severidad"),
        categoria: group(incidents, "categoria"),
        eventos: group(events, "mes"),
        actividades: group(activities, "estado"),
      },
    };
  }
  evidenceList(user, recordId) {
    this.authorize(user, "evidencias");
    if (
      !this.db
        .prepare("SELECT id FROM records WHERE id=? AND deleted=0")
        .get(recordId)
    )
      fail(404, "Registro inexistente.");
    return this.db
      .prepare("SELECT * FROM evidence WHERE record_id=? ORDER BY created DESC")
      .all(recordId)
      .map((r) => ({
        ...this.unpack(r.meta, "evidence:" + r.id),
        id: r.id,
        recordId: r.record_id,
        author: r.author,
        createdAt: r.created,
      }));
  }
  close() {
    this.db.close();
  }
}
module.exports = { Store };
