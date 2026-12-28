const { _electron } = require("playwright"),
  fs = require("fs"),
  path = require("path"),
  os = require("os"),
  crypto = require("crypto"),
  assert = require("assert/strict");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mri-e2e-")),
  password = crypto.randomUUID(),
  out = path.resolve("artifacts");
fs.mkdirSync(out, { recursive: true });
(async () => {
  let folder, secret;
  const receiver = fs.mkdtempSync(path.join(os.tmpdir(), "mri-recibe-"));
  for (let cycle = 0; cycle < 3; cycle++) {
    const app = await _electron.launch({
      args: [process.cwd()],
      env: { ...process.env, MRI_TEST_DATA: cycle === 2 ? receiver : dir },
      timeout: 90000,
    });
    try {
      const p = await app.firstWindow({ timeout: 45000 });
      p.setDefaultTimeout(25000);
      p.on("pageerror", (e) => console.error(e.message));
      await p.context().setOffline(true);
      await p.locator("[name=password]").waitFor();
      const btn = (t) =>
        p.getByRole("button", { name: t, exact: true }).first().click();
      assert.equal(await p.inputValue("[name=username]"), "");
      await p.fill(
        "[name=username]",
        cycle === 2 ? "receptor.local" : "emisor.local",
      );
      if (cycle !== 1) {
        await p.screenshot({ path: out + "/inicio.png" });
        await p.fill("[name=password]", password);
        await p.fill("[name=repeat]", password);
        await btn("Crear acceso local");
        await btn("Ya guardé el código");
      }
      await p.fill("[name=password]", password);
      await btn("Ingresar");
      await p.locator(".metrics").waitFor();
      if (cycle === 2) {
        assert.equal(
          await p.locator(".metric strong").first().innerText(),
          "0",
        );
        const existing = await p.evaluate(async () => {
          const call = async (action, args) => {
            const result = await window.mri.call(action, args);
            if (result.error) throw Error(result.error.message);
            return result.data;
          };
          const user = (await call("bootstrap", {})).users[0];
          return await call("save", {
            kind: "eventos",
            operationKey: crypto.randomUUID(),
            record: {
              titulo: "Registro propio del receptor",
              descripcion: "Prueba aislada",
              categoria: "Malware",
              estado: "RECIBIDO",
              responsable: user.id,
              severidad: "BAJA",
              prioridad: "Baja",
              origen: "Local",
              fechaDeteccion: "2026-04-14T09:00",
              zonaHoraria: "America/Santiago",
            },
          });
        });
        await p.locator("aside [title=Reportes]").click();
        await app.evaluate(({ dialog }, out) => {
          dialog.showSaveDialog = async (_w, o) => ({
            canceled: false,
            filePath: out + "/recibido-" + o.defaultPath,
          });
        }, out);
        await app.evaluate(({ dialog }, folder) => {
          dialog.showOpenDialog = async () => ({
            canceled: false,
            filePaths: [folder],
          });
        }, folder);
        await p
          .locator(".report-panel input[type=password]")
          .fill(crypto.randomUUID());
        await btn("Abrir carpeta recibida");
        await p
          .getByText(/Contraseña incorrecta o expediente dañado/)
          .waitFor();
        await p.locator(".report-panel input[type=password]").fill(secret);
        await btn("Abrir carpeta recibida");
        await p.getByText(/Guardar prueba · INC-/).waitFor();
        const attachments = p.getByRole("button", { name: /Guardar prueba ·/ });
        assert.equal(await attachments.count(), 2);
        for (let i = 0; i < 2; i++) {
          await attachments.nth(i).click();
          await p.getByText(/Copia guardada/).waitFor();
          await p.locator(".toast.success button").click();
        }
        for (const name of ["eventos.png", "tecnica.png"])
          assert.deepEqual(
            fs.readFileSync(path.join(out, "recibido-" + name)),
            fs.readFileSync(path.join(out, name)),
          );
        const local = await p.evaluate(
          async (id) =>
            (await window.mri.call("get", { kind: "eventos", id })).data,
          existing.id,
        );
        assert.deepEqual(local, existing);
        console.log(
          "Originales recuperados byte a byte y evento propio intacto",
        );
        await btn("Cerrar expediente");
        await p.locator("aside [title=Dashboard]").click();
        await p.locator(".metrics").waitFor();
        assert.equal(
          await p.locator(".metric strong").first().innerText(),
          "0",
        );
        console.log(
          "Perfil receptor separado, clave incorrecta rechazada y consulta sin sobrescritura OK",
        );
        continue;
      }
      if (cycle) {
        assert.equal(
          await p.locator(".metric strong").first().innerText(),
          "1",
        );
        await p.locator('[title="Cerrar sesión"]').click();
        await p.locator("[name=password]").waitFor();
        console.log("Reapertura, cierre de sesión y persistencia OK");
        continue;
      }
      await p.locator("aside [title=Eventos]").click();
      await p.waitForTimeout(400);
      console.log(await p.locator(".heading").innerText());
      await p.screenshot({ path: out + "/eventos.png" });
      await p.locator(".heading .primary").click();
      await p.fill("[name=titulo]", "Prueba aislada de seguimiento");
      await p.fill(
        "[name=descripcion]",
        "Caso ficticio sin datos corporativos",
      );
      await p.selectOption("[name=categoria]", "Otro");
      await p.fill("dialog input", "Actividad atípica");
      await btn("Usar categoría");
      await btn("Técnica");
      await p.fill("[name=servicios]", "Servicio de prueba afectado");
      await p.screenshot({ path: out + "/tecnica.png" });
      await btn("Indicadores");
      await p.fill("[name=iocRed]", "192.0.2.15");
      await app.evaluate(({ dialog }, out) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [out + "/eventos.png"],
        });
      }, out);
      await btn("Evidencias");
      await btn("Seleccionar imágenes o archivos");
      await p.fill("[name=label0]", "Captura inicial de prueba");
      await p.locator(".proof-preview").waitFor();
      await btn("General");
      await p.fill("[name=origen]", "Simulación local");
      await btn("Fechas");
      await p.fill("[name=fechaDeteccion]", "2026-05-14T14:00");
      await btn("Guardar registro");
      await p.locator(".drawer").waitFor();
      p.on("dialog", (d) => d.accept());
      await app.evaluate(({ dialog }, out) => {
        dialog.showSaveDialog = async (_w, o) => ({
          canceled: false,
          filePath: out + "/" + o.defaultPath,
        });
      }, out);
      await btn("Informe PDF");
      await p.getByText(/Informe PDF guardado/).waitFor({ timeout: 20000 });
      await btn("Convertir a incidente");
      await p.locator(".drawer header").getByText(/INC-/).waitFor();
      await btn("Editar");
      await p.selectOption("[name=categoria]", "Malware");
      await p.selectOption("[name=categoria]", "Otro");
      await p.fill("dialog input", "Actividad atípica");
      await btn("Usar categoría");
      await btn("Indicadores");
      assert.equal(await p.inputValue("[name=iocRed]"), "192.0.2.15");
      await btn("Guardar registro");
      await p.locator(".drawer").waitFor();
      await p
        .locator(".drawer .tabs")
        .getByText("Timeline", { exact: true })
        .click();
      await p.locator(".timeline-card").nth(1).waitFor();
      assert.equal(await p.locator(".timeline-card").count(), 2);
      await p.screenshot({ path: out + "/timeline.png" });
      await app.evaluate(({ dialog }, out) => {
        dialog.showSaveDialog = async (_w, o) => ({
          canceled: false,
          filePath: out + "/" + o.defaultPath,
        });
      }, out);
      await app.evaluate(({ dialog }, out) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [out + "/tecnica.png"],
        });
      }, out);
      await p
        .locator(".drawer .tabs")
        .getByText("Evidencias", { exact: true })
        .click();
      await p.fill("[name=proofName]", "Confirmación de la alerta");
      await p.selectOption("[name=proofType]", "Alerta de seguridad");
      await btn("Seleccionar y adjuntar archivo");
      await p.locator(".evidence-item").waitFor();
      await btn("Ver imagen");
      await p.locator(".proof-preview").waitFor();
      await btn("Compartir expediente");
      secret = crypto.randomUUID();
      await p.locator(".drawer input[type=password]").first().fill(secret);
      await p.locator(".drawer input[type=password]").last().fill(secret);
      await app.evaluate(({ dialog }, out) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [out],
        });
      }, out);
      await btn("Crear carpeta cifrada");
      await p.locator(".drawer .guidance code").waitFor();
      folder = await p.locator(".drawer .guidance code").innerText();
      await p
        .locator(".drawer .tabs")
        .getByText("Timeline", { exact: true })
        .click();
      await btn("Informe PDF");
      await p.getByText(/Informe PDF guardado/).waitFor({ timeout: 18000 });
      await btn("Timeline Excel");
      await p.getByText(/Informe XLSX guardado/).waitFor();
      await btn("Cerrar detalle");
      await p.locator("aside [title=Reportes]").click();
      await app.evaluate(({ dialog }, folder) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [folder],
        });
      }, folder);
      await p.locator(".report-panel input[type=password]").fill(secret);
      await btn("Abrir carpeta recibida");
      await btn("Guardar PDF del expediente");
      await p.getByText(/Copia guardada/).waitFor();
      await btn("Cerrar expediente");
      console.log("Expediente cifrado, adjunto verificado y PDF receptor OK");
      await p.locator("aside [title=Dashboard]").click();
      await p.locator(".metrics").waitFor();
      for (const width of [1366, 1920]) {
        await p.setViewportSize({ width, height: width === 1366 ? 768 : 1080 });
        await p.screenshot({ path: out + "/panel" + width + ".png" });
        assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
      }
      console.log(
        "Alta, autenticación, evento, conversión, Timeline, PDF, Excel y panel sin conexión OK",
      );
    } catch (err) {
      await app.windows()[0]?.screenshot({ path: out + "/error.png" });
      throw err;
    } finally {
      await app.close();
    }
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
