# Registro MRI 2.1 · Uso local e intercambio de expedientes

## Abrir en este PC

Busque Registro MRI en Inicio. Para instalar en otro equipo aprobado utilice RegistroMRI-Setup.exe. Cada instalación usa sus propias cuentas. La persona que recibe la copia debe configurar una contraseña propia en su primer inicio. El identificador inicial de administrador es walter.reyes en un perfil nuevo. En Usuarios puede crear cuentas nominales de Consulta / Auditor.

## Enviar un expediente

1. Guarde el registro y abra su detalle. Para incluir el evento de origen, los hitos, compromisos y escalamientos asociados, abra el incidente principal.
2. Revise el alcance del expediente, los destinatarios autorizados, la clasificación y todos los adjuntos. Los datos escritos en texto libre y las pruebas originales se incluyen sin ocultar.
3. Pulse Compartir expediente y confirme una contraseña de intercambio de 12 a 256 caracteres, diferente de la de inicio de sesión.
4. Pulse Crear carpeta cifrada. Elija una carpeta local, por ejemplo Documentos. La aplicación indica la ruta de la carpeta MRI creada. Entregue solo esa carpeta mediante el canal autorizado. Facilite la contraseña por separado.
5. Cada exportación es una copia del estado en esa fecha. Para actualizar al destinatario genere otra copia. No hay sincronización en vivo.

## Recibir en otro equipo

1. Copie la carpeta MRI recibida a una ubicación local autorizada. Puede quedar en cualquier carpeta legible. Debe contener Registro.mri y LEEME.txt.
2. Abra la versión 2.1 o compatible e ingrese con su acceso local. En Reportes escriba la contraseña de intercambio y pulse Abrir carpeta recibida. Seleccione la carpeta que contiene Registro.mri.
3. Consulte los campos, los vínculos y las pruebas verificadas. Puede guardar el PDF y los archivos originales por separado. Las copias exportadas quedan legibles. Cierre el expediente al terminar.

La consulta no sustituye ni combina las bases locales. No comparta la carpeta data, las cuentas, el código de recuperación ni el respaldo administrativo .mribak. El respaldo es para restaurar una instalación completa y puede reemplazar sus registros. La carpeta de consulta excluye las cuentas, hashes de inicio, claves del perfil y registros ajenos al caso. Incluye los nombres de responsables y autores del expediente.

## Informes y pruebas

En el detalle pulse Informe PDF. El PDF individual recoge los campos con datos, identifica los archivos por nombre, tamaño, autor, fecha y SHA-256 e incorpora las imágenes compatibles como anexos. Los adjuntos no visuales se enumeran y se recuperan en su formato original desde la carpeta cifrada. El límite de adjuntos por expediente compartido es 125 MB en total y 25 MB por archivo. Evite abrir archivos no confiables.

Los datos activos están en %LOCALAPPDATA%\RegistroMRI\data. No necesitan estar junto al instalador. El acceso directo del Escritorio apunta a la carpeta local C:\Users\walte\Desktop\ProyectoMRIFEMSA.
