# Arquitectura local

Angular 18 presenta formularios definidos en desktop/schema.cjs. Electron 43 sirve recursos empaquetados desde mri://app. El proceso principal valida origen y sesión, serializa solicitudes IPC, controla los diálogos nativos y escribe en disco. El renderer utiliza sandbox, aislamiento de contexto y acceso limitado mediante preload.cjs. No existe un servidor de aplicación ni sincronización entre equipos.

Store gestiona SQLite y autorización. files.cjs protege adjuntos y respaldos. reports.cjs prepara HTML para impresión y ExcelJS para XLSX. Luxon interpreta zonas. Node integrado ejecuta las operaciones criptográficas. Las dependencias se distribuyen dentro del paquete.

Las métricas son medias de intervalos válidos en horas. Detección resta ocurrencia a detección. Contención, recuperación y resolución restan detección a la fecha correspondiente, usando cierre para resolución. Se omiten pares incompletos o negativos y se informa el tamaño de muestra. Abierto significa distinto de CERRADO. Los compromisos pendientes excluyen Completado y Cancelado.
