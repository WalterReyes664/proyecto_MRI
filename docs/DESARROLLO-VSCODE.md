# Desarrollo en Visual Studio Code

Abra la carpeta ProyectoMRIFEMSA del Escritorio local en Archivo → Abrir carpeta. Use Node.js 24 x64 con npm y Git. Angular Language Service y el depurador JavaScript de VS Code son útiles. La versión de Node comprobada fue 24.22.3.

Una vez disponible en un repositorio privado autorizado, clone con `git clone --single-branch --branch feature/mri-desktop-local-v2 URL_PRIVADA ProyectoMRIFEMSA`. En la copia local compruebe `git branch --show-current`. La rama de trabajo es feature/mri-desktop-local-v2.

Desde la raíz, en PowerShell con Node y npm disponibles, ejecute en orden

```powershell
npm ci
npm --prefix frontend ci
npm run build:ui
npm test
npm run test:e2e
$env:MRI_TEST_DATA = Join-Path $env:TEMP 'MRI-desarrollo'
npm start
```

Cierre la ventana antes de volver a compilar. Para generar ambos ejecutables ejecute `npm run build:ui` y `npm run package:win`. La primera instalación de dependencias y herramientas de empaquetado requiere red. La aplicación compilada funciona localmente.

En desarrollo use puntos de interrupción en desktop/main.cjs y herramientas de Angular en el renderer. Revise la salida de compilación y los errores del proceso principal. Para inspeccionar solo la base de pruebas abra MRI-desarrollo/data/mri.sqlite con un visor SQLite de solo lectura tras cerrar la aplicación. Consulte PRAGMA user_version, PRAGMA foreign_key_check y SELECT kind,count(*) FROM records GROUP BY kind. El contenido sensible se consulta desde la aplicación. Nunca depure con una base de operaciones.
