# Instalación en Windows x64

1. Descargue la edición deseada desde Releases → Assets del repositorio. Para probar con doble clic elija RegistroMRI-Portable.exe. La extracción inicial puede tardar. Para uso diario ejecute RegistroMRI-Setup.exe y siga el asistente por usuario.
2. Abra Registro MRI desde Inicio o el acceso directo. Ambas opciones utilizan la misma carpeta del perfil de Windows. Cierre una antes de abrir la otra.
3. Elija un usuario y una contraseña propia de al menos 12 caracteres. Guarde el código privado que aparece una sola vez y confirme. Inicie sesión con la contraseña elegida.
4. Cree un evento, anote su código y cierre. Desconecte Internet, abra de nuevo y busque ese código.
5. Puede desinstalar desde Aplicaciones instaladas en Windows. Cree un respaldo antes de desinstalar o actualizar.

## Otro equipo autorizado

Solicite a TI la validación del ejecutable sin firma, su versión, origen, hash y uso previsto. Distribuya por un canal autorizado solo el instalador o portátil y SHA256SUMS.txt. Compare el resultado de `Get-FileHash .\RegistroMRI-Setup.exe -Algorithm SHA256` con la huella recibida por un canal confiable. Respete los bloqueos del equipo. Windows x64 requiere permisos de ejecución y escritura del perfil. Valide la versión de Windows de destino con TI.

Para comenzar vacío use un perfil sin datos previos. Para trasladar información autorizada use un respaldo cifrado y comunique su contraseña por separado. Evite copiar el proyecto, claves, archivos SQLite, credenciales o datos de pruebas.
