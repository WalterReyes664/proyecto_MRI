# Validación de la versión 2.0.0

Pruebas realizadas en Windows x64 con datos ficticios en perfiles temporales. La instalación final se probó con el ejecutable instalado y un directorio LOCALAPPDATA exclusivo del proceso de prueba.

- Compilación Angular de producción y empaquetado NSIS y portátil completados. El instalador devolvió 0. Se comprobaron el programa instalado, la entrada de Inicio y el desinstalador.
- npm test ejecuta una prueba integrada con varias comprobaciones. Valida creación del esquema v1, alta y edición, búsqueda y filtros, alta de módulos y compromisos, conflicto de revisión, conversión idempotente, Timeline, métricas, auditor sin permisos de escritura, cambio de contraseña, recuperación, bloqueo por intentos, evidencia, rechazo de contraseña de respaldo incorrecta, restauración y copia preventiva.
- npm run test:e2e automatiza el primer inicio de Electron en desarrollo. El mismo flujo se ejecutó sobre la aplicación instalada. Con la red del navegador desactivada se probó alta inicial, acceso, creación de evento, conversión, Timeline, exportación PDF y XLSX, panel, cierre y reapertura con persistencia y salida de sesión. Los diálogos de guardado se dirigieron al directorio aislado de pruebas.
- Se revisaron capturas de 1366 × 768 y 1920 × 1080, el formulario y el Timeline. Se renderizaron y revisaron las tres páginas del PDF de ejemplo. Se reabrió el XLSX de prueba con seis filas, incluida la fila del hito.

Pendientes de validación externa o ampliada siguen la actualización entre versiones diferentes del esquema, el reinicio físico de Windows, Windows 10, todas las escalas de pantalla, la rotación automática durante varios días, archivos de gran volumen y el traslado entre dos equipos físicos. La simulación sin red del renderer no equivale a desconectar físicamente el equipo. No se acreditó certificación de seguridad ni se firmaron los binarios.

## 2.1.0

Prueba de escritorio con datos ficticios, adjunto PNG, exportación cifrada por caso, apertura de la carpeta en modo de consulta y generación de PDF en ambos extremos. Comprobar en un segundo equipo autorizado antes de la distribución operativa.

## Versión 2.3

El flujo de escritorio cubre categoría personalizada, indicadores, conversión, imágenes desde el alta y el detalle, informe individual y expediente cifrado. Ejecutar node desktop/test/seguimiento.cjs después de compilar para validar los dos módulos, solicitudes, respuestas, alertas, cierres y exportación PDF con datos aislados. Las pruebas de almacenamiento incluyen reapertura y rechazo del cierre con activos pendientes.
Se verificó la instalación 2.3.0 sobre 2.1.0. En dos perfiles temporales del mismo PC se comprobó el rechazo de una contraseña de intercambio incorrecta, la descarga y comparación byte por byte de dos imágenes y la conservación íntegra de un evento propio del receptor. Se revisaron las diez páginas de cuatro PDF de prueba. Queda pendiente validar el traspaso entre equipos físicos distintos.

## 2.4.0

Las pruebas crean dos perfiles con nombres de usuario diferentes. Se valida el rechazo de un usuario vacío, el cambio de nombre del administrador y su recuperación usando el identificador del alta original.
