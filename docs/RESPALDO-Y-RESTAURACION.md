# Respaldo y recuperación

1. Ingrese como administrador. En Configuración → Respaldar y restaurar indique una contraseña privada de 12 a 256 caracteres. Pulse Crear respaldo y guarde el archivo .mribak fuera de los datos activos.
2. Para copias periódicas seleccione carpeta, frecuencia de 1 a 168 horas y retención de 1 a 100 copias. Defina la contraseña automática y guarde. El programador revisa cada minuto mientras la aplicación está abierta. Use una carpeta exclusiva. Solo los nombres MRI-auto con fecha participan en la rotación.
3. Conserve la contraseña separada. El archivo incluye la instantánea SQLite, las evidencias y la clave de datos dentro del paquete cifrado. El contenido previo a compresión se limita a 512 MB. Compruebe periódicamente la recuperación en un perfil de pruebas autorizado.
4. En un perfil nuevo pulse Restaurar un respaldo de otro equipo. En un perfil existente use Configuración → Restaurar respaldo. Introduzca la contraseña del archivo, selecciónelo y confirme. La operación sustituye el conjunto local completo. No combina registros.
5. Se valida el cifrado, la integridad SQLite, los vínculos y los hashes de evidencias. Si hay usuarios locales se crea antes una copia preventiva en %LOCALAPPDATA%\RegistroMRI\backups con la contraseña introducida. La carpeta previous con identificador conserva los datos anteriores para contingencias. La clave restaurada se protege con el perfil de destino.
6. Inicie sesión con una cuenta del respaldo. Verifique varios códigos y evidencias. Configure nuevamente los respaldos automáticos y su carpeta. Si falla la recuperación, preserve los archivos y solicite asistencia.

Para recuperar la cuenta administradora inicial use Recuperar acceso administrativo con el código privado emitido durante el alta. Guarde el código de reemplazo. Este código no permite abrir un respaldo sin su contraseña. Sin la clave del perfil original ni una copia recuperable, los datos cifrados pueden resultar inaccesibles.
