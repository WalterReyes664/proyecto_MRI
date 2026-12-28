# Desarrollo en Visual Studio Code

Abra la raíz del proyecto en VS Code. Use Node.js 24 x64 con npm y Git. Angular Language Service y el depurador JavaScript de VS Code son útiles. La versión de Node comprobada fue 24.22.3.

Copie la dirección HTTPS desde Code en GitHub y ejecute `git clone URL_COPIADA`. En la copia local compruebe `git branch --show-current`. La rama de trabajo es feature/mri-desktop-local-v2.

Desde la raíz, en PowerShell con Node y npm disponibles, ejecute en orden

```powershell
npm ci
npm --prefix frontend ci
npm run build:ui
npm test
npm run test:e2e
npm run test:seguimiento
$env:MRI_TEST_DATA = Join-Path $env:TEMP 'MRI-desarrollo'
npm start
```

Cierre la ventana antes de volver a compilar. Para generar ambos ejecutables ejecute `npm run build:ui` y `npm run package:win`. La primera instalación de dependencias y herramientas de empaquetado requiere red. La aplicación compilada funciona localmente.

En desarrollo use puntos de interrupción en desktop/main.cjs y herramientas de Angular en el renderer. Revise la salida de compilación y los errores del proceso principal. Para inspeccionar solo la base de pruebas abra MRI-desarrollo/data/mri.sqlite con un visor SQLite de solo lectura tras cerrar la aplicación. Consulte PRAGMA user_version, PRAGMA foreign_key_check y SELECT kind,count(*) FROM records GROUP BY kind. El contenido sensible se consulta desde la aplicación. Nunca depure con una base de operaciones.

## Actualizar el código en GitHub

Para obtener el proyecto, copie su URL desde **Code → HTTPS** y ejecute `git clone URL_COPIADA`. Abra la carpeta clonada en VS Code. Desde una copia clonada, confirme con `git remote -v` que origin corresponde a su repositorio. Revise la rama y las modificaciones antes de subirlas.

```powershell
git branch --show-current
git status --short
git diff --check
git add -p
git diff --cached
git commit -m "Actualizar Registro MRI"
git push --dry-run origin HEAD
git push origin HEAD
```

Para archivos nuevos use `git add -- ruta-del-archivo` y compruebe lo preparado. Evite incluir bases, contraseñas, registros, evidencias, respaldos, informes o datos personales. Si el remoto tiene otro nombre, sustituya origin por el destino verificado. No fuerce el envío.

Para distribuir una nueva versión, compruebe las pruebas y los hashes, cree la etiqueta de versión en el commit validado y use **Releases → Draft a new release**. Adjunte ambos ejecutables y SHA256SUMS.txt, publique y pruebe las descargas. Actualice los enlaces de esta guía al cambiar de versión.

## Preparar el ZIP de GitHub

Después de generar y validar el instalador en Windows x64, ejecute `node scripts/package-zip.cjs`. El script usa el compilador de .NET Framework, genera el ejecutable de la raíz y distribuye los datos en partes de 40 MiB. Compruebe que no queden partes de versiones anteriores. Incluya el ejecutable y la carpeta instalacion juntos en el commit. Pruebe el ZIP extraído con `Start-Process ".\Instalar Registro MRI.exe" -ArgumentList "--verificar" -Wait -PassThru`. El código de salida 0 confirma la huella del instalador sin instalarlo. Los ZIP de etiquetas anteriores conservan su contenido original.
