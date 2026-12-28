const { _electron } = require("playwright"),
  fs = require("fs"),
  path = require("path"),
  os = require("os"),
  crypto = require("crypto"),
  assert = require("assert/strict");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mri-seguimiento-")),
  out = path.resolve("artifacts"),
  password = crypto.randomUUID();
fs.mkdirSync(out, { recursive: true });
(async () => {
  const installed = process.argv.includes("--installed");
  const app = await _electron.launch(
    installed
      ? {
          executablePath: path.join(
            process.env.LOCALAPPDATA,
            "Programs/Registro MRI/Registro MRI.exe",
          ),
          args: [],
          env: { ...process.env, LOCALAPPDATA: dir },
          timeout: 90000,
        }
      : {
          args: [process.cwd()],
          env: { ...process.env, MRI_TEST_DATA: dir },
          timeout: 90000,
        },
  );
  const p = await app.firstWindow({ timeout: 45000 });
  p.setDefaultTimeout(45000);
  const click = (t) =>
    p.getByRole("button", { name: t, exact: true }).first().click();
  const field = (k) => p.locator(".editor [name=" + k + "]");
  try {
    await p.context().setOffline(true);
    await p.fill("[name=username]", "gestion.local");
    await p.fill("[name=password]", password);
    assert(
      fs.existsSync(
        path.join(dir, installed ? "RegistroMRI" : "", "data", "mri.sqlite"),
      ),
    );
    await p.fill("[name=repeat]", password);
    await click("Crear acceso local");
    await click("Ya guardé el código");
    await p.fill("[name=password]", password);
    await click("Ingresar");
    await p.locator(".metrics").waitFor();
    await app.evaluate(({ dialog }, out) => {
      dialog.showSaveDialog = async (_w, o) => ({
        canceled: false,
        filePath: out + "/" + o.defaultPath,
      });
    }, out);
    for (const kind of ["Tecnologías", "Superficie expuesta"]) {
      const tech = kind === "Tecnologías";
      await p.locator('aside [title="' + kind + '"]').click();
      await p.locator(".heading .primary").click();
      const fields = {
        titulo: "Actualización pendiente del portal",
        tecnologia: "Servicio de prueba 1.0",
        fechaReporte: "2026-12-10",
        ...(tech
          ? { reportadoEn: "Inventario", fuente: "Notificación del proveedor" }
          : { dominios: "ejemplo.invalid", identificadores: "CASO-001" }),
      };
      for (const [k, v] of Object.entries(fields)) await field(k).fill(v);
      await click("Seguimiento");
      await field("tipoMovimiento").selectOption("Solicitud enviada");
      await field("interlocutor").fill("Soporte regional");
      await field("notaSeguimiento").fill(
        "Se solicitó confirmar la versión instalada.",
      );
      if (tech) {
        await click("Activos relacionados");
        await click("Agregar activo");
        await p
          .locator(".editor .evidence-item input")
          .first()
          .fill("Servidor de pedidos");
      }
      await click("Guardar registro");
      await p
        .locator(".follow-summary")
        .getByText(/Esperando respuesta/)
        .waitFor();
      await p.locator(".follow-summary .urgent").waitFor();
      await click("Registrar seguimiento");
      await field("estado").selectOption("En curso");
      await field("tipoMovimiento").selectOption("Respuesta recibida");
      await field("notaSeguimiento").fill(
        "El equipo confirmó la ventana de mantenimiento.",
      );
      await click("Guardar registro");
      await p.locator(".follow-summary .working").waitFor();
      await p
        .locator(".follow-summary")
        .getByText(/Respuesta recibida/)
        .waitFor();
      assert.equal(await p.locator(".drawer .timeline-card").count(), 2);
      await p.locator(".toast.success").waitFor({ state: "hidden" });
      await p.screenshot({
        path: out + "/seguimiento-" + (tech ? "tec" : "sup") + ".png",
      });
      await click("Registrar seguimiento");
      await field("estado").selectOption("Solucionada");
      await field("notaSeguimiento").fill(
        "Corrección validada por el equipo local.",
      );
      if (tech) {
        await click("Guardar registro");
        await p
          .locator(".editor .evidence-item select")
          .selectOption("Solucionada");
      }
      await click("Guardar registro");
      await p.locator(".follow-summary .solved").waitFor();
      await click("Informe PDF");
      await p.getByText(/Informe PDF guardado/).waitFor({ timeout: 30000 });
      await click("Cerrar detalle");
      await p.locator(".riskline .solved").waitFor();
      await click("Sin resolver");
      await p.locator(".empty h2").waitFor();
      console.log(
        kind,
        "alta, solicitud, respuesta, estado, cierre, filtro y PDF OK",
      );
    }
  } catch (e) {
    await p.screenshot({ path: out + "/error-seguimiento.png" });
    throw e;
  } finally {
    await app.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
