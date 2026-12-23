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
  for (let cycle = 0; cycle < 2; cycle++) {
    const app = await _electron.launch({
      args: [process.cwd()],
      env: { ...process.env, MRI_TEST_DATA: dir },
      timeout: 90000,
    });
    try {
      const p = await app.firstWindow({ timeout: 45000 });
      p.setDefaultTimeout(8000);
      p.on("pageerror", (e) => console.error(e.message));
      await p.context().setOffline(true);
      await p.locator("[name=password]").waitFor();
      const btn = (t) =>
        p.getByRole("button", { name: t, exact: true }).first().click();
      if (!cycle) {
        await p.screenshot({ path: out + "/inicio.png" });
        await p.fill("[name=password]", password);
        await p.fill("[name=repeat]", password);
        await btn("Crear acceso local");
        await btn("Ya guardé el código");
      }
      await p.fill("[name=password]", password);
      await btn("Ingresar");
      await p.locator(".metrics").waitFor();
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
      await p.selectOption("[name=categoria]", "Phishing");
      await p.fill("[name=origen]", "Simulación local");
      await btn("Fechas");
      await p.fill("[name=fechaDeteccion]", "2026-05-14T14:00");
      await btn("Guardar registro");
      await p.locator(".drawer").waitFor();
      p.on("dialog", (d) => d.accept());
      await btn("Convertir a incidente");
      await p.locator(".drawer header").getByText(/INC-/).waitFor();
      await p
        .locator(".drawer .tabs")
        .getByText("Timeline", { exact: true })
        .click();
      await p.locator(".timeline-card").waitFor();
      await p.screenshot({ path: out + "/timeline.png" });
      await app.evaluate(({ dialog }, out) => {
        dialog.showSaveDialog = async (_w, o) => ({
          canceled: false,
          filePath: out + "/" + o.defaultPath,
        });
      }, out);
      await btn("Informe PDF");
      await p.getByText(/Informe PDF guardado/).waitFor({ timeout: 18000 });
      await btn("Timeline Excel");
      await p.getByText(/Informe XLSX guardado/).waitFor();
      await btn("Cerrar detalle");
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
