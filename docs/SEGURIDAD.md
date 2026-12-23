# Seguridad local

Las contraseñas usan scrypt con sal aleatoria individual y comparación en tiempo constante. Cinco fallos bloquean la cuenta durante 15 minutos. Diez fallos globales bloquean el acceso temporalmente. El cambio de rol o contraseña invalida la versión de sesión. El bloqueo de Windows y la inactividad cierran la sesión.

Los registros, nombres, detalles de auditoría, configuraciones y archivos adjuntos usan AES-256-GCM. La clave aleatoria se protege en Windows con Electron safeStorage. SQLite conserva metadatos legibles, incluidos usuarios, roles, hashes de autenticación, fechas, códigos y relaciones. La protección no cubre a un administrador del sistema, malware bajo el mismo perfil ni una sesión abierta. La auditoría es de solo lectura desde la interfaz y puede ser alterada por quien controle el equipo.

Use permisos de Windows, cifrado de disco y controles de TI. Los informes y las copias exportadas son legibles. Los adjuntos se limitan a tipos permitidos y 25 MB. El hash comprueba integridad, sin determinar si un documento es seguro. La app no ejecuta adjuntos.

Referencias técnicas de [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage), [Node Crypto](https://nodejs.org/api/crypto.html) y [SQLite en Node](https://nodejs.org/api/sqlite.html).
