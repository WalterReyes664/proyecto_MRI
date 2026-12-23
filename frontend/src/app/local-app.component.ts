import { Component, HostListener, NgZone, OnInit } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
type Item = any;
@Component({
  selector: "mri-root",
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: "./local-app.component.html",
  styleUrl: "./local-app.component.css",
})
export class LocalAppComponent implements OnInit {
  version = "";
  zoneDefault = localStorage.getItem("mri-zone") || "America/Santiago";
  autoPassword = "";
  bridge = (window as any).mri;
  user: any = null;
  initialized = true;
  authMode = "login";
  username = "walter.reyes";
  password = "";
  repeat = "";
  recoveryCode = "";
  recovery = "";
  showPassword = false;
  busy = false;
  error = "";
  private message = "";
  private timer: any;
  get notice() {
    return this.message;
  }
  set notice(v: string) {
    this.message = v;
    clearTimeout(this.timer);
    if (v) this.timer = setTimeout(() => (this.message = ""), 5000);
  }
  modules: Item = {};
  people: any[] = [];
  incidents: any[] = [];
  contacts: any[] = [];
  section = "dashboard";
  rows: any[] = [];
  filters: Item = {};
  dash: any = null;
  settings: any = {};
  edit: any = null;
  editKind = "";
  detail: any = null;
  detailKind = "";
  detailTab = "Resumen";
  related: any[] = [];
  evidence: any[] = [];
  group = "General";
  dirty = false;
  operationKey = "";
  page = 1;
  pageSize = 20;
  sortKey = "updatedAt";
  descending = true;
  collapsed = false;
  dark = localStorage.getItem("mri-theme") === "dark";
  search = "";
  advanced = false;
  backupPassword = "";
  newPassword = "";
  currentPassword = "";
  userEdit: any = null;
  userPassword = "";
  evidenceDescription = "";
  reportKind = "incidentes";
  filterYear = "";
  filterMonth = "";
  lastBeat = 0;
  constructor(private zone: NgZone) {}
  async ngOnInit() {
    document.documentElement.classList.toggle("dark", this.dark);
    if (!this.bridge) {
      this.error = "Abra RegistroMRI-Portable.exe o la aplicación instalada.";
      return;
    }
    this.bridge.onSessionEnded(() =>
      this.zone.run(() => {
        this.user = null;
        this.edit = null;
        this.detail = null;
        this.received = null;
        this.sharing = false;
        this.transferPassword = this.confirmTransfer = this.sharedPath = "";
        this.userEdit = null;
        this.userPassword =
          this.currentPassword =
          this.newPassword =
          this.autoPassword =
          this.backupPassword =
          this.repeat =
            "";
        this.rows = [];
        this.dash = null;
        this.password = "";
        this.authMode = "login";
      }),
    );
    await this.run(async () => {
      const s = await this.call("status");
      this.version = s.version;
      this.initialized = s.initialized;
      this.authMode = s.initialized ? "login" : "setup";
    });
  }
  async call(action: string, arg: any = {}) {
    const r = await this.bridge.call(action, arg);
    if (r.error) {
      if (r.error.status === 401 && this.user) {
        this.user = null;
        this.edit = null;
        this.detail = null;
      }
      throw new Error(r.error.message);
    }
    return r.data;
  }
  async run(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.error = "";
    try {
      await fn();
    } catch (e: any) {
      this.error = e.message || "No se completó la operación.";
    } finally {
      this.busy = false;
    }
  }
  async authenticate() {
    await this.run(async () => {
      if (this.authMode !== "login") {
        if (this.password !== this.repeat)
          throw new Error("Las contraseñas no coinciden.");
        const r = await this.call(
          this.authMode === "setup" ? "setup" : "recover",
          { password: this.password, code: this.recoveryCode },
        );
        this.recovery = r.recovery;
        this.password = "";
        this.repeat = "";
        this.recoveryCode = "";
        this.initialized = true;
        this.authMode = "login";
        this.notice = "Guarde el código de recuperación en un lugar privado.";
        return;
      }
      this.user = await this.call("login", {
        username: this.username,
        password: this.password,
      });
      this.password = "";
      if (this.user.mustChange) {
        this.section = "password";
        return;
      }
      await this.bootstrap();
      this.section = "dashboard";
      await this.load();
    });
  }
  async bootstrap() {
    const r = await this.call("bootstrap");
    this.modules = r.modules;
    this.people = r.users;
    this.incidents = r.incidents;
    this.contacts = r.contacts;
    if (r.settings) this.settings = r.settings;
  }
  async logout() {
    if (!this.discard()) return;
    await this.run(async () => {
      await this.call("logout");
      this.user = null;
      this.password = "";
    });
  }
  @HostListener("document:keydown", ["$event"]) key(e: KeyboardEvent) {
    this.activity();
    if (e.ctrlKey && e.key.toLowerCase() === "s" && this.edit) {
      e.preventDefault();
      this.save();
    }
    if (e.key === "Escape" && this.edit) this.cancelEdit();
  }
  @HostListener("document:pointerdown") activity() {
    if (this.user && Date.now() - this.lastBeat > 20000) {
      this.lastBeat = Date.now();
      this.call("heartbeat").catch(() => {});
    }
  }
  @HostListener("window:beforeunload", ["$event"]) unloading(
    e: BeforeUnloadEvent,
  ) {
    if (this.dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  }
  toggleTheme() {
    this.dark = !this.dark;
    localStorage.setItem("mri-theme", this.dark ? "dark" : "light");
    document.documentElement.classList.toggle("dark", this.dark);
  }
  trackKey(_: number, item: any) {
    return item.key ?? item.value;
  }
  get menu(): any[] {
    return Object.entries<any>(this.modules)
      .filter(([, v]) => !v["admin"] || this.user?.role === "ADMIN")
      .map(([key, v]) => ({ key, ...v }));
  }
  get title() {
    return (
      this.modules[this.section]?.label ||
      (
        {
          dashboard: "Centro de operaciones",
          usuarios: "Usuarios locales",
          auditoria: "Auditoría",
          reportes: "Informes y exportaciones",
          configuracion: "Configuración y respaldos",
          password: "Cambiar contraseña",
        } as Item
      )[this.section] ||
      this.section
    );
  }
  role(v: string) {
    return (
      (
        {
          ADMIN: "MRI / Administrador",
          ANALISTA: "Analista",
          AUDITOR: "Consulta / Auditor",
        } as Item
      )[v] || v
    );
  }
  canWrite() {
    return this.user?.role !== "AUDITOR";
  }
  discard() {
    if (
      this.dirty &&
      !confirm("Tiene cambios sin guardar. ¿Desea descartarlos?")
    )
      return false;
    this.edit = null;
    this.dirty = false;
    return true;
  }
  async navigate(key: string, filters: Item = {}) {
    if (!this.discard()) return;
    this.section = key;
    this.filters = filters;
    this.detail = null;
    this.page = 1;
    this.search = "";
    this.filterYear = "";
    this.filterMonth = "";
    this.notice = "";
    await this.run(() => this.load());
  }
  async load() {
    if (this.section === "dashboard")
      this.dash = await this.call("dashboard", { filters: this.filters });
    else if (this.section === "usuarios") {
      await this.bootstrap();
      this.rows = this.people;
    } else if (this.section === "auditoria")
      this.rows = await this.call("audit", { filters: this.filters });
    else if (this.section === "configuracion")
      this.settings = await this.call("settings");
    else if (this.modules[this.section])
      this.rows = await this.call("list", {
        kind: this.section,
        filters: this.filters,
      });
  }
  async applyFilters() {
    this.filters.search = this.search;
    this.page = 1;
    await this.run(() => this.load());
  }
  async period() {
    if (this.filterYear) {
      const y = Number(this.filterYear),
        m = this.filterMonth ? Number(this.filterMonth) : 1;
      this.filters.from = `${y}-${String(m).padStart(2, "0")}-01`;
      this.filters.to = this.filterMonth
        ? new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
        : `${y}-12-31`;
    } else {
      delete this.filters.from;
      delete this.filters.to;
    }
    await this.applyFilters();
  }
  get ordered() {
    return [...this.rows].sort((a, b) => {
      const key =
        this.section === "timeline" ? "fechaAcontecimiento" : this.sortKey;
      return (
        String(a[key] ?? "").localeCompare(String(b[key] ?? ""), "es", {
          numeric: true,
        }) * (this.descending ? -1 : 1)
      );
    });
  }
  get pageRows() {
    return this.ordered.slice(
      (this.page - 1) * this.pageSize,
      this.page * this.pageSize,
    );
  }
  get pages() {
    return Math.max(1, Math.ceil(this.rows.length / this.pageSize));
  }
  sort(key: string) {
    this.descending = this.sortKey === key ? !this.descending : false;
    this.sortKey = key;
  }
  name(id: string) {
    return this.people.find((u) => u.id === id)?.name || id || "Sin asignar";
  }
  incidentName(id: string) {
    return this.incidents.find((r) => r.id === id)?.title || id;
  }
  date(value: string, zone = "America/Santiago", day = false) {
    if (!value) return "Sin registrar";
    if (/^\d{4}-\d{2}-\d{2}$/.test(value))
      return value.split("-").reverse().join("/");
    try {
      return new Intl.DateTimeFormat("es-CL", {
        timeZone: zone,
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        ...(!day
          ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const }
          : {}),
      }).format(new Date(value));
    } catch {
      return value;
    }
  }
  localDate(value: string, zone: string) {
    if (!value) return "";
    const p = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(value));
    const get = (t: string) => p.find((v) => v.type === t)?.value;
    return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
  }
  overdue(r: any) {
    return (
      r.fechaCompromiso &&
      !["Completado", "Cancelado"].includes(r.estado) &&
      Date.parse(r.fechaCompromiso) < Date.now()
    );
  }
  soon(r: any) {
    return (
      r.fechaCompromiso &&
      !this.overdue(r) &&
      !["Completado", "Cancelado"].includes(r.estado) &&
      Date.parse(r.fechaCompromiso) < Date.now() + 48 * 3600000
    );
  }
  get overdueCount() {
    return (
      this.dash?.pendientes.filter((r: any) => this.overdue(r)).length || 0
    );
  }
  chartTitle(key: string) {
    return (
      {
        mes: "Incidentes por mes",
        pais: "Incidentes por país",
        unidad: "Unidad de negocio",
        severidad: "Severidad",
        categoria: "Categoría",
        eventos: "Evolución de eventos",
        actividades: "Estado de compromisos",
      } as Item
    )[key];
  }
  chartMax(rows: any[]) {
    return Math.max(1, ...rows.map((r) => r[1]));
  }
  async drill(key: string, value: string) {
    const f = { ...this.filters };
    if (["mes", "eventos"].includes(key)) {
      f.from = value + "-01";
      const [y, m] = value.split("-").map(Number);
      f.to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    } else
      f[key === "actividades" ? "estado" : key] =
        value === "Sin registrar" ? "" : value;
    await this.navigate(
      key === "eventos"
        ? "eventos"
        : key === "actividades"
          ? "actividades"
          : "incidentes",
      f,
    );
  }
  newRecord(kind = this.section, parentId = "") {
    if (!this.discard()) return;
    this.editKind = kind;
    const data: Item = {};
    for (const f of this.modules[kind].fields)
      data[f.key] =
        f.type === "checkbox"
          ? f.key === "activo"
          : f.type === "user"
            ? this.user.id
            : f.type === "select" && f.required
              ? f.options[0] || ""
              : "";
    data.zonaHoraria = this.zoneDefault;
    if (parentId) data.parentId = parentId;
    this.edit = data;
    this.group = this.groups[0];
    this.operationKey = crypto.randomUUID();
    this.dirty = false;
  }
  editRecord(r: any, kind = this.section) {
    if (!this.discard()) return;
    this.editKind = kind;
    this.edit = { ...r };
    for (const f of this.modules[kind].fields)
      if (f.type === "datetime-local" && this.edit[f.key])
        this.edit[f.key] = this.localDate(
          this.edit[f.key],
          r.zonaHoraria || "America/Santiago",
        );
    this.group = this.groups[0];
    this.dirty = false;
  }
  get groups(): string[] {
    return [
      ...new Set<string>(
        (this.modules[this.editKind]?.fields || []).map(
          (f: any) => f.group || "General",
        ),
      ),
    ];
  }
  get formFields() {
    return (this.modules[this.editKind]?.fields || []).filter(
      (f: any) => (f.group || "General") === this.group,
    );
  }
  choices(f: any) {
    if (f.type === "user")
      return this.people
        .filter((u) => u.active || u.id === this.edit?.[f.key])
        .map((u) => ({ value: u.id, label: u.name }));
    if (f.type === "incident")
      return this.incidents.map((r) => ({ value: r.id, label: r.title }));
    if (f.type === "contact")
      return this.contacts.map((r) => ({ value: r.id, label: r.title }));
    return (f.options || []).map((v: string) => ({ value: v, label: v }));
  }
  async save() {
    await this.run(async () => {
      for (const f of this.modules[this.editKind].fields)
        if (f.required && !this.edit[f.key]) {
          this.group = f.group || "General";
          throw new Error("Complete " + f.label + ".");
        }
      const result = await this.call("save", {
        kind: this.editKind,
        record: this.edit,
        operationKey: this.operationKey,
      });
      const kind = this.editKind;
      this.edit = null;
      this.dirty = false;
      await this.bootstrap();
      if (this.section === kind) await this.load();
      this.notice = "Registro guardado: " + result.code;
      await this.openDetail(result, kind);
    });
  }
  cancelEdit() {
    this.discard();
  }
  async openDetail(r: any, kind = this.section) {
    this.sharing = false;
    this.sharedPath = this.transferPassword = this.confirmTransfer = "";
    this.detail = r;
    this.detailKind = kind;
    this.detailTab = "Resumen";
    this.evidence = await this.call("evidenceList", { id: r.id });
  }
  async open(r: any, kind = this.section) {
    await this.run(() => this.openDetail(r, kind));
  }
  async detailView(tab: string) {
    this.detailTab = tab;
    await this.run(async () => {
      if (tab === "Timeline" || tab === "Comunicaciones") {
        this.related = await this.call("list", {
          kind: "timeline",
          filters: { parentId: this.detail.id },
        });
        this.related.sort((a, b) =>
          a.fechaAcontecimiento.localeCompare(b.fechaAcontecimiento),
        );
        if (tab === "Comunicaciones")
          this.related = this.related.filter((r) =>
            /Comunicación|Correo|Reunión|Notificación/.test(r.tipo),
          );
      }
      if (tab === "Actividades" || tab === "Escalamientos")
        this.related = await this.call("list", {
          kind: tab === "Actividades" ? "actividades" : "escalamientos",
          filters: { parentId: this.detail.id },
        });
      if (tab === "Historial")
        this.related = (await this.call("audit")).filter(
          (r: any) => r.record_id === this.detail.id,
        );
      if (tab === "Evidencias")
        this.evidence = await this.call("evidenceList", { id: this.detail.id });
    });
  }
  detailFields() {
    return (this.modules[this.detailKind]?.fields || []).filter(
      (f: any) =>
        this.detailTab === "Resumen" ||
        (this.detailTab === "Información técnica" && f.group === "Técnica") ||
        (this.detailTab === "Cierre" && f.group === "Cierre"),
    );
  }
  value(f: any, r: any) {
    if (f.type === "user") return this.name(r[f.key]);
    if (f.type === "incident") return this.incidentName(r[f.key]);
    if (f.type === "contact")
      return (
        this.contacts.find((c) => c.id === r[f.key])?.title || "Sin registrar"
      );
    if (["date", "datetime-local"].includes(f.type))
      return this.date(r[f.key], r.zonaHoraria);
    if (f.type === "checkbox") return r[f.key] ? "Sí" : "No";
    return r[f.key] || "Sin registrar";
  }
  async convert() {
    if (
      !confirm(
        "¿Convertir este evento en incidente? Se conservará el evento original.",
      )
    )
      return;
    await this.run(async () => {
      const r = await this.call("convert", { id: this.detail.id });
      await this.bootstrap();
      await this.load();
      await this.openDetail(r, "incidentes");
      this.notice = "Evento vinculado al incidente " + r.code;
    });
  }
  async archive() {
    if (
      !confirm(
        "¿Archivar este registro? Dejará de aparecer en las listas y quedará registrado en auditoría.",
      )
    )
      return;
    await this.run(async () => {
      await this.call("archive", {
        kind: this.detailKind,
        id: this.detail.id,
        rev: this.detail.rev,
      });
      this.detail = null;
      await this.bootstrap();
      await this.load();
      this.notice = "Registro archivado.";
    });
  }
  async addEvidence() {
    await this.run(async () => {
      const r = await this.call("addEvidence", {
        id: this.detail.id,
        description: this.evidenceDescription,
      });
      if (!r.canceled) {
        this.evidence = await this.call("evidenceList", { id: this.detail.id });
        this.evidenceDescription = "";
        this.notice = "Evidencia guardada y hash registrado.";
      }
    });
  }
  async evidenceAction(action: string, id: string) {
    await this.run(async () => {
      const r = await this.call(action, { id });
      if (!r.canceled)
        this.notice =
          action === "verifyEvidence"
            ? "Integridad verificada."
            : "Copia de evidencia exportada.";
    });
  }
  received: any = null;
  sharing = false;
  transferPassword = "";
  confirmTransfer = "";
  sharedPath = "";
  async exchange(action: string, index?: number) {
    await this.run(async () => {
      if (
        action === "shareCase" &&
        this.transferPassword !== this.confirmTransfer
      )
        throw Error("Las contraseñas de intercambio deben coincidir.");
      const r = await this.call(action, {
        kind: this.detailKind,
        id: this.detail?.id,
        password: this.transferPassword,
        index,
      });
      if (r.canceled) return;
      this.transferPassword = this.confirmTransfer = "";
      if (action === "shareCase") {
        this.sharedPath = r.dir;
        this.sharing = false;
      } else if (action === "openCase") {
        this.received = r;
      } else if (action === "closeCase") this.received = null;
      else this.notice = "Copia guardada.";
    });
  }
  async export(
    format: string,
    kind = this.section,
    id?: string,
    filters = this.filters,
  ) {
    await this.run(async () => {
      const r = await this.call("export", { kind, id, format, filters });
      if (!r.canceled)
        this.notice = "Informe " + format.toUpperCase() + " guardado.";
    });
  }
  async changePassword() {
    await this.run(async () => {
      if (this.newPassword !== this.repeat)
        throw new Error("Las contraseñas no coinciden.");
      await this.call("password", {
        current: this.currentPassword,
        password: this.newPassword,
      });
      this.currentPassword = "";
      this.newPassword = "";
      this.repeat = "";
      this.user = null;
      this.notice = "Contraseña actualizada. Inicie sesión nuevamente.";
    });
  }
  newUser(u?: any) {
    this.userEdit = u
      ? { ...u }
      : { username: "", name: "", role: "ANALISTA", active: true };
    this.userPassword = "";
  }
  async saveUser() {
    await this.run(async () => {
      const r = await this.call("saveUser", {
        ...this.userEdit,
        password: this.userPassword,
      });
      this.userEdit = null;
      this.userPassword = "";
      if (r.id === this.user.id) {
        await this.call("logout");
        this.user = null;
        this.notice = "Usuario actualizado. Inicie sesión nuevamente.";
        return;
      }
      await this.bootstrap();
      this.rows = this.people;
      this.notice = "Usuario guardado.";
    });
  }
  async saveSettings() {
    await this.run(async () => {
      this.settings = await this.call("saveSettings", {
        ...this.settings,
        backupPassword: this.autoPassword,
      });
      this.autoPassword = "";
      this.notice = "Configuración guardada.";
    });
  }
  async backup(action: string) {
    await this.run(async () => {
      const r = await this.call(action, { password: this.backupPassword });
      if (!r.canceled) {
        this.backupPassword = "";
        this.notice =
          action === "restore"
            ? "Respaldo restaurado. Inicie sesión con una cuenta del respaldo."
            : "Respaldo cifrado guardado.";
        if (this.user) this.settings = await this.call("settings");
        else {
          this.initialized = true;
          this.authMode = "login";
        }
      }
    });
  }
  async chooseBackup() {
    await this.run(async () => {
      this.settings = await this.call("chooseBackupDirectory");
    });
  }
  json(v: any) {
    return JSON.stringify(v, null, 2);
  }
  timelineIcon(type: string) {
    return /Correo|Comunicación|Notificación/.test(type)
      ? "mail"
      : /Reunión|equipo/.test(type)
        ? "groups"
        : /Evidencia|evidencia|forense/.test(type)
          ? "fingerprint"
          : /Cierre/.test(type)
            ? "verified"
            : "timeline";
  }
  withFilter(key: string, value: string) {
    return { ...this.filters, [key]: value };
  }
  saveZone() {
    localStorage.setItem("mri-zone", this.zoneDefault);
  }
  async sourceEvent() {
    await this.run(async () =>
      this.openDetail(
        await this.call("get", { kind: "eventos", id: this.detail.eventoId }),
        "eventos",
      ),
    );
  }
  globalSearch() {
    this.navigate("incidentes", { search: this.search });
  }
}
