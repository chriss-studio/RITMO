RITMO v0.2 — agenda conectada a Supabase, versión local sin publicar

ABRIR
http://127.0.0.1:4173/v02/ en Chrome de este computador.
Desde la raíz: python3 -m http.server 4173 --bind 127.0.0.1
Para Google debe usarse esa dirección HTTP; abrir index.html como archivo no inicia la aplicación.
Código en rama local ritmo-v02-supabase-preview. No hay push ni despliegue.

OPERACIONES DISPONIBLES
- Google OAuth PKCE, identidad básica y verificación del usuario antes de consultar datos.
- Vista general de todos los calendarios, filtros por calendario, día/semana/mes/lista.
- Hoy, navegación por períodos y salto a fecha; semana comienza en lunes.
- Eventos superpuestos distribuidos en columnas. Eventos de varios días en franja superior y en cada fecha del mes. No se convierten automáticamente en repeticiones.
- Crear con + Actividad o tocando una hora. Abrir un evento para editar título, calendario, inicio/término, notas y completado.
- Arrastrar un evento con horario en escritorio para moverlo; conserva duración y redondea a 15 minutos. En móvil se edita con el formulario.
- Duplicar crea un borrador; solo se guarda al pulsar Guardar actividad.
- Pendientes sin horario: dejar ambos extremos vacíos; aparecen debajo de la agenda.
- Búsqueda por título/notas y ocultar completadas.
- Calendarios: creación, nombre y color; ajustes con ⋯, archivo y restauración.
- Archivo reversible de actividades y recuperación en Ver archivados.
- Los lectores solo consultan; propietarios y editores escriben según las políticas del servidor.
- Actualización tras guardar, botón Actualizar y consulta cada 30 segundos mientras la página es visible y no hay un editor abierto. Al volver a la ventana consulta cambios si ha pasado al menos 15 segundos.
- Las actualizaciones de actividades comparan la versión editada en la base de datos: si cambió desde otro dispositivo, se pide recargar el evento en vez de sobrescribirlo silenciosamente.
- Se paginan los datos autorizados para evitar el truncamiento de 1000 filas.
- Zona horaria del dispositivo indicada junto a los controles; marcas almacenadas en UTC.

VERIFICACIÓN
11-12-2026: 12 pruebas automáticas aprobadas (node --test tests/*.test.mjs).
Incluyen fechas/años bisiestos, límites mensuales/semanales, eventos de varios días, superposición, movimiento, guardias de permisos, validación de horario, paginación, comparación atómica, XSS y ciclo de interfaz.
Pruebas reales anteriores: login de ch.cifuentesc@gmail.com, creación/edición/completado/archivo, persistencia de sesión y datos tras recarga.
Prueba real de esta interfaz: nuevo calendario ficticio y actividad, completado desde el diálogo, archivo y restauración de actividad; calendario ficticio archivado al terminar. Sin modificar actividades reales.
Navegador: seis calendarios existentes y seis actividades autorizadas en lista; día una columna, semana siete, mes 42 celdas. Pantalla de 390px sin desbordamiento horizontal; viewport restaurado.
Servidor: sql/verify-access.sql pasó aislamiento de propietario, lector sin escritura ni escalada, editor con escritura y rechazo de tercero incluso con correo permitido falsificado en JWT. Transacción con ROLLBACK.
La API anónima rechaza lectura de profiles (HTTP 401 / 42501).
Instalación de pruebas: pnpm install --frozen-lockfile; no requiere instalar dependencias para servir la app.
SDK oficial Supabase JS 2.120.0 local con licencia MIT.

LÍMITES Y PENDIENTES
Esta es una agenda operativa en este computador. Compartirla fuera requiere publicar una vista autorizada y probar el acceso personal de Diego/otro dispositivo. No se ha publicado nada.
No incluye recurrencia automática, notificaciones en segundo plano, integración con Google Calendar/Gmail, disponibilidad combinada o módulos de proyectos/balance de la antigua versión.
Los gestos táctiles en dispositivos físicos, acceso de Diego y sincronización entre dispositivos todavía requieren prueba personal. No se afirma sincronización en tiempo real; se consulta periódicamente.
No hay uso offline con escritura: se necesita internet para guardar. Si falla, el formulario permanece abierto.
Restauración de archivados está en la interfaz; no se implementa borrado permanente.
El secreto antiguo expuesto debe mantenerse deshabilitado en Google Cloud. No se guardan credenciales OAuth ni claves administrativas aquí.

SEGURIDAD Y CONSERVACIÓN
config.js contiene solo URL y clave publicable para navegador. Nunca client_secret, service_role, sb_secret ni respaldos personales.
RLS y Before User Created son la autoridad en servidor; el filtro de interfaz es adicional.
No se importaron actividades de v0.1.1 ni se leyó o modificó su almacenamiento local.
El index.html y sw.js originales de la raíz y AZADI no se modificaron.
