# Almacenamiento y migraciones

La carpeta %LOCALAPPDATA%\RegistroMRI\data contiene mri.sqlite, key.bin y evidence. SQLite usa WAL, claves foráneas y transacciones BEGIN IMMEDIATE. No copie archivos en uso. Utilice el respaldo integrado.

La migración inicial crea users, records, counters, audit, evidence, settings y migrations. PRAGMA user_version controla la versión. Se rechaza una versión posterior. Antes de modificar el esquema agregue una migración transaccional, pruebe la actualización con una copia ficticia y valide integrity_check y foreign_key_check.

records agrupa entidades por kind con contenido cifrado. Los enlaces parent_id, source_event, author y evidence.record_id son claves foráneas. Responsables y contactos del contenido se validan en la aplicación. source_event y operation_key son únicos. counters asigna un número por tipo y año de Santiago. rev detecta ediciones obsoletas. El archivo lógico conserva trazabilidad y bloquea el archivado con relaciones activas. Los filtros descifran registros en memoria, lo que limita el rendimiento con grandes volúmenes.
