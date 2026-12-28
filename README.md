# Registro MRI 2.4 · FEMSA Salud - MRI

Aplicación de escritorio para Windows x64. Las cuentas, registros y evidencias de cada perfil funcionan sin Internet. El instalador y la edición portátil usan la misma ubicación de datos cuando se ejecutan con el mismo usuario de Windows.

## Descargar para Windows x64

| Archivo | Para qué sirve |
| --- | --- |
| [RegistroMRI-Setup.exe](../../releases/download/v2.4.0/RegistroMRI-Setup.exe) | Instalar la aplicación y abrirla desde Inicio |
| [RegistroMRI-Portable.exe](../../releases/download/v2.4.0/RegistroMRI-Portable.exe) | Ejecutar sin instalar |
| [SHA256SUMS.txt](../../releases/download/v2.4.0/SHA256SUMS.txt) | Verificar la integridad de las descargas |

En GitHub también puede abrir **Releases → Registro MRI 2.4.0 → Assets**. Descargue solo una de las dos ediciones. **Code → Download ZIP** y **Source code** contienen los archivos de desarrollo y no incluyen los ejecutables.

## Instalar o actualizar

1. Obtenga RegistroMRI-Setup.exe y SHA256SUMS.txt de la distribución autorizada. Si ya tiene una versión anterior, cree primero un respaldo desde Configuración y cierre la aplicación.
2. Compare la huella SHA-256 del instalador con la publicada por el canal autorizado. En PowerShell, desde la carpeta de entrega, ejecute `Get-FileHash .\RegistroMRI-Setup.exe -Algorithm SHA256`. Si la huella difiere o Windows bloquea el archivo, solicite validación a TI.
3. Haga doble clic en RegistroMRI-Setup.exe y siga el asistente. Busque **Registro MRI** en Inicio. Para probar sin instalar, abra RegistroMRI-Portable.exe. Ejecute solo una edición a la vez.
4. En el primer inicio, escriba un nombre para mostrar si lo desea y elija su propio usuario de 3 a 80 caracteres. Puede usar letras sin tilde, números, punto, guion y guion bajo. Cree una contraseña de al menos 12 caracteres, repítala y pulse **Crear acceso local**. Esta primera cuenta administra la instalación. Guarde el código de recuperación fuera del equipo. En una actualización, ingrese con su cuenta existente.
5. En **Usuarios**, cree cuentas nominales y asigne el nivel mínimo necesario. Administrador gestiona cuentas, catálogos y respaldos. Analista registra operaciones. Consulta / Auditor tiene acceso de lectura y exportación. Pulse su nombre para cambiar contraseña y cierre sesión al terminar.

## Registrar un evento o incidente

1. Entre en **Eventos** para documentar una alerta en evaluación. Si ya se confirmó el incidente, puede abrir directamente **Incidentes**. Pulse **Nuevo registro**.
2. En **General**, complete el título, descripción, clasificación y responsable. Si elige **Otro**, escriba el nombre en la ventana y pulse **Usar categoría**. Puede corregirlo con **Editar** debajo del selector. Los ejemplos grises desaparecen al escribir y no se guardan.
3. En **Fechas**, documente la hora de detección y las demás fechas disponibles. Compruebe la zona horaria del registro. Para eventos, la detección es obligatoria.
4. En **Técnica**, describa los activos, servicios, cuentas y datos afectados. Distinga lo confirmado de lo que aún se investiga. En **Indicadores**, registre un IoC por línea, su origen, cuándo apareció, su verificación y las acciones tomadas. Use identificadores de cuenta sin contraseñas ni tokens.
5. En **Evaluación**, justifique la severidad según el impacto y el alcance. En incidentes complete también la respuesta y, al cerrar, acciones, causa raíz y lecciones.
6. En **Evidencias**, pulse **Seleccionar imágenes o archivos**. Revise la vista previa, cambie el nombre de cada prueba, confirme su tipo y describa qué demuestra. Se admiten hasta 20 archivos por guardado y 25 MB por archivo. Puede quitar elementos antes de guardar. Los originales deben permanecer disponibles hasta completar el guardado.
7. Pulse **Guardar registro** o Ctrl + S. Anote el código. En el detalle puede agregar nuevas pruebas, ver imágenes, verificar su integridad o exportar una copia. Las evidencias originales se conservan cifradas y se identifican por SHA-256.
8. Si la investigación lo requiere, use **Convertir a incidente** desde el evento. El incidente conserva el vínculo al evento, sus indicadores y su alcance. Los archivos del evento permanecen en el registro original y se incorporan al informe individual del incidente. Una conversión repetida abre el incidente ya vinculado.
9. En **Timeline**, añada hitos manuales con fecha real del hecho, fase y responsable. En **Actividades**, establezca compromisos y vencimientos. Use **Escalamientos** para notificaciones a contactos. Para comprobar persistencia, cierre y vuelva a abrir la aplicación y busque el código guardado.

## Seguimiento de vulnerabilidades

1. En **Tecnologías** o **Superficie expuesta**, cree o abra el hallazgo. En **Activos relacionados** agregue, si corresponde, los equipos, aplicaciones o dominios, con su identificador, estado y comentario individual. Un hallazgo con activos abiertos requiere actualizar esos activos antes de marcarlo como solucionado.
2. Use **Seguimiento → Registrar seguimiento**. Seleccione el estado y, si corresponde, la próxima revisión. Pendiente y Bloqueada se muestran en rojo, En revisión en ámbar, En curso en azul y Solucionada o Mitigada en verde. El contador utiliza días calendario de Santiago desde el reporte. Se detiene al cerrar y comienza un nuevo período al reabrir.
3. Elija Solicitud enviada, Recordatorio, Respuesta recibida, Actualización o Validación técnica. Identifique a la persona o equipo y describa el resultado. Guarde para agregar una entrada con autor y fecha. Los mensajes se registran manualmente. Una respuesta no cierra el hallazgo.
4. En el panel consulte los totales de ambos módulos. Use **Sin resolver** o **Esperando respuesta** para priorizar pendientes. La lista avisa si ya pasó la fecha de revisión. El detalle conserva la cronología y el PDF incluye los activos y movimientos.

## Informes, intercambio y recuperación

- En el detalle elija **Informe PDF** para el expediente individual con fichas y anexos de imagen. Los adjuntos no visuales se enumeran con su identificación y huella. Para conservar los originales use la carpeta cifrada. Las exportaciones PDF y Excel quedan legibles.
- Para enviar una copia a otra persona autorizada, pulse **Compartir expediente** y elija una contraseña de intercambio. Entregue la carpeta creada y comunique la contraseña por separado. En el equipo receptor abra **Reportes → Abrir carpeta recibida**. Esta consulta no altera la base local. Para comunicar cambios genere una nueva copia. [Guía de intercambio](COMPARTIR-REGISTROS.md).
- Los registros activos están en `%LOCALAPPDATA%\RegistroMRI\data`. No distribuya esa carpeta. Para recuperar una instalación completa use **Configuración → Crear respaldo** y guarde el archivo .mribak y su contraseña por separado. Restaurar reemplaza los registros y cuentas locales. [Pasos de recuperación](docs/RESPALDO-Y-RESTAURACION.md).

## Desarrollo y verificación local

Abra en VS Code la carpeta que contiene package.json y frontend. Utilice Node.js 24 x64, npm y Git. Las dependencias de desarrollo se instalan por separado. Desde la raíz ejecute en PowerShell

```powershell
npm ci
npm --prefix frontend ci
npm run build:ui
npm test
npm run test:e2e
$env:MRI_TEST_DATA = Join-Path $env:TEMP 'RegistroMRI-Desarrollo'
npm start
```

Una vez cerrada la aplicación, ejecute `npm run package:win` para generar el instalador, el portátil y SHA256SUMS.txt. Pruebe el instalador en un perfil aislado antes de distribuirlo. La compilación puede requerir acceso a Internet. [Desarrollo](docs/DESARROLLO-VSCODE.md) · [Pruebas](docs/PRUEBAS.md) · [Seguridad](docs/SEGURIDAD.md).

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
