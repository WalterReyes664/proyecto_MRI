"use strict";
const fs = require("node:fs");
const { modules } = require("./schema.cjs");
const { fail } = require("./security.cjs");
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function date(v) {
  if (!v) return "Sin registrar";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split("-").reverse().join("/");
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(v))
    .replaceAll("-", "/");
}
function display(store, f, v) {
  if (v === true) return "Sí";
  if (v === false) return "No";
  if (!v) return "Sin registrar";
  if (f.type === "user") return store.user(v)?.name || v;
  if (f.type === "incident") return store.getRaw("incidentes", v).code;
  if (f.type === "contact") return store.getRaw("contactos", v).titulo;
  if (["date", "datetime-local"].includes(f.type)) return date(v);
  return String(v);
}
function reportData(store, user, arg) {
  const kind = arg.kind;
  if (kind === "auditoria")
    return {
      title: "Auditoría",
      sections: [
        {
          title: "Historial",
          columns: ["Fecha", "Usuario", "Acción", "Módulo", "Registro"],
          rows: store
            .auditList(user, arg.filters)
            .map((r) => [
              date(r.at),
              store.user(r.user_id || "")?.name || "Sistema",
              r.action,
              r.kind,
              r.record_id,
            ]),
        },
      ],
    };
  if (!modules[kind] && kind !== "dashboard") fail(400, "Informe inválido.");
  const sections = [];
  if (kind === "dashboard") {
    const d = store.dashboard(user, arg.filters);
    sections.push({
      title: "Resumen ejecutivo",
      columns: ["Indicador", "Valor"],
      rows: [
        ["Incidentes", d.total],
        ["Abiertos", d.abiertos],
        ["Cerrados", d.cerrados],
        ["Críticos", d.criticos],
        ["Eventos", d.eventos],
        ["Eventos convertidos", d.convertidos],
        ["Compromisos pendientes", d.pendientes.length],
        ...Object.entries(d.metrics).map(([k, v]) => [
          "Promedio " + k,
          v.hours === null
            ? "Sin datos"
            : v.hours.toFixed(2) + " h · " + v.samples + " casos",
        ]),
      ],
    });
    for (const [key, rows] of Object.entries(d.charts))
      sections.push({ title: key, columns: ["Grupo", "Cantidad"], rows });
    return { title: "Resumen ejecutivo", sections };
  }
  const rows = arg.id
    ? [store.get(user, kind, arg.id)]
    : store.list(user, kind, arg.filters);
  if (kind === "timeline")
    rows.sort((a, b) =>
      a.fechaAcontecimiento.localeCompare(b.fechaAcontecimiento),
    );
  if (arg.id) {
    const r = rows[0];
    if (arg.format === "pdf") {
      const result = require("./exchange.cjs").complete(
        store,
        user,
        r,
        display,
        date,
      );
      for (const a of result.attachments)
        if (/\.(png|jpe?g|webp)$/i.test(a.name))
          a.content = require("./files.cjs")
            .readEvidence(store, user, a.id)
            .bytes.toString("base64");
      return result;
    }
    for (const group of [
      ...new Set(modules[kind].fields.map((f) => f.group || "General")),
    ])
      sections.push({
        title: group,
        columns: ["Campo", "Detalle"],
        rows: modules[kind].fields
          .filter((f) => (f.group || "General") === group)
          .map((f) => [f.label, display(store, f, r[f.key])]),
      });
    sections.unshift({
      title: r.code,
      columns: ["Registro", "Detalle"],
      rows: [
        ["Creado", date(r.createdAt)],
        ["Última modificación", date(r.updatedAt)],
        ["Registrado por", store.user(r.author)?.name || r.author],
      ],
    });
    if (kind === "incidentes") {
      const timeline = store
        .list(user, "timeline", { parentId: r.id })
        .sort((a, b) =>
          a.fechaAcontecimiento.localeCompare(b.fechaAcontecimiento),
        );
      sections.push({
        title: "Timeline del incidente",
        columns: [
          "Acontecimiento / registro",
          "Hito",
          "Fase / responsable",
          "Descripción",
        ],
        rows: timeline.map((t) => [
          date(t.fechaAcontecimiento) + "\nRegistro: " + date(t.createdAt),
          t.titulo,
          t.fase + "\n" + (store.user(t.responsable)?.name || ""),
          t.descripcion + (t.comentarios ? "\n" + t.comentarios : ""),
        ]),
      });
      const activities = store.list(user, "actividades", { parentId: r.id });
      sections.push({
        title: "Actividades y compromisos",
        columns: ["Actividad", "Responsable", "Compromiso", "Estado"],
        rows: activities.map((a) => [
          a.titulo,
          store.user(a.responsable)?.name || "",
          date(a.fechaCompromiso),
          a.estado,
        ]),
      });
    }
    if (r.activosVinculados?.length)
      sections.push({
        title: "Activos relacionados",
        columns: ["Activo", "Identificador", "Estado", "Comentario"],
        rows: r.activosVinculados.map((a) => [
          a.nombre,
          a.identificador,
          a.estado,
          a.comentario,
        ]),
      });
    if (r.seguimiento?.length)
      sections.push({
        title: "Seguimiento",
        columns: ["Fecha", "Autor", "Estado", "Comentario"],
        rows: r.seguimiento.map((h) => [
          date(h.fecha),
          store.user(h.autor).name,
          h.estado,
          [h.tipo, h.contacto, h.comentario, ...h.cambios].join("\n"),
        ]),
      });
    const evidence = store.evidenceList(user, r.id);
    sections.push({
      title: "Evidencias del registro",
      columns: ["Nombre", "Fecha / tamaño", "SHA-256"],
      rows: evidence.map((e) => [
        e.name,
        date(e.createdAt) + " · " + e.size + " bytes",
        e.sha256,
      ]),
    });
    return { title: modules[kind].label + " · " + r.code, sections };
  }
  if (kind === "timeline" && arg.format === "pdf")
    return {
      title: "Timeline de incidentes",
      sections: [
        {
          title: "Cronología",
          columns: [
            "Fecha del hecho y registro",
            "Incidente y fase",
            "Responsable",
            "Acontecimiento",
          ],
          rows: rows.map((r) => [
            date(r.fechaAcontecimiento) + " / " + date(r.createdAt),
            store.getRaw("incidentes", r.parentId).code + " · " + r.fase,
            store.user(r.responsable)?.name || "",
            r.titulo + " · " + r.descripcion + " " + (r.comentarios || ""),
          ]),
        },
      ],
    };
  const tracking = ["tecnologias", "superficie"].includes(kind);
  const fields = modules[kind].fields;
  sections.push({
    title: modules[kind].label,
    columns: [
      "Código",
      ...fields.map((f) => f.label),
      ...(tracking ? ["Activos relacionados", "Seguimiento"] : []),
      "Registro",
      "Última modificación",
    ],
    rows: rows.map((r) => [
      r.code,
      ...fields.map((f) => display(store, f, r[f.key])),
      ...(tracking
        ? [
            r.activosVinculados
              .map((a) =>
                [a.nombre, a.identificador, a.estado, a.comentario]
                  .filter(Boolean)
                  .join(" · "),
              )
              .join("\n"),
            r.seguimiento
              .map((h) =>
                [
                  date(h.fecha),
                  store.user(h.autor).name,
                  h.estado,
                  h.tipo,
                  h.contacto,
                  h.comentario,
                  ...h.cambios,
                ]
                  .filter(Boolean)
                  .join(" · "),
              )
              .join("\n"),
          ]
        : []),
      date(r.createdAt),
      date(r.updatedAt),
    ]),
  });
  return { title: modules[kind].label, sections };
}
function reportHtml(data, filters) {
  const tables = data.sections
    .map((s) => {
      if (s.columns.length > 7)
        return (
          "<h2>" +
          esc(s.title) +
          "</h2>" +
          s.rows
            .map(
              (row) =>
                '<section class="record"><h3>' +
                esc(row[0]) +
                "</h3><dl>" +
                s.columns
                  .map(
                    (c, i) =>
                      "<dt>" + esc(c) + "</dt><dd>" + esc(row[i]) + "</dd>",
                  )
                  .join("") +
                "</dl></section>",
            )
            .join("")
        );
      return (
        (s.title.startsWith("Evidencia ·") || s.title.startsWith("Timeline ·")
          ? "<section class=compact>"
          : "<section>") +
        "<h2>" +
        esc(s.title) +
        "</h2><table><thead><tr>" +
        s.columns.map((c) => "<th>" + esc(c) + "</th>").join("") +
        "</tr></thead><tbody>" +
        (s.rows.length
          ? s.rows
              .map(
                (row) =>
                  "<tr>" +
                  row.map((v) => "<td>" + esc(v) + "</td>").join("") +
                  "</tr>",
              )
              .join("")
          : '<tr><td colspan="' +
            s.columns.length +
            '">Sin registros para este filtro.</td></tr>') +
        "</tbody></table></section>"
      );
    })
    .join("");
  return (
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:; style-src &#39;unsafe-inline&#39;"><style>@page{size:A4;margin:18mm 14mm 20mm}body{font:10pt Arial,sans-serif;color:#17283c}header{border-bottom:3px solid #6356a8;padding-bottom:14px}h1,h2{overflow-wrap:anywhere}h1{font-size:19pt;line-height:1.2}h2{font-size:14pt;margin-top:24px;break-after:avoid}h3{font-size:12pt}small{color:#516477}table{border-collapse:collapse;width:100%;table-layout:fixed}th{background:#272256;color:white;text-align:left}th,td{padding:8px;border:1px solid #d6dfe5;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}tr,.compact{break-inside:avoid}.compact th,.compact td{padding:5px 8px}thead{display:table-header-group}td:first-child{font-weight:600}th:first-child:nth-last-child(2){width:30%}dl{display:grid;grid-template-columns:30% 70%;border:1px solid #d6dfe5}dt,dd{margin:0;padding:7px;border-bottom:1px solid #e5eaf0;white-space:pre-wrap;overflow-wrap:anywhere}dt{font-weight:bold;background:#f1f5f8}.record{margin-bottom:24px}p{overflow-wrap:anywhere}</style></head><body><header><strong>FEMSA Salud - MRI</strong><h1>' +
    esc(data.title) +
    "</h1><small>Generado " +
    esc(date(new Date().toISOString())) +
    " · Zona de presentación: America/Santiago</small><p>" +
    esc(
      Object.entries(filters || {})
        .filter(([, v]) => v)
        .map(([k, v]) => k + ": " + v)
        .join(" · ") ||
        (data.attachments
          ? "Expediente individual con evidencias verificadas"
          : "Todos los registros autorizados"),
    ) +
    "</p></header>" +
    tables +
    "</body></html>"
  );
}
async function pdf(data, filters) {
  const { BrowserWindow } = require("electron");
  const view = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  try {
    await view.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(reportHtml(data, filters)),
    );
    for (const a of data.attachments || []) {
      if (!a.content || !/\.(png|jpe?g|webp)$/i.test(a.name)) continue;
      const img = require("electron").nativeImage.createFromBuffer(
        Buffer.from(a.content, "base64"),
      );
      if (img.isEmpty())
        fail(
          422,
          "No se pudo leer la imagen " +
            a.name +
            ". Revise la evidencia antes de generar el PDF.",
        );
      const size = img.getSize(),
        scale = Math.min(1, 1400 / size.width, 1700 / size.height);
      const url = img
        .resize({ width: Math.max(1, Math.round(size.width * scale)) })
        .toDataURL();
      await view.webContents.executeJavaScript(
        "(" +
          function (src, caption) {
            const block = document.createElement("section");
            block.style.breakInside = "avoid";
            const title = document.createElement("h2");
            title.textContent = "Anexo visual · " + caption;
            const image = document.createElement("img");
            image.style.cssText =
              "display:block;max-width:100%;max-height:190mm;margin:auto";
            image.src = src;
            block.append(title, image);
            document.body.append(block);
            return image.decode();
          }.toString() +
          ")(" +
          JSON.stringify(url) +
          "," +
          JSON.stringify(a.caption) +
          ")",
      );
    }
    return await view.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="font:8px Arial;width:100%;text-align:center;color:#567">FEMSA Salud - MRI · Uso autorizado · Página <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
  } finally {
    view.destroy();
  }
}
async function excel(data, filters) {
  const ExcelJS = require("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "FEMSA Salud - MRI";
  book.created = new Date();
  let n = 0;
  for (const s of data.sections) {
    const sheet = book.addWorksheet(
      (++n + " " + s.title).replace(/[\\/*?:\[\]]/g, " ").slice(0, 31),
      { views: [{ state: "frozen", ySplit: 5 }] },
    );
    sheet.addRow(["FEMSA Salud - MRI"]);
    sheet.addRow([data.title]);
    sheet.addRow([
      "Generado " + date(new Date().toISOString()) + " · America/Santiago",
    ]);
    sheet.addRow([
      "Filtros: " +
        (Object.entries(filters || {})
          .filter(([, v]) => v)
          .map(([k, v]) => k + ": " + v)
          .join(" · ") || "Todos"),
    ]);
    sheet.addRow(s.columns);
    for (const row of s.rows)
      sheet.addRow(
        row.map((v) => (typeof v === "number" ? v : String(v ?? ""))),
      );
    sheet.columns.forEach((c, i) => {
      c.width = s.columns.length > 7 ? 26 : i === 0 ? 32 : 45;
    });
    sheet.eachRow((row, index) => {
      row.font = {
        name: "Calibri",
        size: index === 2 ? 14 : 10,
        color: { argb: "FF17324D" },
      };
      row.alignment = { vertical: "top", wrapText: true };
      if (index === 5) {
        row.font = {
          name: "Calibri",
          size: 10,
          bold: true,
          color: { argb: "FFFFFFFF" },
        };
        row.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF17324D" },
        };
        row.height = 30;
      } else if (index > 5) {
        row.height = Math.min(
          150,
          Math.max(
            30,
            ...row.values
              .filter((v) => typeof v === "string")
              .map((v) => Math.ceil(v.length / 35) * 14),
          ),
        );
        if (index % 2 === 0)
          row.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF0F5F9" },
          };
      }
    });
    sheet.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: Math.max(5, s.rows.length + 5), column: s.columns.length },
    };
    sheet.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:5",
    };
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
async function exportReport(store, user, arg, win) {
  const { dialog } = require("electron");
  if (!["pdf", "xlsx"].includes(arg.format)) fail(400, "Formato inválido.");
  const data = reportData(store, user, arg);
  const choice = await dialog.showSaveDialog(win, {
    title: "Guardar informe " + arg.format.toUpperCase(),
    defaultPath:
      "MRI-" +
      (arg.id ? store.get(user, arg.kind, arg.id).code : arg.kind) +
      "-" +
      new Date().toISOString().slice(0, 10) +
      "." +
      arg.format,
    filters: [{ name: arg.format.toUpperCase(), extensions: [arg.format] }],
  });
  if (choice.canceled) return { canceled: true };
  const bytes =
    arg.format === "pdf"
      ? await pdf(data, arg.filters)
      : await excel(data, arg.filters);
  fs.writeFileSync(choice.filePath, bytes);
  store.audit(user, "EXPORTACION", arg.kind, arg.id || "", {
    format: arg.format,
    filters: arg.filters || {},
  });
  return { saved: true };
}
module.exports = { reportData, reportHtml, pdf, excel, exportReport };
