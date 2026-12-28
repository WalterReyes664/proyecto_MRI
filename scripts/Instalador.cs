using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

[assembly: AssemblyTitle("Instalar Registro MRI")]
[assembly: AssemblyVersion("VERSION_MRI")]

internal static class Instalador
{
    [STAThread]
    private static int Main(string[] args)
    {
        bool verify = args.Length == 1 && args[0] == "--verificar";
        string temp = Path.Combine(Path.GetTempPath(), "MRI-" + Guid.NewGuid().ToString("N"));
        string setup = Path.Combine(temp, "RegistroMRI-Setup.exe");
        try
        {
            Directory.CreateDirectory(temp);
            using (var output = new FileStream(setup, FileMode.CreateNew, FileAccess.Write))
            {
                for (int i = 1; i <= PART_COUNT; i++)
                {
                    string part = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,
                        "instalacion", "RegistroMRI." + i.ToString("D3"));
                    using (var source = File.OpenRead(part))
                        source.CopyTo(output);
                }
            }
            using (var input = File.OpenRead(setup))
            using (var sha = SHA256.Create())
            {
                string digest = BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "");
                if (digest != "EXPECTED_HASH")
                    throw new InvalidDataException("Los archivos de instalación están dañados o incompletos.");
                if (verify) return 0;
                var start = new ProcessStartInfo(setup) { WorkingDirectory = temp, UseShellExecute = false };
                using (var installer = Process.Start(start))
                {
                    installer.WaitForExit();
                    if (installer.ExitCode != 0)
                        throw new InvalidOperationException("El asistente terminó con código " + installer.ExitCode + ".");
                }
            }
            return 0;
        }
        catch (Exception e)
        {
            if (!verify)
                MessageBox.Show("No se pudo instalar Registro MRI.\n\nExtraiga el ZIP completo y mantenga la carpeta instalacion junto al ejecutable. Si el equipo bloquea la instalación, consulte a TI.\n\n" + e.Message,
                    "Registro MRI", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        finally
        {
            try { File.Delete(setup); Directory.Delete(temp); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }
}
