// Centro de ayuda, Términos de uso y Política de privacidad (español). Misma estructura que zh-TW.js: secciones con los mismos id, en el mismo orden y con el mismo número de bloques.

export default {
  help: {
    title: 'Centro de ayuda',
    updated: 'Última actualización: 27 de diciembre de 2026 (desde Noureon 20.4.0)',
    intro: [
      'Noureon es una aplicación web que reúne modelos de IA de muchos proveedores en un solo espacio de trabajo: chat con varios modelos, Consejo de modelos, investigación profunda, archivos y presentaciones, generación de imágenes, extensiones (habilidades, herramientas de línea de comandos y conectores), memoria y sincronización en la nube. Todo funciona en el navegador y se puede instalar como aplicación. Esta página explica cómo funciona cada función, adónde van tus datos y qué hacer cuando algo falla.',
      'Si no encuentras la respuesta, escribe a support@noureon.com (lo que conviene incluir está en «Contacto e informe de problemas», al final). Los Términos de uso y la Política de privacidad son documentos aparte; léelos antes de usar las funciones en la nube.'
    ],
    sections: [
      {
        id: 'start',
        h: '1. Primeros pasos',
        blocks: [
          'Noureon no ofrece crédito de modelos ni revende su uso: tú aportas una clave de API de cada proveedor que quieras usar y liquidas el coste directamente con el proveedor. El camino más corto:',
          [
            'En la página de inicio de sesión, escribe un nombre y una contraseña para crear una «cuenta local»: sus datos se quedan en este navegador. También puedes vincular un correo o una cuenta de Google en Ajustes → Usuario para usar una cuenta en la nube y la sincronización.',
            'Ve a Ajustes → Gestión de modelos, busca la gestión de claves de API e introduce la clave de al menos un proveedor: Google Gemini, OpenRouter (una clave abre todos los modelos que enruta), NVIDIA (modelos gratuitos) u OpenCode Go (una suscripción cuya clave abre sus modelos). Configura solo los que vayas a usar.',
            'De vuelta en el chat, elige un modelo junto al cuadro de mensaje, escribe un mensaje y envíalo. Sin clave, el cuadro de mensaje te recuerda que primero la añadas en Ajustes.'
          ],
          'Por defecto las claves se quedan en tu navegador y no se suben. Solo si eliges que las respuestas las haga el servidor se envían, cifradas y de forma temporal, al servidor de Noureon (consulta «Ejecución en el servidor» y la Política de privacidad). No envíes nunca una clave, una contraseña de sincronización ni datos de recuperación a nadie, tampoco al soporte.'
        ]
      },
      {
        id: 'accounts',
        h: '2. Cuentas, inicio de sesión y recuperación',
        blocks: [
          [
            'Cuenta local: se crea en la página de inicio de sesión con un nombre y una contraseña; sus datos viven solo en este navegador. Si borras los datos del navegador o cambias de navegador o de dispositivo, no los verás, así que exporta una copia de seguridad de vez en cuando.',
            'Cuenta en la nube: vincula un correo (contraseña de al menos 8 caracteres, que se verifica desde tu bandeja de entrada) o una cuenta de Google; puedes vincular ambos. Necesitas una cuenta en la nube para la sincronización, la ejecución en el servidor, el almacenamiento de habilidades en la nube y las credenciales seguras.',
            'El registro, el inicio de sesión y la recuperación de contraseña muestran una comprobación anti-bots de Cloudflare Turnstile, que frena los abusos automatizados.',
            'Seguridad e inicio de sesión (Ajustes → Seguridad e inicio de sesión): la contraseña de acceso, la contraseña de sincronización, las llaves de acceso, una app de autenticación, «Proteger las claves de este dispositivo» y los dispositivos con sesión iniciada están en esta página. Una llave de acceso recupera una contraseña de sincronización olvidada y también puede desbloquear tus claves a diario; una app de autenticación pide seis dígitos antes de un cambio importante; la lista de dispositivos con sesión iniciada muestra dónde has entrado y cierra la sesión de un dispositivo o de todos. Un cambio importante en la contraseña de sincronización o en las llaves de acceso te pide confirmar una vez (con los seis dígitos si hay una app de autenticación, si no con tu llave de acceso) y no se vuelve a preguntar durante 10 minutos; cerrar la sesión de un dispositivo no pide otra confirmación, pero cada cierre se te avisa por correo.'
          ],
          'Contraseña de inicio de sesión olvidada: elige «olvidé mi contraseña» en la pantalla de inicio; llega un código de 8 dígitos a tu bandeja, lo introduces y estableces una contraseña nueva. Contraseña de sincronización olvidada: elige «olvidé la contraseña de sincronización» en Ajustes → Seguridad e inicio de sesión y recupérala con una llave de acceso. No se envía nada por correo. Sin llave de acceso solo queda empezar de nuevo: las claves de API guardadas en la nube se borran y las introduces otra vez. También recibes un correo cuando se añade un método de inicio de sesión (por ejemplo, Google) o se cambia la contraseña; si no fuiste tú, cambia la contraseña de inmediato y avísanos.',
          'Para eliminar una cuenta en la nube y todo lo que contiene, escribe a support@noureon.com desde el correo con el que te registraste; lo gestionamos según las reglas de conservación y eliminación de la Política de privacidad.'
        ]
      },
      {
        id: 'chat',
        h: '3. Chat y organización',
        blocks: [
          [
            'Elegir un modelo: el selector junto al cuadro de mensaje lista todos los modelos disponibles (ahora 75 opciones de 18 proveedores), con búsqueda y agrupación por proveedor; los modelos que admiten niveles de razonamiento muestran un control deslizante. En el teléfono, el modelo y su nivel son un solo botón: abre un control deslizante grande, y el nombre sobre él abre la lista de modelos. Mantén pulsado el botón de enviar para enviar con otro nivel de razonamiento: desliza hasta él y suelta (el chat conserva ese nivel); fuera de la columna no se elige nada, y la cierras con ✕ o tocas un nivel para enviar.',
            'El cuadro de mensaje: pega texto, adjunta archivos, haz una foto, elige una habilidad con / y, con @, una función (búsqueda, investigación profunda…), un conector en el que hayas iniciado sesión o una herramienta de línea de comandos. El cuadro se puede ampliar a una ventana grande. Pulsa el micrófono para hablar: ■ pone lo dicho como texto en el cuadro, ↑ lo envía y ✕ cancela.',
            'Enviar mientras responde: con texto en el cuadro de mensaje, Enviar hace lo que elegiste en Ajustes → Accesibilidad (guiar por defecto). Guiar entrega tu mensaje a la respuesta en curso: primero aparece en una burbuja atenuada, y el modelo lo ve la próxima vez que termina de usar una herramienta. La respuesta se parte entonces ahí: lo que hizo hasta ese momento (búsquedas, razonamiento, pasos) queda como un mensaje de respuesta propio, tu mensaje le sigue como un mensaje normal (puedes editarlo) y el modelo continúa en un nuevo mensaje de respuesta. El mensaje puede llevar imágenes, vídeos, otros archivos o una cita, tantos como quieras; el modelo los recibe como con cualquier mensaje. Si la respuesta no usa herramientas o se hace en este dispositivo, o si los archivos son demasiado grandes en total, el mensaje se envía al instante: la respuesta se detiene (lo escrito se queda). En cola envía al terminar la respuesta, y enviar ya detiene la respuesta y envía de inmediato. Con el cuadro vacío, el botón es «Detener». Debajo de un mensaje que aún espera (en uno en cola, en su etiqueta sobre el cuadro) está Enviar ya: detiene la respuesta (lo escrito se queda) y envía de inmediato lo que espera. Un mensaje guiado que el modelo no llegó a ver se envía como el mensaje siguiente cuando termina la respuesta.',
            'Gráficos y paneles interactivos: además de texto, una respuesta puede incluir gráficos, tarjetas y paneles que puedes manejar, por ejemplo para dividir una cuenta, comparar, planear un viaje, hacer un cuestionario o probar una simulación. El modelo decide según tu pregunta si hace falta uno y qué aspecto tiene; también puedes pedir «un panel que pueda ajustar». Los números y opciones que ajustas se guardan con la conversación, también en tus otros dispositivos, y cuando sigues preguntando el modelo sabe lo que muestra el panel. Si un panel no funciona, se pide una vez al modelo que lo corrija; si no basta, pulsa «Reintentar». Si prefieres sobre todo texto, elige «Conciso» en Ajustes → Personalización → Respuestas visuales.',
            'Fotos en los paneles interactivos: con una clave de Tavily o TinyFish, un panel puede mostrar fotos de la web. Toca una foto para ampliarla y pasar a la siguiente, también donde eliges algo: la foto se amplía y el texto de al lado selecciona; el nombre del sitio, arriba, abre la página de la que procede, el botón de arriba a la derecha la descarga, y en el cuadro de abajo puedes preguntar por la foto en la conversación actual. Las fotos se miran antes de mostrarlas: lo hace el modelo de criterio si su clave está configurada y, si no, el modelo de la respuesta cuando puede ver imágenes; si ninguna es correcta, no se muestra ninguna. Las fotos encontradas se guardan con la conversación y no se vuelven a buscar. Con Tavily cada foto gasta una búsqueda de tu cuota, 6 como máximo por respuesta; con TinyFish, 12 como máximo. Sin clave, o si no se encuentra nada, simplemente no hay foto.',
            'Nouras: asistentes de IA reutilizables con su propio nombre, descripción, instrucciones y avatar. Elige Nouras oficiales en la tienda, crea los tuyos, propón un Noura nuevo o comparte uno con otra persona mediante transferencia directa entre dispositivos.',
            'Proyectos, archivo y papelera: las conversaciones pueden ir a proyectos (con color e icono propios y con instrucciones que sigue cada conversación del proyecto y con fuentes: textos y archivos (un archivo se guarda tal cual, en tu navegador y, si la sincronización está activada, en tu almacenamiento en la nube; un archivo de texto se guarda como texto; y los archivos de Google Drive que elijas con el selector oficial de Google, que la página solo puede leer para los archivos elegidos), que puede usar cada conversación del proyecto), archivarse o moverse a la papelera; puedes seleccionar y mover varias a la vez; la papelera permite restaurar o eliminar para siempre.',
            'Chat temporal: lo usas y te vas; no queda ningún registro, y la respuesta se hace en tu dispositivo, nunca en el servidor.',
            'Buscar en el historial: por palabra clave del título, palabra clave del contenido o lenguaje natural; una línea de tiempo permite saltar a un mensaje de una conversación larga.',
            'Panel personal: total de conversaciones, número de proyectos, modelo más usado, reparto de uso por modelo y distribución de mensajes en el tiempo, todo calculado en tu dispositivo.',
            'Funciones inteligentes: en Ajustes puedes activar o desactivar el «nombre automático de conversaciones» y la «búsqueda inteligente».',
            'Compartir una conversación: en el menú de una conversación elige «Compartir conversación», luego «Solo lectura» o «Se puede continuar» (quien haya iniciado sesión con una cuenta en la nube puede seguirla con sus propias claves; la conversación pasa a ser suya al enviar el primer mensaje), marca «Mostrar mi nombre» si quieres, y copia el enlace. Quien no ha iniciado sesión la lee en una página aparte; quien sí, la ve en su propia aplicación; al abrir tu propio enlace vuelves a la conversación. El enlace muestra la conversación tal como estaba al pulsar el botón; «Actualizar enlace» la rehace con el contenido actual y «Dejar de compartir» hace que el enlace deje de funcionar al instante. La memoria, las instrucciones de una Noura y tus claves nunca se comparten. Puede haber como máximo 30 enlaces activos a la vez, y necesitan una cuenta en la nube. Las conversaciones que compartes no llevan marca en la barra lateral; una conversación que continuaste desde el enlace de otra persona lleva un pequeño icono de enlace antes del título, para siempre. Un enlace denunciado por varios lectores se pone en pausa: «Contenido compartido» lo muestra en pausa hasta que se revise y se restablezca o se elimine. Los paneles interactivos aparecen tal como los ajustaste; quien los lee puede manejarlos por su cuenta sin cambiar tu conversación.',
            'Proyectos compartidos: en el menú de un proyecto elige «Compartir proyecto» para invitar hasta a 100 personas, con un enlace (elige antes su rol: editor o miembro de chat) o por correo (una invitación enviada desde la dirección oficial de Noureon, 20 por persona y hora como máximo, con el número restante a la vista). Cada miembro puede leer todas las conversaciones del proyecto y crear una rama de cualquiera en una conversación propia (una rama copia la conversación hasta el mensaje que elijas y nunca cambia la original); cada conversación tiene un único autor. El propietario y los editores escriben las instrucciones y las fuentes del proyecto; los miembros de chat las leen. Compartir un proyecto activa la memoria del proyecto, una sola lista para todos los miembros: las notas del proyecto se guardan en la cuenta del propietario; el propietario y los editores las escriben (a mano y con el aprendizaje automático de sus respuestas), los miembros de chat solo las leen; en un proyecto compartido, una respuesta también puede consultar las conversaciones pasadas de todos sus miembros. El propietario puede renovar el enlace (los antiguos dejan de funcionar), quitar miembros o eliminar el proyecto; un miembro puede salir y puede hacer un proyecto propio con las conversaciones que escribió allí. En un proyecto compartido, «Compartir conversación» copia un enlace que solo pueden abrir los miembros. El propietario y los editores también pueden cambiar el nombre, el icono y el color del proyecto; solo el propietario lo elimina. Cada conversación se queda en la cuenta de su autor: el propietario puede sacar del proyecto la conversación de otro miembro (vuelve al historial del autor) pero no puede borrarla. Cuando un miembro se va, elige si el proyecto conserva una copia de lo que escribió allí (una copia para el propietario, que puede borrarla); cuando el propietario expulsa a un miembro, elige el propietario. En ambos casos lo que la persona escribió se queda en su propio historial, y las fuentes que añadió se quedan en el proyecto (al expulsar a un miembro, el propietario también puede elegir eliminar los archivos que ese miembro añadió).',
            'Un chat nuevo en el teléfono: cuando el chat termina con una respuesta, baja hasta el final y sigue tirando hacia arriba; suelta cuando el anillo esté lleno y se abre un chat nuevo, listo para escribir. Si vuelves atrás antes de soltar, no pasa nada.',
            'Fijar: los Nouras, proyectos, chats y espacios se pueden fijar (mantén pulsado en el teléfono, «⋯» en el ordenador). Lo fijado se reúne arriba en el menú de la izquierda, por tipo. Arrastra para ordenar los tipos o las cosas de un mismo tipo; lo que dejas de fijar vuelve a su sitio de antes.'
          ]
        ]
      },
      {
        id: 'council',
        h: '4. Consejo de modelos',
        blocks: [
          'El Consejo de modelos hace que de 2 a 5 modelos den cada uno su opinión sobre la misma pregunta, y un sintetizador que eliges escribe una sola respuesta.',
          [
            'Modo consenso: cada miembro responde de forma independiente y el sintetizador lo reúne. Modo debate: los miembros responden primero por separado, luego revisan tras leerse entre sí, y el sintetizador escribe la conclusión.',
            'La respuesta incluye una tabla de «consenso y diferencias»: quién estuvo de acuerdo, quién se reservó y cómo se resolvió.',
            'Con la búsqueda web activada, cada miembro busca en la web y abre páginas por sí mismo (Gemini con la búsqueda propia de Google), con los mismos límites que una respuesta; también puede cargar tus habilidades y, cuando el consejo se celebra en el servidor, leer tus conectores con las herramientas de lectura que pusiste en «Permitir». Los miembros solo leen: no cambian nada. Las páginas que encuentran comparten una sola numeración, así que el [1] de la respuesta es la misma página para todos. Los adjuntos que un miembro no puede leer los convierte antes en un paquete de texto el modelo de «traducción de documentos del consejo» que fijas en Ajustes.',
            'El sintetizador escribe la respuesta como una respuesta normal: puede crear archivos y ejecutar Python (en modo Avanzado), usar herramientas de línea de comandos y conectores que cambian cosas, cada uno preguntado según tus ajustes. No vuelve a buscar: parte de lo que encontraron los miembros. Una presentación que crea pasa la revisión visual, hecha con el sintetizador, como en una respuesta.',
            'Mientras el consejo trabaja ves una línea de tiempo: las etapas (respuestas, debate, respuesta final) con su duración y lo que hace cada miembro; toca un miembro para ver qué buscó y leyó. Al terminar, la respuesta conserva una línea, «3 miembros debatieron · 1m 20s», que abre la línea de tiempo.',
            'Un conjunto de miembros se puede guardar como grupo y aplicarse después.',
            'Por defecto el consejo se celebra en el servidor de Noureon y termina aunque cierres la página; si eliges ejecutar solo en tu dispositivo, se celebra en el navegador. Cada llamada a un modelo espera como máximo 30 minutos; un miembro que se queda sin tiempo cuenta como fallido y los demás continúan.'
          ]
        ]
      },
      {
        id: 'research',
        h: '5. Investigación profunda',
        blocks: [
          'La investigación profunda sirve para preguntas que exigen buscar mucho y obtener un informe con sus fuentes. Se inicia desde el menú del cuadro de mensaje.',
          [
            'Primero el plan: el modelo redacta un plan de investigación (hasta 8 puntos) y empieza una cuenta atrás de 60 segundos en la que puedes cambiar los puntos; mientras editas, espera como máximo 10 minutos. Al acabar la cuenta atrás empieza sola.',
            'Punto por punto: por cada punto busca, lee páginas, contrasta y toma notas. Una investigación usa como máximo unas 300 llamadas (búsquedas, páginas abiertas, consultas dentro de una página) y como máximo 60 minutos de tiempo de investigación.',
            'Progreso visible: la tarjeta muestra en directo los puntos terminados, el porcentaje, el número de búsquedas y el tiempo empleado, y puedes abrir las fuentes y la actividad.',
            'Puedes pausar, detener o enviar un mensaje con instrucciones adicionales; una pausa dura como máximo 2 horas; la investigación entera, como máximo unas 2,5 horas.',
            'La investigación se ejecuta en el servidor de Noureon: cierra la pestaña o bloquea el teléfono y, al volver, el resultado ya está en la conversación. Tras un reinicio del servidor continúa desde su último punto de control.',
            'El resultado es un informe con citas y gráficos: vista previa en el chat o lectura a pantalla completa (índice, tarjetas de citas, paneles de fuentes y actividad) y exportación a PDF, Word o Markdown; el archivo se crea en el momento de exportar.'
          ],
          'La investigación necesita un servicio de búsqueda web: los modelos Gemini pueden usar su búsqueda integrada; para los demás modelos, introduce una clave de Tavily o TinyFish en «Búsqueda web» de Ajustes. Un informe puede contener datos erróneos o desactualizados; comprueba los hechos importantes en las fuentes citadas.'
        ]
      },
      {
        id: 'search',
        h: '6. Búsqueda web',
        blocks: [
          [
            'Los modelos Gemini pueden usar su búsqueda integrada. Los modelos de OpenRouter, NVIDIA y OpenCode Go usan el servicio Tavily o TinyFish que elijas: en Ajustes → Gestión de modelos → Búsqueda web elige la fuente e introduce la clave; Tavily ofrece profundidad básica o avanzada, y TinyFish sirve también para leer las direcciones que pegues. La misma clave sirve para buscar las fotos de los paneles interactivos.',
            'Con la «búsqueda inteligente» activada, Noureon decide si un mensaje debe buscar antes en la web; con una clave de OpenRouter o de Gemini, un pequeño modelo de criterio ayuda a decidir (lo que recibe está en la Política de privacidad), y si falla o tarda, la aplicación usa sus propias listas de palabras.',
            'Cuando un modelo no tiene capacidad de herramientas, el servidor hace antes la búsqueda y entrega las páginas encontradas al modelo como «paquete de búsqueda»; en Ajustes también puedes hacer que las búsquedas se hagan solo en tu dispositivo.',
            'Las fuentes citadas en una respuesta van numeradas, con el nombre del sitio y su pequeño icono al lado.'
          ]
        ]
      },
      {
        id: 'attachments',
        h: '7. Adjuntos y cámara',
        blocks: [
          [
            'Adjuntos: imágenes, documentos, audio y vídeo. Que un modelo pueda leerlos directamente depende del modelo y del proveedor; un documento que el modelo no puede leer se puede convertir antes en texto detallado con el «modelo de traducción de documentos para un solo modelo» de Ajustes, solo para esa petición. En una respuesta hecha por el servidor, este paso se hace en el servidor: la clave de tu modelo de traducción se envía al servidor solo para esa respuesta y no se guarda, y las páginas cuyas direcciones aparecen en tu mensaje también se leen allí en tu nombre.',
            'Archivos de Word, PowerPoint y Excel: para un modelo que no puede leerlos, la aplicación lee el archivo (su texto, tablas, gráficos e imágenes) en tu navegador, o en el servidor cuando es él quien hace la respuesta, de modo que termina aunque cierres la página y lo envía al modelo elegido, con 10 imágenes como máximo por archivo; el modelo de traducción solo se usa para lo que no puede hacer así. En una respuesta hecha por el servidor, un archivo de Word o PowerPoint puede convertirse además en PDF en el entorno aislado del servidor (sin red) para los modelos que leen mejor un PDF (por ahora, Claude Haiku 5.5, MiniMax M3, MiniMax M3.1 Flash, MiniMax M4, Qwen3.8 Max, Qwen3.8 Flash, Qwen4 Max, GLM-5.4, Muse Ember 1.1 y Hy4 Flash de OpenCode Go). Ocurre desde el mensaje que envías, y en las preguntas siguientes el modelo ve el mismo PDF. Ese PDF se guarda como caché para tus preguntas siguientes, no forma parte de tu conversación y no cuenta en tus 500 MB; se elimina automáticamente junto con el original cuando la conversación se borra de forma definitiva (en unos dos días) y, en cualquier caso, a los 30 días. Un chat temporal nunca se envía al servidor, así que no se conserva nada de él.',
            'Números y nombres de los adjuntos: el modelo recibe el número y el nombre de archivo de cada adjunto, por ejemplo «Image 2 of 3 in this message: beach.png» (numerados dentro del mensaje, por tipo: imágenes, vídeos, otros archivos), para que puedas preguntar «¿qué es la segunda imagen?» o «¿qué dice el contrato?». El nombre del archivo se envía al modelo junto con el adjunto.',
            'Vídeos: un modelo que ve vídeos recibe el propio vídeo. Un modelo que ve imágenes pero no vídeos saca fotogramas por sí mismo: decide qué parte y cuántos, y tú también puedes indicarlo, por ejemplo «míralo con más detalle» o «mira de 0:30 a 0:40». Con un modelo que no ve ni lo uno ni lo otro no se puede adjuntar un vídeo. Un GIF se muestra a cualquier modelo que ve imágenes como sus fotogramas uno al lado de otro: así sabe cómo se mueve y puede mirar una parte con más detalle. Cuando algo es demasiado pequeño, el modelo también puede ampliar una parte de una imagen o de un fotograma a partir del original; en una respuesta hecha por el servidor, esto se hace en el servidor con el archivo de tu almacenamiento en la nube y no se guarda nada más.',
            'Cámara: haz una foto y adjúntala directamente, también con la cámara de un ordenador.',
            'Ampliar: toca una imagen, un GIF o un vídeo de un mensaje, o una imagen creada por el modelo, para ampliarla, y pasa de una a otra dentro del mismo mensaje. Arriba a la derecha puedes compartirla y descargarla; en el cuadro de abajo puedes preguntar por ella o, con un modelo que crea imágenes, decir qué debe cambiar.'
          ],
          'Una petición tiene un límite de tamaño (el servidor acepta peticiones de hasta 25 MB); envía los adjuntos muy grandes por partes.'
        ]
      },
      {
        id: 'files',
        h: '8. Archivos y presentaciones',
        blocks: [
          'Pide al modelo en el chat que cree archivos: presentaciones (PPTX), Word (DOCX), Excel (XLSX), PDF y una docena más de formatos, como CSV, calendarios y subtítulos.',
          [
            'Los archivos aparecen como tarjetas; cada uno se puede previsualizar y descargar, y varios se pueden agrupar en un ZIP.',
            'Hay 20 diseños de presentación y 9 estilos de documento para elegir; el modelo también puede seguir un estilo que describas.',
            'Revisión visual: cuando la presentación está hecha, cada diapositiva se puede dibujar como imagen para que un modelo de tu elección vuelva a revisar la maquetación y la corrija si hace falta; activa o desactiva la revisión visual automática en Ajustes. Las imágenes no se guardan. Cuando una revisión no termina o se detiene, su nota en el chat tiene un botón Reintentar para revisar de nuevo.',
            'Páginas HTML: un archivo HTML hecho por el modelo se puede previsualizar en vivo. Se ejecuta en un marco aislado (sus scripts y animaciones funcionan), pero no puede acceder a tus conversaciones, claves ni almacenamiento; como cualquier página web, puede cargar imágenes o scripts de otros sitios, así que previsualiza solo archivos de una fuente de confianza.',
            'Los archivos se crean en tu navegador (o en el entorno aislado del servidor); con una cuenta en la nube, los archivos creados se guardan en tu propio almacenamiento en la nube.'
          ]
        ]
      },
      {
        id: 'images',
        h: '9. Generación de imágenes',
        blocks: [
          [
            'Los modelos que admiten generación de imágenes (ahora 10 modelos de imagen, entre ellos GPT Image, FLUX y Nano Banana) pueden dibujar en el chat, aceptan imágenes de referencia, proporción y calidad, y permiten seguir retocando después.',
            'GPT Image 2.6 también puede hacer un GIF animado (eliges el número de fotogramas y la duración de cada uno, o simplemente los dices en tu mensaje; solo a partir de palabras, no de una imagen) y un dibujo SVG (di «como SVG», con o sin imagen). En un chat normal, pedir una imagen vectorial a un modelo hace que escriba el SVG y lo muestre como imagen.',
            'Las imágenes se pueden previsualizar, descargar, reutilizar o abrir en el flujo de edición de imágenes.',
            'Por defecto las imágenes las hace el servidor y terminan aunque cierres la página; si el servidor se reinicia mientras se dibuja una, la petición puede enviarse otra vez al proveedor, y el proveedor puede cobrar dos veces. Si eliges ejecutar solo en tu dispositivo, usas un chat temporal o no has iniciado sesión, las imágenes se hacen en el navegador.',
            'Un modelo de texto también puede dibujar por sí mismo. Elige un modelo de imágenes en «Modelos que puede llamar» de los ajustes; un modelo de texto que lee imágenes y llama a herramientas (marcado «Llama a modelos» en el menú de modelos) dibuja entonces cuando se lo pides, con un prompt que escribe él, y las imágenes aparecen en su propia respuesta. Cada imagen lleva un pequeño número en la esquina, contado desde 1 en cada mensaje, para que puedas decir «la segunda imagen» o «la imagen 3 de antes»; el modelo busca solo las imágenes anteriores y, si no está seguro de cuál quieres, te lo pregunta con una tarjeta pequeña (toca la correcta, o «Otras» si ninguna sirve). Muestra qué imágenes usó, con «Esa no» junto a cada una. En Permisos, «Generación de imágenes» decide si se te pregunta antes de cada imagen o si la permites para siempre; pulsar «Esa no» mientras se dibuja detiene esa imagen, pero el modelo de imágenes puede haber cobrado ya. Solo funciona en respuestas hechas por el servidor.'
          ]
        ]
      },
      {
        id: 'advanced',
        h: '10. Modo avanzado (entorno aislado de Python)',
        blocks: [
          'El modo avanzado deja que el modelo escriba Python para procesar datos, trazar gráficos y crear archivos. Se usa automáticamente cuando el modelo y el dispositivo pueden ejecutarlo; si no pueden (un modelo sin llamadas a herramientas, un consejo, el modo de aprendizaje) esa respuesta se hace en modo estándar, sin nada que elegir. El código se ejecuta en un entorno aislado:',
          [
            'Ejecutado por el servidor: el código y los archivos adjuntos van al servidor de entorno aislado de Noureon y se ejecutan en un contenedor con memoria y CPU limitadas y sin red propia (solo llega a un sitio a través del proxy de filtrado, que te pregunta por cada sitio no permitido), que se elimina al terminar la respuesta; los archivos creados se guardan en tu almacenamiento en la nube y se listan en la respuesta.',
            'Ejecutado en el navegador: el código se ejecuta en una página aislada (run.noureon.com) con Pyodide, que se carga desde jsDelivr.',
            'Cuando el entorno aislado falla, se reintenta la conexión y, si hace falta, el trabajo se devuelve al navegador.'
          ],
          'El almacenamiento en la nube está limitado a 500 MB por usuario (adjuntos, archivos creados y copias de los archivos compartidos con una conversación o un espacio, en total; Ajustes muestra el uso); los archivos a los que ya no remite ninguna conversación (por ejemplo, tras eliminar una conversación) se eliminan automáticamente al cabo de un día aproximadamente.'
        ]
      },
      {
        id: 'extensions',
        h: '11. Extensiones: habilidades, herramientas de línea de comandos y conectores',
        blocks: [
          'La página Extensiones (el icono Extensiones de la columna de iconos de la izquierda en el ordenador, o la entrada Extensiones del menú izquierdo en el teléfono) tiene tres partes.',
          [
            'Habilidades: una forma de trabajo ya escrita (SKILL.md: nombre, descripción, texto). Hay 11 habilidades oficiales (incluida la habilidad oficial para crear habilidades). Escribe / en el cuadro de mensaje y elige una habilidad, y esa respuesta la seguirá; el modelo también puede decidir por sí mismo: solo ve el nombre y una línea de cada habilidad permitida, y carga el texto completo cuando lo necesita (como máximo 5 por respuesta; cada habilidad tiene un interruptor «permitir que el modelo la use por sí mismo»).',
            'Tus propias habilidades: pega texto o sube un zip (SKILL.md con notas, scripts y recursos; hasta 5 MB y 60 archivos; se comprueba en el navegador y otra vez en el servidor, que rechazan programas e instaladores, enlaces y rutas inseguras). Hasta 50 habilidades. También puedes pedir al modelo que te ayude a crear una; el borrador se muestra como tarjeta y solo se guarda cuando lo confirmas.',
            'Habilidades con scripts: un script solo se ejecuta cuando el modelo lo ejecuta de forma explícita, en un contenedor aislado del servidor (la carpeta de la habilidad es de solo lectura y no ejecutable, y solo llega a un sitio a través del proxy de filtrado, que te pregunta por cada sitio no permitido); los chats temporales no ofrecen habilidades con scripts.',
            'Herramientas de línea de comandos: 46 herramientas oficiales (por ejemplo, Pandoc, FFmpeg, yt-dlp, csvkit), que se ejecutan en un contenedor aislado del servidor. Actívalas en la página Extensiones y luego elige una con @, o permite que el modelo las use por sí mismo. Algunas herramientas vienen incluidas en el entorno aislado, otras se instalan desde PyPI en una versión fija y el resto las descarga el anfitrión desde sus versiones oficiales (GitHub) y las comprueba con un hash fijo.',
            'Conexiones a sitios y consentimiento: siempre que una herramienta o el Python que escribe el modelo necesita un sitio web, la conexión pasa por un proxy de filtrado del servidor, que solo abre los puertos 80 y 443 y nunca llega al propio servidor ni a su red interna. Cada sitio se trata según tus reglas en Ajustes → Permisos: permitir, preguntar o rechazar; de un sitio sin regla se pregunta en la conversación, y no responder en 10 minutos cuenta como rechazo.',
            'Credenciales seguras: cuando una herramienta necesita iniciar sesión (por ejemplo, la cookie de acceso de una cuenta), una ventana te la pide y se guarda cifrada en el servidor; puedes verla, sustituirla o eliminarla en cualquier momento en Ajustes → Permisos. El modelo nunca ve el valor, y una credencial en la salida de un comando se oculta.',
            'Conectores: inicia sesión en tu propia cuenta de un servicio y el modelo podrá leer lo que es tuyo allí y, si lo permites, modificarlo (por ahora más de noventa servicios, como Google, Notion, GitHub, Dropbox y Canva; la lista completa está en Extensiones → Conectores). El inicio de sesión se hace en la página del propio servicio; Noureon nunca ve tu contraseña y el acceso se guarda cifrado en el servidor. En Extensiones → Conectores ajustas cada herramienta en permitir, preguntar cada vez o rechazar: las de lectura empiezan en permitir y las de escritura en preguntar. Una herramienta que pregunta muestra en la conversación una tarjeta con sus parámetros exactos y tres respuestas (permitir una vez, permitir siempre, rechazar); sin respuesta en 10 minutos se considera rechazada. Cuando el servicio lo permite (por ejemplo, Linear) puedes elegir una conexión de solo lectura; la página de acceso de Upstash tiene su propio interruptor de solo lectura, que decides si activar; Context7 solo consulta documentación y no tiene ninguna herramienta que cambie nada. Algunos servicios no piden iniciar sesión y funcionan al añadirlos; cuando el modelo usa uno, lo que pide se envía a ese servicio. Una respuesta hace como máximo 30 llamadas a servicios. Los conectores solo se usan en respuestas hechas por el servidor, no en conversaciones temporales; lo que el modelo lee de un servicio va al proveedor de modelos que elegiste.',
            'Agente de navegador (por ahora con invitación): el modelo puede manejar por ti un navegador real en el servidor: abrir páginas, leerlas, hacer clic, escribir y descargar. Una tarjeta en la conversación muestra la pantalla en directo y puedes tomar el control y devolverlo en cualquier momento; el trabajo sigue al lado de la conversación: puedes seguir chateando, añadir algo al encargo o preguntar cómo va, y el resultado llega en un mensaje nuevo al terminar; el modelo del chat maneja el navegador, salvo que elijas otro que vea imágenes en Ajustes → Agente de navegador (hace falta uno si el modelo del chat no ve imágenes); si el elegido no tiene clave o no se puede usar, lo hace el modelo del chat; mientras lo tienes tú, el modelo espera y no ve la pantalla; también puedes pedir un navegador para ti («deja el navegador abierto para mí»): sigue siendo tuyo cuando acaba la respuesta, y el modelo no puede usarlo ni cerrarlo hasta que lo devuelvas, lo cierres o le pidas algo en él, durante 2 horas como máximo; el navegador se cierra tras 30 minutos sin actividad, con un aviso a los 20 y a los 10 minutos restantes. Si lo usas en otra conversación, el mismo navegador sigue allí con las mismas pestañas; si aún se está usando en la primera, se te pregunta. Canjea un código de invitación en Ajustes → Agente de navegador. Una contraseña que decides guardar se sella en una caja que el modelo nunca ve (solo puede pedir rellenar un inicio de sesión en los sitios para los que se guardó); un código o un dato de tarjeta que escribes no se da al modelo, y los datos de tarjeta van directos al navegador y no se guardan; antes de pagar, eliminar o cambiar algo, el modelo te pregunta. Al terminar la respuesta, el navegador queda en pausa y se conserva hasta una semana: la próxima vez está tal como lo dejaste (pasada una semana, o tras actualizar el servidor, se vuelven a abrir las páginas que había, salvo una que pida una tarjeta); el estado de sesión se guarda para que sigas con la sesión iniciada; en el mismo lugar puedes elegir que se cierre la sesión de lo que no uses durante un tiempo (1 mes, 3 meses, 6 meses o 1 año), cerrar sesión en un sitio o borrarlo todo. Un archivo que adjuntas solo se pone en una página después de que lo confirmes cada vez, y un archivo que descarga el navegador se guarda en tus archivos.',
            'Extensión de Chrome: un panel lateral en el Chrome de tu ordenador, para hablar de la página que tienes al lado o hacer que el modelo trabaje en tus pestañas, con los sitios donde ya iniciaste sesión. La extensión tiene su propio inicio de sesión, aunque ya tengas la sesión iniciada en el sitio: pulsa «Iniciar sesión» en el panel y escribe tu contraseña o elige tu cuenta de Google en la pestaña que se abre. Si cierras la sesión del sitio, desconectas el ordenador o reinstalas la extensión, hay que iniciarla de nuevo. El modelo solo ve la página que está al lado cuando envías un mensaje, las pestañas que añades con «+» o @ y las que abre él; quedan en un grupo de pestañas que permanece al terminar, con ✅ delante del nombre cuando está hecho y ❌ cuando te necesita, hasta tu siguiente mensaje. Marca texto en una página y elige «Preguntar a Noureon» en el menú del botón derecho para preguntar solo por esa parte. El modelo también puede poner en una página un archivo que adjuntaste o traer un archivo de una página a la conversación (hasta 10 MB). Los modos de permiso son preguntar cada paso, automático y no preguntar; los pagos y los borrados se preguntan siempre, y puedes indicar sitios por los que no se pregunta y sitios donde no se debe actuar. Tú escribes en la página las contraseñas, los códigos y los números de tarjeta. Mientras trabaja, Chrome muestra un aviso de depuración: «Cancelar», el botón de parar del panel o Esc lo detienen. Puedes desconectar cualquier ordenador en los ajustes del panel o en Ajustes → Agente de navegador → Tus ordenadores. Las conversaciones son las mismas que en la web; al seguir allí se usa el agente de navegador del servidor.'
          ],
          'Cuando una herramienta obtiene contenido de sitios web, respeta las condiciones y las normas de derechos de autor de esos sitios; consulta los Términos de uso.'
        ]
      },
      {
        id: 'server',
        h: '12. Ejecución en el servidor y cerrar la pestaña',
        blocks: [
          'Cuando has iniciado sesión en una cuenta en la nube, las respuestas las hace por defecto el servidor de Noureon, así que cerrar la pestaña o bloquear el teléfono no las detiene y, al volver, el resultado ya está en el chat. Esto abarca las respuestas normales, el Consejo de modelos, la investigación profunda, la generación de imágenes, la búsqueda web, el modo avanzado y la revisión visual.',
          [
            'Para hacer las respuestas solo en tu dispositivo: Ajustes → Privacidad, elige «Este dispositivo».',
            'Los chats temporales, los usuarios sin sesión iniciada y las respuestas que necesitan el navegador (cámara) se hacen siempre en tu dispositivo.',
            'Una respuesta puede ejecutarse como máximo 2 horas; como máximo 5 a la vez; como máximo 10 nuevas por minuto.',
            'Para la respuesta, tu clave de API se guarda cifrada un breve tiempo y se elimina al terminar (como máximo 2 h 15 min para una respuesta normal, 30 minutos para una imagen, 3 horas para una investigación profunda); nunca se guarda a largo plazo ni se escribe en registros. Las únicas excepciones son las tareas programadas y los programas en segundo plano de los espacios (consulta «Tareas programadas» y «Espacios» más abajo).',
            'Con varias pestañas abiertas, la respuesta se muestra en directo en todas; una conexión perdida se restablece sola.',
            'Tareas programadas: di en un chat «Cada mañana a las ocho mira el tiempo y resúmemelo» o «Recuérdame mañana a las siete de la tarde que tome la medicina», o pulsa «+» en Programadas, en el menú de la izquierda. Cuando llega la hora, el servidor lo hace solo, también con la página cerrada, y deja el resultado en el chat donde lo pediste (si se eliminó, crea uno nuevo). En Programadas puedes cambiar el nombre, el contenido, la frecuencia, la hora, el modelo y el razonamiento, o abrir un chat nuevo en cada ejecución; también puedes ejecutar una tarea ahora, pausarla, compartirla o eliminarla. Una tarea creada en un chat empieza con el modelo de ese chat y lo conserva aunque el chat se elimine; una tarea de una sola vez pasa después a Terminadas. Hace falta una cuenta en la nube y respuestas hechas en el servidor; hasta 200 tareas por persona. Nadie está delante mientras se ejecuta, así que las acciones de conectores con «preguntar cada vez» se hacen sin preguntar y las que están en «rechazar» no se hacen. Un correo o una página que lea puede llevar texto pensado para engañar al modelo: deja claros los límites de una tarea que envía correos o cambia o elimina datos. Los pagos e inicios de sesión del agente de navegador siguen necesitando tu confirmación. Tras 5 fallos seguidos, la tarea se pausa; el chat dice qué falló.',
            'Espacios: di un tema y el modelo hace una página entera que funciona, por ejemplo «Haz un espacio que anote cada hora mi consumo de OpenCode Go y lo dibuje en barras» o «Separa los archivos que he subido en fotos y documentos, y déjame encontrar uno con una frase». Pulsa «Crear un espacio» en el menú de la izquierda o dilo en un chat; también puedes adjuntar una imagen y pedir al modelo que lo haga a partir de ella. Cuando está listo aparece una tarjeta en el chat: púlsala para abrirlo, sigue hablando para cambiarlo y dilo si quieres volver a una versión anterior. Un espacio puede leer sitios públicos y usar lo que es tuyo en Noureon: archivos subidos, cuánto almacenamiento queda, chats, proyectos, memoria, tareas programadas, Nouras, habilidades, ajustes, enlaces compartidos, qué modelo dio cada respuesta, consumo y saldo de tus proveedores y conectores; también puede buscar y preguntar a un modelo, con tus propias claves. Tú dices cada cuánto se actualiza y el servidor lo hace, también con la página cerrada, como máximo cada 5 minutos; tras 5 fallos seguidos se detiene, y el modelo lo arregla si lo dices en el chat. En «⋯», dentro del espacio, puedes compartir, cambiar el nombre, cambiar el icono y eliminar. Si el espacio tiene algo tuyo, solo acompaña al enlace si marcas que estás de acuerdo; los demás reciben una copia de ese momento y pueden añadirla a sus espacios. Hacen falta una cuenta en la nube, respuestas ejecutadas en el servidor y un modelo que pueda usar herramientas; cada persona puede tener 100 espacios, cada uno recuerda hasta 4 MB y los archivos que contiene cuentan en tu almacenamiento. Un espacio también puede usar la cámara, el micrófono y tu ubicación (leer un código, grabar un sonido, mostrar lo que hay cerca): solo después de que lo pulses y lo permitas en el navegador. Se detienen al salir del espacio y siguen cuando lo vuelves a abrir. Mientras se hace o se cambia, el espacio está en el menú de la izquierda; la tarjeta y la página que abre solo muestran una barra de progreso con el paso actual, y puedes volver cuando quieras. El espacio aparece cuando toda la respuesta está lista.'
          ]
        ]
      },
      {
        id: 'memory',
        h: '13. Memoria',
        blocks: [
          [
            'Notas: Noureon guarda lo que merece recordarse sobre ti como notas cortas, un hecho cada una (por ejemplo: El usuario prefiere respuestas cortas). En Ajustes → Memoria puedes verlas, editarlas, ponerlas en la primera página, marcarlas como «no mencionar», borrarlas, exportarlas o borrarlas todas. Una nota que borras no se vuelve a aprender.',
            'Uso: las pocas notas que fijaste acompañan a cada mensaje; las demás solo se buscan cuando tienen que ver con lo que preguntas, y tus conversaciones pasadas se pueden buscar igual en este dispositivo. Bajo una respuesta ves «Se usaron N notas de la memoria» y puedes decir que una nota no es relevante aquí.',
            'Aprendizaje: mientras conversas, el modelo puede guardar una nota por sí mismo (la respuesta muestra entonces «Memoria actualizada» con Deshacer); si el modelo no puede, un modelo pequeño lee lo que dijiste cuando la respuesta ya está escrita. Cada nota debe citar tus propias palabras y los secretos nunca se guardan. Puedes desactivar el aprendizaje, el uso o pausar en los ajustes. El orden automático (y el botón Ordenar ahora) archiva, une y reemplaza notas; sus cambios se pueden deshacer durante 30 días.',
            'Conversaciones pasadas: en tu navegador se crea un índice de palabras clave con tus conversaciones (sin modelo, sin enviar nada). El botón «Crear la memoria con las conversaciones pasadas» lee tus 30 conversaciones más recientes con un modelo pequeño solo cuando lo pulsas (la primera vez que abres la memoria también empieza sola). La búsqueda por significado está desactivada hasta que aceptes: al activarla, el texto de tus conversaciones pasadas y las imágenes, vídeos, sonidos y documentos que adjuntaste se envían por grupos a Gemini Embedding 2 (directamente o a través de OpenRouter), con tu propia clave, para crear vectores. Los vectores quedan en este navegador; con una cuenta en la nube también puedes activar «Sincronizar con la cuenta en la nube», y se guardan allí también, para que otro dispositivo y el servidor puedan usarlos. Desactivar cualquiera de los dos borra lo que guardó.',
            'Archivos de un proyecto: el modelo de una respuesta mira por sí mismo los archivos del proyecto (los busca, lee un fragmento y, si puede ver imágenes, mira una imagen, fotogramas de un vídeo (el modelo decide dónde y cuántos; se juntan en una sola imagen) o una página de un PDF escaneado); los archivos en sí no se envían con tu mensaje. Una grabación de audio solo se puede localizar: ningún modelo la escucha ni se convierte en texto. En un Consejo de modelos cada miembro hace lo mismo, solo de lectura. Con la búsqueda por significado activada, el texto de los archivos, sus imágenes, fragmentos cortos de sus vídeos y grabaciones y las páginas de los PDF escaneados también se convierten en vectores; la primera vez que se corta un vídeo o una grabación, tu navegador descarga el programa de corte (ffmpeg, unos 30 MB) del propio sitio de Noureon.',
            'Voz a texto (desactivada por defecto): en Ajustes → Gestión de modelos puedes activar que se escriba lo que se dice en las grabaciones y los vídeos que adjuntas, para que un modelo que no puede escuchar lo lea. Una vez activada, el sonido se convierte en texto en trozos de un minuto (como mucho los primeros 60 minutos de un archivo) y, cuando lo hace la página, el texto, con el tiempo de cada trozo, se guarda con el mensaje y se sincroniza con tu conversación como el resto. En un proyecto es igual: las grabaciones y los vídeos que añades se escriben en segundo plano una vez activada la opción, y el texto se guarda con la fuente y se sincroniza con el proyecto, para que el modelo pueda buscarlo y leerlo y sepa en qué segundo de un vídeo mirar. Tú eliges cómo: con tu propia clave de OpenRouter o Gemini (Whisper large v3 o un modelo de Gemini), o con Whisper, que no necesita clave (en este navegador, y en el servidor de Noureon cuando hace la respuesta). Con Whisper eliges small (unos 250 MB, más preciso) o base (unos 80 MB, más rápido); los modelos descargados aparecen en el mismo sitio y se pueden borrar. Con Gemini eliges Gemini Transcribe 1 (el predeterminado, hecho para transcribir) o Gemini Helium.',
            'Memoria del proyecto: al crear un proyecto puedes elegir «Solo este proyecto» (no se puede cambiar después). Ese proyecto usa solo sus propias notas: no lee ni escribe tu memoria general, ningún otro chat ve sus notas, y al eliminar el proyecto se eliminan. En Ajustes → Memoria esas notas llevan el nombre del proyecto.'
          ]
        ]
      },
      {
        id: 'data',
        h: '14. Datos, sincronización, exportación y eliminación',
        blocks: [
          [
            'Primero en local: las conversaciones, proyectos, archivo, ajustes, Nouras, claves de API, preferencias de apariencia y el índice de las conversaciones pasadas se guardan por defecto en tu navegador. Borrar los datos del navegador puede eliminarlos.',
            'Sincronización en la nube: cuando has vinculado un correo o una cuenta de Google en Ajustes → Usuario, tu espacio de trabajo se sincroniza con tu cuenta en la nube, y la zona de la contraseña de sincronización de Ajustes → Seguridad e inicio de sesión tiene «Sincronizar ahora» y el estado de la sincronización. Incluye conversaciones y mensajes, proyectos, Nouras, notas de memoria, metadatos de sincronización, marcas de eliminación y los archivos que subes o creas. Para sincronizar claves de API debes crear antes una contraseña de sincronización (de al menos 10 caracteres); las claves y otros datos sensibles se cifran con ella antes de subirse.',
            'Guarda tú mismo la contraseña de sincronización: tras borrarla, los datos cifrados existentes no se pueden descifrar. La recuperación se hace con llave de acceso (Ajustes → Seguridad e inicio de sesión): la clave que protege tus claves de API se sella en tu dispositivo con tu llave de acceso, así que solo la llave de acceso puede abrirla. Noureon no guarda ninguna copia de la contraseña de sincronización que el servicio pueda abrir.',
            'Exportar e importar (Ajustes → Gestión de datos): exporta .json o .zip (historial de conversaciones con archivo y proyectos, Nouras, ajustes de la aplicación, notas de memoria; las claves de API necesitan una contraseña de sincronización para exportarse de forma segura). La ventana lista los elementos del archivo, cada uno con una casilla: importar sustituye solo lo que marques y lo demás se queda como está, así que comprueba antes. Revisa un archivo exportado antes de compartirlo, sobre todo si decidiste incluir datos sensibles. Al cambiar la contraseña de sincronización o quitar una llave de acceso, una clave nueva pasa a proteger tus claves de API y tus otros dispositivos tendrán que desbloquearse de nuevo; un dispositivo perdido no puede leer las claves que guardes después, pero revoca en cada proveedor las que ya tenía.',
            'Transferencia directa entre dispositivos: en Ajustes, «Sincronización entre dispositivos (P2P)», elige «Quiero enviar» o «Quiero recibir», conéctate con un código de 8 caracteres o escaneando un código QR, y los elementos elegidos van directamente entre los dos dispositivos; así también se pueden compartir Nouras.',
            'Almacenamiento: los adjuntos en la nube, los archivos creados y las copias de los archivos compartidos con una conversación o un espacio están limitados, en total, a 500 MB por usuario; las imágenes generadas no se detienen por ese límite.',
            'Zona de peligro: «Borrar todos los registros y datos» elimina para siempre todo lo que hay en este navegador y no se puede deshacer. Cuando has iniciado sesión y sincronizas, las eliminaciones y restauraciones también se sincronizan con la nube.',
            'Contenido compartido (Ajustes → Gestión de datos): cada enlace que compartiste con su conversación, permiso y fecha, que puedes revocar; si la conversación se eliminó, queda el registro («Esta conversación se eliminó») y puedes pulsar «Quitar el registro». Mover a la papelera o eliminar una conversación compartida hace que todos sus enlaces dejen de funcionar para todos (las conversaciones que otros ya copiaron no se ven afectadas), y se te avisa antes.',
            'Compartidos contigo (página de Proyectos): los proyectos de los que eres miembro, con tu rol en cada uno; puedes abrirlos y salir de ellos desde ahí.'
          ]
        ]
      },
      {
        id: 'appearance',
        h: '15. Apariencia, idioma e instalación',
        blocks: [
          [
            'Apariencia: claro, oscuro o según el sistema, con un color de acento; la página de inicio antes de iniciar sesión también tiene un botón de claro/oscuro arriba a la derecha.',
            'Idioma: la interfaz está disponible en chino tradicional, inglés, francés, ruso y español, y se cambia en Ajustes → Personalización; el «idioma de respuesta predeterminado de la IA» fija el idioma en que responde la IA, salvo que pidas otro en una conversación.',
            'Accesibilidad: Ajustes → Accesibilidad tiene «Reducir movimiento» (activado, casi todas las transiciones y animaciones se omiten; desactivado, se sigue el ajuste del dispositivo para reducir el movimiento) y la elección de qué hace Enviar mientras responde.',
            'Instalar como aplicación: Noureon es una aplicación web progresiva (PWA); usa «Añadir a la pantalla de inicio» o «Instalar» en tu navegador. Sin conexión solo funciona la propia aplicación en caché; lo que necesita un modelo o la nube sigue necesitando red.',
            'Avisos de actualización: cuando hay una versión nueva puede aparecer un aviso (se desactiva en Ajustes); el historial completo de actualizaciones está en noureon.com/updates.',
            'Atajos de teclado (ordenador): Ajustes → Atajos de teclado enumera todos los atajos en tres grupos (cuadro de mensaje, chat, navegación) y, aparte, las teclas que no se pueden cambiar (Enter envía, Mayús+Enter hace una nueva línea, Esc cierra). Cada uno se puede desactivar o cambiar: haz clic en sus teclas a la derecha y pulsa la nueva combinación; Retroceso la borra y Esc cancela; si las teclas ya las usa otro atajo o las reserva el navegador (como Ctrl+T), se te dice por qué. Tus elecciones siguen a tu cuenta en tus otros dispositivos; un teléfono o una pantalla táctil no tiene esta pestaña.'
          ]
        ]
      },
      {
        id: 'troubleshooting',
        h: '16. Solución de problemas',
        blocks: [
          [
            'No hay respuesta tras enviar: comprueba que la clave del proveedor de ese modelo es correcta y tiene saldo, y prueba con otro modelo. Gemini, OpenRouter, NVIDIA y OpenCode Go tienen cada uno sus mensajes de error y sus reglas de cuota. En OpenCode Go, un error que menciona los ajustes de privacidad (la región Global, o los endpoints de pago que entrenan con datos de solicitudes) se corrige en los ajustes de privacidad de tu espacio de trabajo de OpenCode; el uso depende de los límites que muestra la consola de OpenCode Go.',
            'Una respuesta es lenta o se corta: las respuestas largas, la investigación profunda y el consejo llevan tiempo; cuando los ejecuta el servidor, puedes irte y volver. El servidor permite 5 respuestas a la vez y 10 nuevas por minuto por persona.',
            'La sincronización no se actualiza: comprueba que has iniciado sesión, que la contraseña de sincronización está desbloqueada (introdúcela si hace falta en la zona de sincronización en la nube de Ajustes) y que la red funciona, y pulsa «Sincronizar ahora». Los cambios sin conexión se sincronizan cuando vuelve la conexión.',
            'Contraseña de sincronización olvidada: elige «olvidé la contraseña de sincronización» y recupérala con una llave de acceso (consulta «Cuentas, inicio de sesión y recuperación»); sin llave de acceso solo queda empezar de nuevo. Si la contraseña de sincronización se borró, los datos cifrados antiguos no se pueden descifrar.',
            'Faltan datos: comprueba si cambiaste de navegador o de dispositivo o borraste los datos del navegador; los datos de una cuenta local solo existen en el navegador donde se crearon. Busca las conversaciones eliminadas en la papelera, o importa una copia de seguridad exportada antes.',
            'El modo avanzado o una herramienta de línea de comandos falla: el entorno aislado a veces falla por conexión o por límites de recursos, y Noureon reintenta por sí mismo; si sigue fallando, pídelo de otra manera o reduce el tamaño de los archivos.',
            'Un panel interactivo no tiene fotos: comprueba que haya una clave en Ajustes → Gestión de modelos → Búsqueda web. Una foto que no se encuentra, o que su sitio ha retirado después, no se muestra.',
            'Un archivo o una presentación se ve mal: compruébalo en la vista previa; pide al modelo que ajuste la maquetación, o activa la revisión visual para que un modelo lo revise.',
            'La página se comporta de forma extraña: recárgala y, si hace falta, borra la caché de este sitio y vuelve a cargarla; si persiste, infórmanos.'
          ]
        ]
      },
      {
        id: 'contact',
        h: '17. Contacto e informe de problemas',
        blocks: [
          [
            'Correo: support@noureon.com, para dudas sobre la cuenta, el inicio de sesión, la sincronización, el correo, los datos y el uso.',
            'Incluye, por favor: tu navegador y dispositivo (por ejemplo, iPhone Safari 18), el modelo o proveedor usado, cuándo ocurrió, qué hiciste y una captura de pantalla o el error de la consola.',
            'No envíes nunca claves de API, contraseñas de sincronización, datos de recuperación ni ninguna credencial de acceso.',
            'Comentarios: el formulario de comentarios de Ajustes solo se envía cuando el operador ha configurado un punto de recepción; las propuestas de Noura llegan a los desarrolladores del mismo modo.',
            'Cuenta oficial de X: @NoureonAi (https://x.com/NoureonAi).',
            'Código fuente e incidencias: https://github.com/NHZallen/Noureon; puedes informar de problemas o hacer sugerencias en GitHub.'
          ]
        ]
      },
      {
        id: 'opensource',
        h: '18. Código abierto y software de terceros',
        blocks: [
          'El código fuente de Noureon es público en GitHub con licencia MIT; puedes leerlo línea a línea o alojarlo tú mismo. Si lo alojas, no subas nunca al repositorio claves reales de proveedores, credenciales SMTP, claves de servicio de Supabase ni otros secretos; usa variables de entorno.',
          'Noureon usa mucho software de terceros (por ejemplo, Python y sus bibliotecas en el entorno aislado, las herramientas de línea de comandos y las bibliotecas de la propia aplicación), cada uno con su propia licencia; la lista completa está enlazada como «Software de terceros y licencias» en la página Extensiones.'
        ]
      }
    ]
  },

  terms: {
    title: 'Términos de uso',
    updated: 'Última actualización: 27 de diciembre de 2026 (desde Noureon 20.4.0)',
    intro: [
      'Te damos la bienvenida a Noureon. Estos términos fijan los derechos y deberes de ambas partes cuando usas el servicio Noureon en noureon.com («el servicio»). Al usar el servicio confirmas que has leído y aceptas estos términos y la Política de privacidad; si no estás de acuerdo, no uses el servicio.',
      'Los términos los ofrece el equipo que opera Noureon («nosotros»). El código fuente de Noureon se publica aparte con licencia MIT; estos términos rigen el servicio que operamos y no cambian los derechos que esa licencia de código abierto te da.'
    ],
    sections: [
      {
        id: 'service',
        h: '1. Qué es el servicio',
        blocks: [
          'Noureon es un espacio de trabajo de IA: con tus propias claves de API usas modelos de IA de varios proveedores en una sola interfaz, y ofrece el Consejo de modelos, la investigación profunda, la búsqueda web, el análisis de adjuntos, la creación de archivos y presentaciones, la generación de imágenes, el modo avanzado (un entorno aislado de Python), extensiones (habilidades, herramientas de línea de comandos y conectores), Nouras, proyectos y búsqueda, memoria, importación y exportación, transferencia directa entre dispositivos, instalación como PWA, y sincronización en la nube y ejecución en el servidor opcionales.',
          'Un hecho importante: Noureon no proporciona ni revende el acceso a ningún modelo ni su uso. Los modelos los proporcionan los proveedores externos de IA y de búsqueda que elijas, y liquidas el coste directamente con ellos.'
        ]
      },
      {
        id: 'accounts',
        h: '2. Cuentas y responsabilidad sobre los datos',
        blocks: [
          [
            'Puedes usar solo una cuenta local (sus datos se quedan en este navegador) o vincular un correo o una cuenta de Google para usar una cuenta en la nube. Facilita información correcta y responde de lo que ocurra bajo tu cuenta.',
            'Guarda tú mismo con seguridad tu contraseña de inicio de sesión, tu contraseña de sincronización, los datos de recuperación y tus claves de API. Una vez borrada o perdida una contraseña de sincronización, los datos cifrados existentes pueden no poder descifrarse y no podemos restaurarlos por ti.',
            '«Primero en local» significa que tu dispositivo controla los datos, y también que las copias de seguridad son tu responsabilidad: borrar los datos del navegador o cambiar de dispositivo o de navegador puede hacer desaparecer los datos locales, así que exporta una copia de vez en cuando.',
            'No puedes transferir tu cuenta a otra persona ni crear cuentas en masa mediante automatización.',
            'Una cuenta es para una persona; si la usas en nombre de una organización, asegúrate de estar autorizado a hacerlo.'
          ]
        ]
      },
      {
        id: 'content',
        h: '3. Tu contenido y tus derechos',
        blocks: [
          [
            'Las peticiones que escribes, los archivos que subes, los Nouras, habilidades y recuerdos que creas y los resultados que obtienes te pertenecen a ti o a sus titulares originales; no afirmamos ser sus propietarios.',
            'Nos autorizas a tratar este contenido en la medida necesaria para ofrecer las funciones que usas, por ejemplo guardarlo en tu espacio en la nube, enviarlo al proveedor que elegiste, ejecutarlo en el entorno aislado, crear archivos o resúmenes. No usamos tu contenido para otros fines y no vendemos datos personales (consulta la Política de privacidad).',
            'Debes asegurarte de tener derecho a usar lo que subes o nos pides tratar (incluidas obras ajenas, datos personales e información confidencial) y asumes la responsabilidad que de ello se derive.',
            'Los resultados de la IA pueden parecerse a los que reciben otras personas; no prometemos que un resultado sea original ni que no infrinja derechos de terceros.',
            'Las fotos de los paneles interactivos proceden de sitios públicos y pertenecen a sus titulares. Cada foto enlaza a su fuente; antes de usar una foto en otro lugar, comprueba las condiciones de ese sitio.',
            'Cuando compartes una conversación con un enlace, tú decides a quién dárselo y eres responsable de lo que muestra; cualquiera con el enlace puede leerla, y Noureon no revisa lo que se comparte. Comparte solo lo que tienes derecho a compartir y no te importa hacer público.',
            'Cuando compartes un proyecto, decides quién se une y con qué rol, y eres responsable de las instrucciones, fuentes, notas de memoria y conversaciones que sus miembros pueden leer. Todos los miembros de un proyecto compartido pueden leer todas sus conversaciones, archivos y notas de memoria, así que comparte solo lo que estés dispuesto a mostrarles; lo que una persona ya copió (por ejemplo una rama) se queda con ella al salir o ser quitada. Quita a un miembro o renueva el enlace cuando alguien ya no deba tener acceso. Si expulsas a un miembro, puedes conservar una copia de las conversaciones que escribió en el proyecto; eres responsable de esa copia como del resto del contenido del proyecto. Un miembro expulsado no puede rechazar la copia, pero conserva sus propias conversaciones.'
          ]
        ]
      },
      {
        id: 'ai',
        h: '4. Límites de las respuestas de la IA',
        blocks: [
          [
            'Las respuestas de la IA, los informes de investigación profunda, las conclusiones del consejo, los paneles interactivos (incluidos sus cálculos), los archivos, imágenes y código generados pueden ser erróneos, incompletos, desactualizados, sesgados o inadecuados para un fin. Las fuentes citadas también pueden malinterpretarse o dejar de estar disponibles.',
            'No los trates como única base de decisiones médicas, legales, financieras, de seguridad, de salud mental u otras de alto riesgo; confirma lo importante con un profesional cualificado. Los Nouras de Noureon relacionados con la salud mental no son profesionales humanos y no diagnostican; en una emergencia, contacta con los servicios de emergencia locales.',
            'El acuerdo entre varios modelos no hace que algo sea correcto, y las comprobaciones automáticas como la revisión visual no pueden prometer que no haya errores. Comprueba tú mismo cada resultado, sobre todo antes de publicarlo, entregarlo o ejecutarlo.',
            'Tú decides si usar un resultado de la IA y eres responsable de lo que se derive de usarlo.'
          ]
        ]
      },
      {
        id: 'providers',
        h: '5. Proveedores, claves y costes',
        blocks: [
          [
            'Usar el servicio exige que obtengas claves de API de proveedores externos (por ejemplo, Google Gemini, OpenRouter, NVIDIA, OpenCode Go, Tavily, TinyFish) y cumplas los términos de servicio, políticas de uso y política de privacidad de cada uno. Lo que envías se trata según las reglas de esos proveedores, que no controlamos; no somos responsables de la calidad, disponibilidad, políticas de contenido ni cambios de precio de sus servicios.',
            'Todos los costes de modelos y de búsqueda te los cobran los proveedores. Vigila tú mismo tu saldo y tu facturación, y te sugerimos fijar un límite de uso en el proveedor.',
            'Cuando el servidor hace una respuesta, tu clave se guarda cifrada un breve tiempo y se usa para llamar al proveedor en tu nombre y completar esa respuesta (el tiempo está en la Política de privacidad). Si el servidor se reinicia durante una imagen o la síntesis de un consejo, una petición puede enviarse de nuevo y el proveedor puede cobrar dos veces; no reembolsamos esos costes.',
            'Las imágenes que un modelo de texto dibuja para ti las cobra a tu clave el proveedor del modelo de imágenes, y una respuesta puede pedir varias. Detener una imagen con «Esa no» no devuelve lo ya gastado, y si permites «Generación de imágenes» para siempre, el modelo dibuja sin preguntarte antes.',
            'El servicio también puede usar otra infraestructura de terceros, por ejemplo Supabase (cuentas y almacenamiento de base de datos), Cloudflare (comprobaciones anti-bots), GitHub (programas e iconos de las herramientas de línea de comandos) y Vercel (alojamiento web).'
          ]
        ]
      },
      {
        id: 'server',
        h: '6. Ejecución en el servidor y entorno aislado',
        blocks: [
          [
            'Por defecto las respuestas las hace el servidor para que continúen después de cerrar la página. En cualquier momento puedes pasar a hacerlas solo en tu dispositivo en Ajustes → Privacidad.',
            'El servidor y el entorno aislado tienen límites, para mantener estable el servicio: una respuesta se ejecuta como máximo 2 horas, 5 a la vez por persona, 10 nuevas por minuto, peticiones de hasta 25 MB, la investigación profunda hasta unas 2,5 horas, una llamada a un modelo hasta 30 minutos y el almacenamiento en la nube hasta 500 MB por persona. Los límites pueden cambiar según el estado del servicio.',
            'No prometemos que cada ejecución tenga éxito ni termine en un tiempo determinado. El servidor puede reiniciarse y un proveedor puede fallar; el sistema intenta reintentar o continuar desde un punto de control, pero aun así puede fallar.',
            'El código del entorno aislado se ejecuta en un contenedor aislado que no tiene red propia y solo llega a un sitio a través del proxy de filtrado del servidor, con tu permiso; el contenedor se elimina al terminar la respuesta. No debes intentar salir del entorno aislado, llegar a otros usuarios o a la red interna, ni usarlo para consumir recursos de cómputo excesivos.'
          ]
        ]
      },
      {
        id: 'extensions',
        h: '7. Habilidades, herramientas de línea de comandos, conectores y código',
        blocks: [
          [
            'Las habilidades que añades tú (incluidas las notas y los scripts de un zip) son responsabilidad tuya. Asegúrate de tener derecho a usar su contenido y de que no contengan código malicioso. Un script solo se ejecuta cuando el modelo lo ejecuta de forma explícita, en el entorno aislado.',
            'Las herramientas de línea de comandos usan las conexiones y credenciales que tú facilitas. Eres responsable de cumplir los términos de uso, las reglas de robots y las normas de derechos de autor de los sitios a los que se conectan, y de descargar, leer o publicar solo lo que tengas derecho a usar.',
            'Las conexiones a sitios se tratan según las reglas que fijes (permitir, preguntar, rechazar). Eres responsable de las conexiones que permitas o confirmes.',
            'No uses herramientas de línea de comandos ni habilidades para nada ilícito, para eludir muros de pago o controles de acceso, para invadir la privacidad de otros, para enviar spam, para atacar otros sistemas ni para extraer datos en masa contra las normas de un sitio.',
            'Las herramientas de línea de comandos y el software del entorno aislado son software de terceros, cada uno con su licencia y su exención de responsabilidad; los obtenemos de la versión oficial y comprobamos el hash, pero no prometemos que carezcan de defectos o de inseguridad.',
            'Usa solo tus propias cuentas para las credenciales seguras que guardes (por ejemplo, cookies de acceso); puedes verlas, sustituirlas o eliminarlas en cualquier momento.',
            'Los conectores actúan sobre tus propias cuentas en otros servicios (por ahora más de noventa servicios, como Google, Notion, GitHub, Dropbox y Canva; la lista completa está en Extensiones → Conectores; algunos no piden cuenta). Lo que pueden hacer depende de lo que permitas en los ajustes de las herramientas y de lo que permita el acceso al servicio; eres responsable de lo que permites o confirmas, incluidos los cambios y borrados hechos en esos servicios, y de cumplir sus condiciones de uso. Lo que devuelve un servicio queda fuera de nuestro control y el modelo puede equivocarse o ser engañado por ese contenido, así que revisa una herramienta que modifique o elimine datos antes de permitirla.',
            'El agente de navegador actúa en sitios web con las cuentas e inicios de sesión que le das. Eres responsable de lo que hace allí por ti: úsalo solo donde estés autorizado, cumple las condiciones de esos sitios y revisa lo que te pide confirmar. Se ofrece con invitación, y una invitación mal utilizada puede retirarse.',
            'La extensión de Chrome actúa en sitios web en tu propio navegador, con las cuentas en las que iniciaste sesión, y lo que hace allí cuenta como hecho por ti. Úsala solo donde puedas, respeta las condiciones de esos sitios y comprueba lo que te pide confirmar; con «no preguntar» hace todo salvo pagos y borrados.',
            'Las tareas programadas se ejecutan solas a las horas que fijas, con tus claves, cuentas y conectores, sin volver a preguntarte. Eres responsable de lo que hacen (incluido enviar correos y cambiar o eliminar datos) y de los costes de proveedor que generen; escríbelas con claridad y pausa o elimina las que ya no necesites. Una ejecución puede retrasarse, fallar u omitirse si un servicio no está disponible: no dependas de ellas para la seguridad, la salud ni nada que deba ocurrir a su hora.',
            'Una página web puede intentar dirigir al modelo (inyección de instrucciones). Reducimos el riesgo (el modelo no puede leer tus contraseñas ni ejecutar sus propios scripts, te pregunta antes de pagar, eliminar o cambiar una cuenta, y un inicio de sesión solo se rellena en el sitio para el que se guardó), pero no podemos prometer que nunca siga las instrucciones de una página. No le des inicios de sesión cuyo mal uso tendría consecuencias graves y vigila la pantalla cuando importe.'
          ]
        ]
      },
      {
        id: 'acceptable',
        h: '8. Conductas prohibidas',
        blocks: [
          'Al usar el servicio no puedes:',
          [
            'infringir la ley ni pedir resultados que ayuden a infringirla.',
            'vulnerar la propiedad intelectual, la privacidad, la reputación u otros derechos de nadie, ni tratar datos personales de otros sin consentimiento.',
            'crear o difundir malware, fraude, phishing, acoso, odio, amenazas de violencia o contenido sexual que involucre a menores.',
            'usar el servicio para dañar a otros, o para crear identidades o información falsas que engañen a las personas.',
            'atacar, sondear o perturbar el servicio, sus servidores, su sistema de cuentas o el entorno aislado, ni intentar eludir los límites de frecuencia, la verificación y las medidas de seguridad.',
            'acceder al servicio mediante automatización más allá del uso normal, ni consumir recursos de una forma que afecte a otros usuarios.',
            'incumplir los términos y las políticas de uso de los proveedores externos que utilizas.',
            'usar la función de compartir para difundir contenido ilegal, contenido que infrinja los derechos de otras personas, datos personales de otros o contenido de los tipos indicados arriba. Cuando recibamos una denuncia o lo sepamos, podemos desactivar y eliminar el enlace; un enlace denunciado por tres lectores distintos se pone en pausa hasta que lo revisemos.',
            'usar el agente de navegador como trampolín anónimo para escanear, atacar o saturar otros sitios, enviar spam o recopilar datos en masa.'
          ],
          'Si lo haces, podemos limitar o suspender tu acceso, retirar el contenido correspondiente y, cuando sea necesario, colaborar con las investigaciones como exija la ley.'
        ]
      },
      {
        id: 'ip',
        h: '9. Propiedad intelectual y código abierto',
        blocks: [
          [
            'El código fuente de Noureon se publica con licencia MIT; consulta LICENSE en GitHub. Puedes usar, modificar y distribuir el código conforme a esa licencia.',
            'El software de terceros que usa Noureon está bajo sus propias licencias; la lista está en la página Extensiones.',
            'No uses el nombre ni el logotipo de Noureon para sugerir que tu producto o servicio lo proporcionamos, respaldamos o aprobamos nosotros.'
          ]
        ]
      },
      {
        id: 'privacy',
        h: '10. Privacidad',
        blocks: [
          'Cómo tratamos tus datos está escrito en la Política de privacidad, que forma parte de estos términos. En resumen: por defecto, primero en local; lo que envías va a los proveedores que eliges; cuando eliges la sincronización en la nube o la ejecución en el servidor, los datos necesarios se guardan en nuestros servidores o pasan por ellos; no vendemos datos personales ni tenemos publicidad integrada ni seguimiento entre sitios.'
        ]
      },
      {
        id: 'changes',
        h: '11. Cambios, interrupción y fin del servicio',
        blocks: [
          [
            'El servicio está en desarrollo continuo: las funciones, los límites y los proveedores y modelos admitidos pueden añadirse, cambiarse o retirarse, y el servicio puede interrumpirse temporal o definitivamente. Los cambios importantes se escriben en el historial de actualizaciones (noureon.com/updates).',
            'Puedes dejar de usarlo en cualquier momento y exportar o eliminar tus datos; para eliminar una cuenta en la nube, escríbenos como explica el Centro de ayuda.',
            'Si incumples estos términos, pones en peligro el servicio o a otros usuarios, o la ley lo exige, podemos suspender o poner fin a tu acceso.'
          ]
        ]
      },
      {
        id: 'disclaimer',
        h: '12. Exención de garantías',
        blocks: [
          'El servicio se ofrece «tal cual» y «según disponibilidad». En la mayor medida que permita la ley, no damos ninguna garantía, expresa o implícita, de que el servicio sea adecuado para un fin, ininterrumpido, libre de errores, seguro, exacto, completo o no infractor. Esto vale especialmente para los resultados de la IA y los servicios de proveedores externos.'
        ]
      },
      {
        id: 'liability',
        h: '13. Limitación de responsabilidad',
        blocks: [
          [
            'En la mayor medida que permita la ley, no somos responsables de ningún daño indirecto, incidental, especial, consecuente o punitivo derivado del uso o de la imposibilidad de usar el servicio, incluida la pérdida de datos, la pérdida de beneficios, las tarifas de los proveedores y las pérdidas por confiar en un resultado de la IA.',
            'En la mayor medida que permita la ley, nuestra responsabilidad total frente a ti se limita a la cantidad que nos hayas pagado por el servicio; como el servicio actualmente no te cobra, esa cantidad es cero.',
            'La responsabilidad que la ley no permite excluir ni limitar (por ejemplo, la derivada de dolo o negligencia grave, o los derechos que concede la ley local de protección de consumidores) no se ve afectada por esta sección.'
          ]
        ]
      },
      {
        id: 'update',
        h: '14. Cambios en estos términos',
        blocks: [
          'Podemos modificar estos términos. La nueva versión se publica en esta página con la fecha de arriba actualizada, y los cambios importantes también se escriben en el historial de actualizaciones. Si sigues usando el servicio después de que un cambio entre en vigor, aceptas los términos modificados; si no estás de acuerdo, deja de usar el servicio.'
        ]
      },
      {
        id: 'general',
        h: '15. Otros',
        blocks: [
          [
            'Si alguna parte de estos términos se considera inválida o inaplicable, el resto sigue en vigor.',
            'Prevalece la versión en chino tradicional de estos términos; las versiones en otros idiomas son para facilitar la lectura y, si difieren, se aplica la versión en chino tradicional.',
            'Estos términos no sustituyen ningún acuerdo entre tú y un proveedor externo.',
            'Cuando la ley local exija otra cosa, se aplica esa ley.'
          ]
        ]
      },
      {
        id: 'contact',
        h: '16. Contacto',
        blocks: [
          'Para dudas sobre estos términos, escribe a support@noureon.com (sin claves de API ni contraseñas). La cuenta oficial de X es @NoureonAi.'
        ]
      }
    ]
  },

  privacy: {
    title: 'Política de privacidad',
    updated: 'Última actualización: 27 de diciembre de 2026 (desde Noureon 20.4.0)',
    intro: [
      'Esta política explica qué datos trata Noureon, dónde se guardan, quién los recibe, durante cuánto tiempo y qué opciones tienes. Abarca los flujos de datos por defecto y los adicionales que aparecen cuando activas la sincronización en la nube, la ejecución en el servidor, la memoria y otras funciones.',
      'En una frase: Noureon es «primero en local» por defecto, así que las conversaciones, los ajustes y las claves se guardan en tu navegador; lo que envías va a los proveedores de IA y de búsqueda que elijas; solo cuando inicias sesión en una cuenta en la nube, activas la sincronización o haces que el servidor ejecute respuestas, los datos necesarios se guardan en los servidores de Noureon o pasan por ellos. No vendemos datos personales ni tenemos publicidad integrada ni seguimiento entre sitios.',
      '«Primero en local» no significa que cada petición de IA se ejecute sin conexión: para obtener una respuesta de la IA, tu contenido tiene que enviarse al proveedor del modelo.'
    ],
    sections: [
      {
        id: 'summary',
        h: '1. Los datos de un vistazo',
        blocks: [
          [
            'En tu navegador: conversaciones, proyectos y archivo, ajustes, Nouras, notas de memoria (cuenta local, y una copia de las notas de una cuenta en la nube para cuando el servidor no responde), el índice local de las conversaciones pasadas y, si lo activas, sus vectores, claves de API, preferencias de apariencia, datos de la cuenta local.',
            'Enviado a los proveedores de IA y de búsqueda: tus peticiones, el contexto de la conversación, los adjuntos, las instrucciones del sistema y las opciones de modelo que eliges (sección 6).',
            'En la nube de Noureon (cuando inicias sesión y sincronizas): datos del espacio de trabajo (conversaciones, mensajes, proyectos, Nouras, notas de memoria), archivos subidos y generados, datos de recuperación de tus llaves de acceso (que solo tu llave de acceso puede abrir), habilidades y paquetes de habilidades, accesos y ajustes de herramientas de los conectores, credenciales seguras (secciones 4 y 8).',
            'Pasando un tiempo por el servidor de Noureon (cuando eliges la ejecución en el servidor): el historial, las instrucciones del sistema y tu clave que necesita esa respuesta, que se eliminan al terminar la respuesta (sección 7).',
            'Infraestructura de terceros: Supabase, Cloudflare Turnstile, GitHub, Vercel, PeerJS y otras (sección 17).'
          ]
        ]
      },
      {
        id: 'controller',
        h: '2. Quién es el responsable y cómo contactarnos',
        blocks: [
          'Noureon lo opera su equipo de desarrollo. Para dudas de privacidad, cuenta, sincronización, correo o datos, escribe a support@noureon.com, sin claves de API, contraseñas de sincronización ni datos de recuperación. La cuenta oficial de X es @NoureonAi. Quien aloje Noureon por su cuenta es el responsable de los datos de ese despliegue y debe describir sus propias prácticas.'
        ]
      },
      {
        id: 'local',
        h: '3. Los datos guardados en tu navegador',
        blocks: [
          [
            'Por defecto, Noureon guarda en el almacenamiento del navegador (IndexedDB y localStorage) las conversaciones y mensajes, proyectos y archivo, ajustes de la aplicación, Nouras, notas de memoria (cuenta local, y una copia de las notas de una cuenta en la nube para cuando el servidor no responde), el índice local de las conversaciones pasadas y, si activas la búsqueda por significado, sus vectores, las claves de API de los proveedores, las preferencias de apariencia, la información de las imágenes generadas y el perfil local.',
            'Las claves de API guardadas en el navegador se sellan en reposo con una clave que el propio navegador crea para este dispositivo (no se puede exportar y ningún script de la página puede leerla). Esto protege contra una copia de la carpeta del navegador, una copia de seguridad o un volcado del almacenamiento, no contra una página que haya sido tomada por un script. Cuando una cuenta en la nube desbloquea la contraseña de sincronización, este dispositivo recuerda el desbloqueo (también sellado) hasta que pulses bloquear o cierres sesión.',
            'La opción «Proteger las claves de este dispositivo» (Ajustes → Seguridad e inicio de sesión, solo para una cuenta en la nube con contraseña de sincronización y llave de acceso) sella en su lugar las claves de API de este dispositivo con la clave de datos de la bóveda de sincronización: solo se leen tras desbloquear, y tú eliges cuánto dura el desbloqueo (cada visita, 1, 3, 7, 14 o 30 días). Bloqueado, los modelos se siguen mostrando y se te pide desbloquear la primera vez que haga falta una clave; no se sincroniza nada con la nube ni se sobrescribe lo guardado. El interruptor y los días se sincronizan con los ajustes de tu cuenta: tus otros dispositivos los aplican cuando desbloquean la bóveda de sincronización; las claves en sí siguen selladas en cada dispositivo y no se suben por ello.',
            'localStorage guarda además una copia de tu elección de claro/oscuro, para que la página tenga el tema correcto al abrirse.',
            'Las páginas públicas (Centro de ayuda, Términos de uso, Política de privacidad, historial de actualizaciones) también recuerdan en localStorage el idioma que eliges en ellas; no se envía a nadie.',
            'Como PWA, el service worker solo guarda en caché los archivos de la propia aplicación (programas, estilos, iconos), no tus conversaciones ni tus datos personales.',
            'Los datos de conexión de un inicio de sesión en la nube (la sesión) los guarda en el navegador la biblioteca Auth de Supabase.',
            'Borrar los datos del navegador puede eliminar el espacio de trabajo local; los archivos exportados los guardas tú.'
          ],
          'Noureon no usa cookies publicitarias ni de seguimiento y no tiene scripts de análisis de terceros.'
        ]
      },
      {
        id: 'cloud',
        h: '4. Cuentas y sincronización en la nube',
        blocks: [
          [
            'Métodos de inicio de sesión: correo con contraseña, o cuenta de Google. La verificación y el correo los gestiona Supabase Auth; con el inicio de sesión por correo tratamos tu correo y un hash de la contraseña, y con el de Google recibimos los datos básicos que Google facilita (por ejemplo, el correo y el nombre visible). Nunca vemos tu contraseña de Google.',
            'Selector de Google Drive: cuando eliges «Añadir desde Google Drive» en un proyecto, la página carga los scripts del selector y del inicio de sesión de Google (desde apis.google.com y accounts.google.com, así que Google ve esa solicitud) y pide a Google un token que solo puede leer los archivos que elijas; los archivos elegidos van de Google a tu navegador, y el token se guarda en la página solo una hora.',
            'Direcciones web como fuentes del proyecto: un proyecto puede tener direcciones web como fuentes; solo se guarda la dirección con el proyecto (y se sincroniza con él). Cuando el modelo necesita la página, la lee mediante el servicio de lectura de páginas web que elegiste en los ajustes (Tavily o TinyFish, con tu propia clave; cuando responde el servidor, con la clave de esa única respuesta, que no se guarda): la dirección va a ese servicio, el texto de la página vuelve al modelo y no se guarda nada de la página. La pequeña imagen de un sitio en la lista la obtiene tu navegador directamente del sitio (/favicon.ico), así que el sitio ve esa solicitud; si no se puede obtener, se muestra un globo terráqueo.',
            'Consulta de los archivos del proyecto: cuando el modelo puede usar herramientas, los archivos de un proyecto no se envían todos al principio; el modelo recibe los nombres de los archivos y, cuando lo necesita, busca y lee partes él mismo, y solo las partes leídas van al proveedor del modelo que elegiste. Cuando la respuesta la hace la página, el texto se toma de los archivos de este dispositivo; cuando la hace el servidor, este lee esos archivos (PDF, Word, PowerPoint, Excel, texto) de tu propia carpeta de tu almacenamiento en la nube y toma su texto, que solo guarda un rato en la memoria del servidor (no se escribe en ningún otro sitio y se conservan a lo sumo unas decenas de archivos), y no lo conserva tras la respuesta. Las imágenes y los escaneos sin texto no se pueden consultar así y se siguen enviando tal cual con el mensaje a un modelo que pueda verlos.',
            'Tu foto: al iniciar sesión con Google, la página muestra la foto de tu cuenta de Google (su dirección llega con el inicio de sesión; la imagen se carga desde los servidores de Google) hasta que elijas otra. Si eliges la tuya, una imagen redonda pequeña (256 × 256, webp) se guarda en tu cuenta en la nube, en Supabase Storage (un bucket privado que solo tú puedes leer), con una fila en tu perfil que indica que existe; puedes cambiarla o quitarla en Ajustes → Usuario, y al quitarla se borra el archivo. Solo se muestra a ti (en el menú izquierdo y en la pestaña Usuario), nunca a otras personas, y también se guarda en este navegador para que cargue rápido.',
            'El registro, el inicio de sesión, la recuperación de contraseña y el formulario de comentarios usan Cloudflare Turnstile como comprobación anti-bots, por lo que Cloudflare ve datos del navegador y de la conexión.',
            'Dispositivos con sesión iniciada y app de autenticación: Supabase Auth guarda un registro de cada dispositivo con sesión iniciada en tu cuenta (el texto del navegador que envió, la dirección IP desde la que llegó y cuándo se creó y se usó por última vez); la página los muestra en Ajustes → Seguridad e inicio de sesión para que puedas cerrar la sesión de un dispositivo o de todos. La página lee esa lista mediante una función de la base de datos que solo responde a quien pregunta, y cerrar la sesión de un dispositivo borra su registro; además, cada cierre se te avisa por correo. Si configuras una app de autenticación, Supabase Auth guarda su secreto para comprobar los seis dígitos, y quitarla lo borra. Una llave de acceso se guarda como datos de recuperación que solo esa llave puede abrir, con su nombre (por defecto el del dispositivo).',
            'El correo de cuenta que enviamos se usa solo para el acceso y la recuperación de la cuenta: confirmación del registro, restablecimiento de contraseña (un código) y avisos de que se añadió o quitó un método de inicio de sesión, una llave de acceso o una app de autenticación, de que se cambió, borró o restableció una contraseña, o de que se cerró la sesión de un dispositivo (o de todos). Esos avisos dicen desde qué dispositivo y navegador, desde qué dirección IP y aproximadamente desde dónde llegó el cambio (la ciudad y el país, cuando nuestro alojamiento los da). Eso se lee de la solicitud que informó del cambio, se pone en el correo y en ningún otro sitio, y no lo conservamos.',
            'Con la sincronización en la nube activada, Supabase guarda lo necesario para la sincronización entre dispositivos: proyectos, conversaciones, mensajes (con sus metadatos), Nouras, notas de memoria y el registro de sus cambios, los vectores de tus conversaciones pasadas (solo si activas sincronizarlos), metadatos de sincronización, marcas de eliminación (lápidas) y los archivos que subes o creas (en Supabase Storage).',
            'La contraseña de sincronización: las claves y otros contenidos sensibles se cifran primero en el navegador con tu contraseña de sincronización antes de entrar en la bóveda en la nube; sin contraseña de sincronización, las claves de API de los proveedores no se suben. La recuperación se hace con llave de acceso: la clave que protege tus claves de API se sella en tu navegador con tu llave de acceso (Face ID, huella o bloqueo de pantalla del dispositivo), y la nube solo guarda el texto sellado, que el servicio no puede abrir. Noureon no guarda ninguna copia de la contraseña de sincronización que el servicio pueda abrir: la antigua recuperación por correo, que guardaba una copia cifrada con una clave del servidor, se retiró en noviembre de 2026 y todas las copias se borraron.',
            'Puedes elegir no iniciar sesión en una cuenta en la nube; entonces ninguno de estos datos sale de tu dispositivo (aparte de las peticiones que envías a los proveedores).'
          ]
        ]
      },
      {
        id: 'providers',
        h: '5. Los proveedores externos que configuras',
        blocks: [
          [
            'Los proveedores que puedes usar incluyen Google Gemini, OpenRouter (que traslada las peticiones a los fabricantes de modelos), NVIDIA API Catalog, OpenCode Go (un servicio por suscripción que ejecuta modelos de varios fabricantes) y los servicios de búsqueda Tavily y TinyFish. Configura solo los que uses.',
            'Estos proveedores tratan tus datos según sus propios términos y políticas de privacidad, incluido si los registran, los conservan o los usan para entrenar; no lo controlamos y te sugerimos revisar los ajustes de cada uno.',
            'Por defecto tus claves se guardan en el navegador y el navegador llama directamente al proveedor, de modo que las peticiones no pasan por el servidor de Noureon; las excepciones son cuando eliges la ejecución en el servidor y los puntos de proxy de este sitio (más abajo).',
            'OpenCode Go y NVIDIA no aceptan peticiones enviadas directamente por un navegador. Por eso, cuando la respuesta la hace tu navegador (por ejemplo, con una cuenta guardada solo en tu dispositivo), la petición pasa por nuestro servidor, o por las funciones de este sitio (/api/opencode-chat, /api/nvidia-chat) si no se puede llegar al servidor. A una petición a OpenCode se le añaden las cabeceras que pide a un cliente (un User-Agent y el identificador de la conversación, para que OpenCode pueda enrutar y reutilizar su caché). Tu clave y lo que envías solo pasan: no los almacenamos ni los escribimos en ningún registro, y tu dirección IP solo se usa un momento, en memoria, para limitar cuántas peticiones se hacen. Se aplican las reglas propias de OpenCode Go sobre conservación de datos, que varían según el modelo: por ejemplo, Grok, GPT Luna y Claude Haiku 5.5 conservan los datos 30 días, y Gemini 4 Argon usa tus mensajes y respuestas para entrenar los modelos de Google (el selector lo indica).',
            'Si has introducido una clave de OpenCode Go, la página pregunta a OpenCode (opencode.ai) cuánto queda de los límites de tu plan de 5 horas, semanal y mensual, para dibujar los anillos de uso sobre tu foto al pie de la columna de iconos de la izquierda (en el teléfono, sobre Extensiones en el menú izquierdo). Esta petición va de tu navegador directamente a OpenCode (sin pasar por nuestro servidor), con tu clave en la cabecera Authorization y nada más; la respuesta (porcentajes y horas de reinicio) solo se muestra en pantalla y se guarda en memoria un minuto, sin almacenarse.',
            'Si has introducido una clave de OpenRouter, la página pregunta a OpenRouter (openrouter.ai) por el límite de gasto de esa clave y lo gastado con ella; un anillo sobre tu foto al pie de la columna de iconos de la izquierda (en el teléfono, sobre Extensiones en el menú izquierdo) solo se dibuja si has fijado un límite de gasto para la clave en OpenRouter. Esta petición va de tu navegador directamente a OpenRouter (sin pasar por nuestro servidor), con tu clave en la cabecera Authorization y nada más; los importes solo se muestran en pantalla y se guardan en memoria un minuto, sin almacenarse.'
          ]
        ]
      },
      {
        id: 'sent',
        h: '6. Lo que se envía a los proveedores',
        blocks: [
          [
            'Cuando envías un mensaje, el contenido necesario de la petición, el contexto de la conversación, los adjuntos que eliges y las entradas de medios generados, las instrucciones del sistema (incluidos tus recuerdos, el Noura en uso, las instrucciones y las fuentes (los textos y los archivos, que se envían como adjuntos al modelo que elegiste y, si no lee un tipo de archivo, se convierten antes en texto o PDF) del proyecto en el que está la conversación y el texto completo de las habilidades que elegiste con / o que el modelo cargó) y las opciones de modelo van al proveedor de modelo que elegiste; cuando hace falta una búsqueda, los términos de búsqueda y las direcciones que pegaste van al proveedor de búsqueda.',
            'Paneles interactivos: cuando has cambiado algo en un panel, las palabras y los números que muestra ahora se envían al modelo con tu siguiente mensaje. Cuando un panel va a mostrar fotos, las palabras de búsqueda que escribió el modelo se envían al proveedor de búsqueda que configuraste. Cuando preguntas algo debajo de una foto ampliada, el nombre de la foto y el sitio del que procede se envían al modelo con tu pregunta; un modelo que ve imágenes recibe también la foto.',
            'El Consejo de modelos, la investigación profunda y la revisión visual envían peticiones del mismo tipo a cada uno de los modelos que elegiste.',
            'Los adjuntos que algunos modelos no pueden leer los convierte antes en un paquete de texto el modelo de traducción que fijaste, y luego se entregan a los modelos que los necesitan.',
            'El nombre de archivo de cada adjunto, con su número en el mensaje, se envía al modelo junto con el adjunto (por ejemplo «File 1 of 2 in this message: contract.pdf») para que sepa a cuál te refieres; un nombre de archivo puede contener datos personales, así que nómbralos teniendo esto en cuenta.',
            'Puedes revisar el mensaje y los adjuntos antes de enviarlos; una vez enviados, quedan sujetos a las reglas del proveedor.'
          ]
        ]
      },
      {
        id: 'server',
        h: '7. Respuestas hechas por el servidor de Noureon',
        blocks: [
          'Para los usuarios que han iniciado sesión en una cuenta en la nube, las respuestas las hace por defecto el servidor de Noureon, de modo que una respuesta continúe cuando se cierra la página. En Ajustes → Privacidad puedes pasar a hacerlas solo en tu dispositivo.',
          [
            'Lo que se envía: el navegador envía al servidor el historial de la conversación, las instrucciones del sistema, el modelo elegido y la clave del proveedor (y la clave de búsqueda cuando se usa búsqueda) que necesita esa respuesta.',
            'Conservación de las claves: las claves se guardan cifradas, solo para esa respuesta, y se eliminan cuando termina; como máximo 2 h 15 min para una respuesta normal, 30 minutos para la generación de imágenes y 3 horas para la investigación profunda (que puede pausarse hasta 2 horas). Nunca se guardan a largo plazo ni se escriben en registros o mensajes de error, y los mensajes de error que devuelven los proveedores se limpian antes de claves. Las únicas excepciones son las tareas programadas que crees y los programas en segundo plano de tus espacios; consulta «Tareas programadas» y «Espacios» más abajo.',
            'Nombre de la conversación: la página pone nombre a una conversación nueva. Cuando la respuesta se hace en el servidor, la página también pide al servidor que le ponga nombre si la página se cierra antes de poder hacerlo; el servidor pide entonces un título al modelo de la respuesta, con la clave de esa respuesta, a partir de los primeros mensajes de la conversación (acortados), pero solo si un poco después la conversación sigue sin nombre. El título es lo único que escribe, y no se guarda nada nuevo.',
            'La respuesta: el servidor escribe la respuesta en el mismo espacio de trabajo en la nube que la aplicación ya sincroniza.',
            'Mensajes añadidos durante una respuesta: lo que añades con «guiar» mientras se hace una respuesta viaja por la misma conexión cifrada hasta el servidor que la hace y se guarda solo durante esa ejecución; los archivos que lo acompañan se guardan antes en tu propio almacenamiento en la nube, como cualquier adjunto, y el servidor los lee de ahí; cuando el modelo lo toma, el servidor lo escribe en tu espacio de trabajo en la nube como un mensaje normal de la conversación (como uno que envías tú) y lo pasa, con el resto, al proveedor de modelo que elegiste. Un mensaje que el modelo no llegó a tomar se escribe en el registro de la respuesta para que tu navegador lo envíe como el mensaje siguiente al terminar la respuesta. Todo se conserva como el resto de la conversación, hasta que la elimines.',
            'Las respuestas que deben terminarse en el navegador (cámara), los usuarios sin sesión iniciada y los chats temporales se hacen siempre en tu dispositivo y no se envían al servidor.',
            'Registros de ejecución: el servidor guarda un registro de cada ejecución (sin claves), para que una ejecución pueda retomarse tras un reinicio del servidor y, una vez terminada, se conserva como registro de la petición de esa respuesta hasta que se retira; el prompt y las imágenes de referencia de una imagen se eliminan del registro cuando termina la imagen. Los registros del servidor tienen una línea por evento y no contienen el contenido de las peticiones, claves ni tokens; los campos cuyo nombre parece un secreto se ocultan.',
            'Límites: como máximo 5 respuestas a la vez por persona, 10 nuevas por minuto, peticiones de hasta 25 MB.'
          ]
        ]
      },
      {
        id: 'features',
        h: '8. Flujos de datos de cada función',
        blocks: [
          'Función por función, esto es lo que pasa por dónde.',
          [
            'Modo avanzado (Python): cuando lo ejecuta el servidor, el código que escribe el modelo y los archivos que adjuntaste van al servidor de entorno aislado de Noureon y se ejecutan en un contenedor aislado con recursos limitados y sin red propia (solo llega a un sitio a través del proxy de filtrado del servidor, que te pregunta por cada sitio no permitido; puedes desactivarlo en Ajustes → Privacidad), que se elimina al terminar la respuesta; los archivos creados se guardan en tu propio almacenamiento en la nube y se listan en la respuesta, hasta 500 MB por usuario, y los archivos a los que ya no remite ninguna conversación se eliminan automáticamente al cabo de un día aproximadamente. Cuando se ejecuta en el navegador, el código se ejecuta en una página aislada (run.noureon.com) con Pyodide, cargado desde jsDelivr.',
            'Vista previa de HTML: un archivo HTML hecho por el modelo lo muestra una página de run.noureon.com dentro de un marco aislado (sin el permiso de mismo origen). El archivo solo recibe su propio código; no puede leer el almacenamiento, las cookies, las conversaciones ni las claves de Noureon, abrir ventanas, enviar formularios ni manejar la app. Pero, como cualquier página web, puede cargar imágenes, scripts y datos de otros sitios, y esos sitios ven tu dirección de conexión y lo que el archivo les envía (sin referente). Previsualiza solo archivos de una fuente de confianza.',
            'Investigación profunda: el plan, las notas, las páginas buscadas y leídas, el informe y el progreso se guardan en tu espacio en la nube; las páginas las lee el servidor en tu nombre; las búsquedas usan la clave del proveedor de búsqueda que fijaste. El archivo PDF, Word o Markdown se crea en el momento de exportar.',
            'Preparación de adjuntos y direcciones: cuando el servidor hace la respuesta, la lectura del contenido de los archivos de Word, PowerPoint y Excel, la redacción como texto, por tu modelo de traducción, de los documentos que el modelo no puede leer y la lectura de las páginas cuyas direcciones aparecen en tu mensaje se hacen en el servidor, así que terminan aunque cierres la página. Tus adjuntos originales y la clave del modelo de traducción (y la de búsqueda cuando se leen direcciones) se envían al servidor solo para esa respuesta; las claves se guardan cifradas, se usan solo para esa respuesta y se eliminan al terminar. El proveedor del modelo de traducción se llama con tu propia clave. Si el servidor se reinicia a mitad de camino, estos pasos se repiten desde el principio, por lo que el proveedor del modelo de traducción puede cobrar dos veces.',
            'Búsqueda web: cuando un modelo no puede buscar por sí mismo, el servidor redacta la consulta de búsqueda a partir de la conversación con el modelo que elegiste (con tu propia clave), la envía a tu proveedor de búsqueda y pone las páginas encontradas delante de la petición como «paquete de búsqueda»; la consulta, las páginas y la respuesta se escriben en tu espacio en la nube. Si el servidor se reinicia, la búsqueda puede repetirse.',
            'Generación de imágenes: cuando la hace el servidor, el prompt, las opciones (proporción, tamaño, ajustes avanzados), las imágenes de referencia que adjuntaste y la clave de OpenRouter van al servidor por HTTPS; el servidor pide la imagen al punto de imágenes de OpenRouter con tu clave y guarda la imagen en tu propio espacio en la nube. El prompt y las imágenes de referencia se guardan con el registro de la ejecución (sin la clave) hasta que termina la imagen. No se crean vistas previas. Si el servidor se reinicia a medias, la petición puede enviarse de nuevo y tu cuenta de OpenRouter puede cobrarse dos veces.',
            'Imágenes que un modelo de texto dibuja por sí mismo: cuando a un modelo de texto que lee imágenes y llama a herramientas se le permite dibujar (eliges un modelo de imágenes en «Modelos que puede llamar»), el servidor usa dos claves tuyas para esa respuesta, la del modelo de texto y la del modelo de imágenes (OpenRouter), ambas guardadas cifradas solo durante esa respuesta. El prompt que escribió el modelo de texto y las imágenes de referencia que nombra (leídas de tu espacio en la nube o de tu mensaje) van al modelo de imágenes con tu clave. Copias pequeñas (de 512 píxeles como máximo) de las imágenes que el modelo de texto mira o acaba de dibujar van al proveedor del modelo de texto para que pueda verlas. Copias diminutas (unos 120 píxeles, 40 como máximo por respuesta) se guardan con el registro de pasos de esa respuesta en tu conversación, para que los pasos se vean igual en cada dispositivo; las imágenes en sí siguen en tu espacio en la nube (las dibujadas no cuentan en los 500 MB). El permiso «Generación de imágenes» se guarda en tus ajustes y se sincroniza con ellos.',
            'Consejo de modelos: cuando lo celebra el servidor, el navegador envía el historial, tu mensaje y adjuntos, los miembros y el modelo de síntesis, lo que debe decirse en cada tipo de llamada (incluidas instrucciones del sistema, memoria y Nouras) y las claves de los proveedores usados (y las claves de búsqueda cuando busca). El servidor consulta cada modelo con tu clave; lo que respondieron los miembros ya terminados se guarda con la ejecución para que un reinicio no los vuelva a consultar, y se elimina cuando termina el consejo; la síntesis se rehace tras un reinicio, por lo que el proveedor del modelo de síntesis puede cobrar dos veces. Cada llamada a un modelo dura como máximo 30 minutos. Con la búsqueda web activada, las palabras que busca cada miembro van a Tavily o TinyFish (o a Google, para Gemini) y las páginas que abre se leen con el lector de páginas de Noureon, como en una respuesta; los miembros solo leen tus conectores con herramientas de lectura puestas en «Permitir». La síntesis se hace como una respuesta: con Python, archivos y herramientas de línea de comandos cuando la respuesta los tendría, y los conectores según tus ajustes.',
            'Revisión visual: cuando la revisión automática está activada y una respuesta escribe una presentación, el servidor dibuja las diapositivas como imágenes, se las muestra al modelo que elegiste con tu propia clave y escribe en la conversación cualquier respuesta corregida; las imágenes no se guardan. Cuando pulsas Reintentar en una nota, el navegador envía al servidor el texto de la respuesta, sus archivos de presentación (su ubicación en tu espacio en la nube) y la conversación anterior, y el servidor los revisa de nuevo de la misma manera.',
            'El modelo de criterio: con una clave del proveedor que elijas (el proveedor y el modelo se eligen en Ajustes → Gestión de modelos: OpenRouter, con Typesafe Jev 1.16 o Google Gemini Decision 2, o Google Gemini, con Gemini Decision 2 directamente desde Google), el texto de cada mensaje (con breves extractos de hasta seis mensajes anteriores, si hay un archivo adjunto y los nombres y descripciones de las herramientas de línea de comandos que dejas que el modelo use por sí mismo) se envía desde el navegador a la API Decisions de ese proveedor (la de OpenRouter o la API de Gemini de Google), donde un pequeño modelo de criterio decide si el mensaje necesita una búsqueda web, un archivo descargable, un gráfico o una herramienta de línea de comandos. Se usa tu propia clave de ese proveedor y Noureon no guarda nada; en una conversación de imágenes solo se envían el texto de la petición de imagen, los límites del modelo de imágenes (imágenes por solicitud e imágenes de referencia) y cuántas imágenes de referencia se adjuntan (no las imágenes en sí), para decidir cuántas imágenes se quieren, qué proporción, si es un collage y si pide más de lo que el modelo puede hacer. Cuando creas una tarea en la página Programadas o cambias lo que hace, también puede enviarse el texto de la tarea para una pregunta: si hace falta la web para hacerla, o tus propias cosas, como tu correo y tu calendario. Sin clave, con una llamada fallida o demasiado lenta, la aplicación decide con sus propias listas de palabras; tras dos fallos seguidos no se vuelve a intentar durante diez minutos. No hay un interruptor aparte, y elegir «solo en mi dispositivo» no lo desactiva, porque la llamada la hace el navegador.',
            'Habilidades: las habilidades que pegas se guardan en tu propia cuenta en la nube (solo tú puedes leerlas y cambiarlas; el servidor las lee con su rol de servicio); un paquete zip de habilidad se guarda en un depósito privado, en una carpeta que solo tú puedes leer y cambiar, y su lista de archivos en la fila de la habilidad. Cuando eliges una habilidad con /, o el modelo decide cargar una, el texto completo va con el mensaje al proveedor que elegiste (y pasa por el servidor cuando es el servidor quien hace la respuesta, que lee solo la usada). Cuando el modelo lee un archivo de texto de una habilidad (como máximo 20 000 caracteres y 10 archivos por respuesta), el contenido va al proveedor del mismo modo. Una habilidad que no se pidió ni se cargó no se envía. Cuando eliminas una habilidad, se elimina con su zip; un zip al que ya no apunta ninguna habilidad lo retira la limpieza diaria del servidor.',
            'Herramientas de línea de comandos: la lista de herramientas que añadiste se guarda en tus ajustes (y se sincroniza con ellos). Una herramienta solo se ejecuta en un contenedor aislado del servidor de entorno aislado; el comando que escribe el modelo y los archivos de la conversación se tratan como arriba; el programa de la herramienta lo descarga el anfitrión del entorno aislado desde su versión oficial (GitHub) y lo comprueba con un hash. La página Extensiones carga el icono de cada proyecto desde GitHub, por lo que GitHub ve esa petición.',
            'Conexiones a sitios: cuando una herramienta o el Python que escribe el modelo necesita Internet (descargar un vídeo, leer una red social, obtener datos o imágenes, instalar un paquete de Python), solo puede llegar a él a través del proxy de filtrado del anfitrión del entorno aislado. El proxy decide según tus reglas en Ajustes → Permisos (permitir, preguntar o rechazar; pypi.org, files.pythonhosted.org, registry.npmjs.org, github.com y dos anfitriones de archivos de GitHub están permitidos al principio); de un sitio sin regla se pregunta en la conversación, y no responder en 10 minutos cuenta como rechazo. El proxy solo abre los puertos 80 y 443, resuelve él mismo el sitio y rechaza toda dirección interna del servidor (la propia máquina, redes privadas y de pods, direcciones de enlace local y de metadatos, y su propia dirección pública), digan lo que digan las reglas. Ve el nombre del sitio y el puerto, nunca la página ni lo que se envía, y registra el nombre del sitio y el puerto con la decisión (sin dirección de página ni contenido). Tus reglas se guardan en tus ajustes (y se sincronizan con ellos).',
            'Credenciales seguras: una credencial que añades para una herramienta (por ejemplo, la cookie de acceso de una cuenta) se guarda cifrada con AES-256-GCM en el servidor, bajo una clave maestra que solo existe en el entorno del servidor y vinculada a ti y al nombre de la credencial, en una tabla que solo el servidor puede leer. Solo se pone en el entorno de la herramienta (o en el archivo de acceso que la herramienta guardaría por sí misma, para un solo comando) mientras se ejecuta tu propia herramienta; lo que imprime el comando se limpia de la credencial antes de que lo vean el modelo o la página, y el modelo nunca recibe el valor. Puedes verla, sustituirla o eliminarla en Ajustes → Permisos; se elimina cuando la eliminas tú o eliminas la cuenta.',
            'Conectores: cuando conectas uno (por ahora más de noventa servicios, como Google, Notion, GitHub, Dropbox y Canva; la lista completa está en Extensiones → Conectores), inicias sesión en la página del propio servicio (Noureon nunca ve tu contraseña); el servidor guarda el token de acceso y el de renovación cifrados con AES-256-GCM, bajo una clave maestra que solo existe en el entorno del servidor y vinculada a ti y al conector, en una tabla que solo el servidor puede leer, y nunca los entrega al navegador ni al modelo. El servidor también guarda la lista de herramientas del servicio y lo que permites para cada una (permitir, preguntar o rechazar). Los conectores solo se usan en respuestas hechas por el servidor, no en conversaciones temporales. Cuando el modelo usa una herramienta, el servidor llama al servicio con tu token y envía lo que el servicio devuelve (por ejemplo, el contenido de una página o de una incidencia) al proveedor de modelos que elegiste, como parte de la conversación; una herramienta en «preguntar» muestra antes sus parámetros exactos en una tarjeta. Una respuesta hace como máximo 30 llamadas a servicios, y un resultado se corta a los 30 000 caracteres. Al desconectar, el token se revoca en el servicio cuando este lo permite y se borra todo lo que se guarda aquí; GitHub no ofrece revocación: para cancelar la autorización allí, quita Noureon en Settings → Applications. Algunos servicios no piden iniciar sesión: no hay token, el servidor solo guarda que lo añadiste y, cuando el modelo lo usa, le envía lo que contiene la llamada a la herramienta. De los logotipos de conectores de la página Extensiones, la tarjeta de confirmación y los ajustes, unos pocos (Google, Notion, Linear y otros) se cargan desde GitHub (el de Pally desde pally.com), por lo que esos sitios ven esa solicitud; los demás vienen del sitio de Noureon.',
            'Iconos y nombres de las fuentes citadas: junto a una fuente en una respuesta se muestran el pequeño icono y el nombre del sitio. El servidor de Noureon los obtiene (leyendo el marcado de la propia página del sitio, solo sitios públicos, con límite de tamaño y de tiempo y comprobando cada redirección), de modo que los sitios que miraste quedan entre tú y el servidor de Noureon y no se consulta a ningún servicio de iconos de terceros.',
            'Paneles interactivos: el programa que el modelo escribe para un panel se ejecuta solo en tu navegador, en un entorno cerrado que no puede acceder a Internet, a la página ni a tus otros datos. Los números y opciones que ajustas se guardan con ese mensaje (y se sincronizan si has iniciado sesión con la sincronización activada) y se ven cuando compartes la conversación. Si un panel no funciona, la página envía una vez más su programa, el error y tu pregunta al mismo modelo para corregirlo, con tu propia clave.',
            'Fotos en los paneles interactivos: las palabras de búsqueda que el modelo escribe para una foto se envían al proveedor de búsqueda que elegiste, con tu clave (Tavily o TinyFish; si no se encuentra nada, el otro si tienes una clave para él). Las direcciones de las páginas e imágenes encontradas se envían después al servidor de Noureon, que lee las imágenes de esas páginas, las reduce y las pasa a tu navegador; solo se conecta a sitios públicos, comprueba cada redirección y nunca recibe tu clave. Las páginas que nuestro servidor no puede leer las lee TinyFish (si usas TinyFish). Para elegir una foto que muestre de verdad lo buscado, unas copias pequeñas de las candidatas, las palabras de búsqueda y los títulos de las páginas de origen van de tu navegador al modelo de criterio que elegiste; sin clave para él, van, con tu pregunta, al modelo de esa respuesta (solo si puede ver imágenes), con tu propia clave. Una imagen permanece unos minutos en la memoria del servidor, no se almacena, y su dirección no se escribe en los registros; para evitar abusos, las peticiones se cuentan durante un breve tiempo por dirección IP. El sitio donde está la imagen ve nuestro servidor, no a ti; solo te conectas tú a ese sitio si abres la fuente o el nombre del sitio que hay encima de una foto ampliada. El enlace, la página de origen y el título de una foto se guardan con el mensaje; cuando alguien abre una conversación que compartiste, sus fotos también pasan por nuestro servidor.',
            'Comentarios y propuestas de Noura: estos formularios son opcionales y envían solo los campos que rellenas, solo a través del proxy del mismo origen de este sitio (/api/google-form-submit, que exige una comprobación de Turnstile); si el operador no ha fijado un punto de recepción, el proxy no reenvía nada. Lo enviado va al formulario de Google que configuró el operador.',
            'Compartir una conversación: cuando compartes una, el servidor la lee de tu espacio de trabajo en la nube y guarda su contenido tal como está en ese momento (una instantánea) en un registro del enlace, con su título, el permiso elegido y un código; tu nombre solo se añade si marcas «Mostrar mi nombre». Los archivos que usa la conversación (adjuntos, archivos creados e imágenes) se copian a una carpeta de almacenamiento pública. La memoria (notas y lo recordado), las instrucciones de una Noura, tus claves y las instrucciones del sistema no se copian. Cualquiera con el enlace puede leer la instantánea sin iniciar sesión; la página pide a los buscadores que no la indexen y no envía su dirección al seguir un enlace que contenga, pero considera el enlace público. Cuando alguien con una cuenta en la nube abre el enlace, la instantánea se muestra dentro de su propia aplicación (solo en su navegador, sin guardarse); con un enlace «se puede continuar», se guarda como conversación suya al enviar el primer mensaje, sin cambiar la tuya. Noureon no guarda una lista de quién leyó un enlace. Cualquiera puede denunciar un enlace desde su página; la denuncia (con una nota opcional de hasta 500 caracteres) se guarda junto al enlace, con una huella de un solo sentido de la dirección de red del lector que solo sirve para contar cuántos lectores distintos lo denunciaron, y nos avisan por correo. Un enlace denunciado por tres lectores distintos se pone en pausa (deja de funcionar y quien lo abre ve que está en revisión) hasta que lo revisemos; cuando un enlace se retira tras la revisión, escribimos al correo de la cuenta de quien lo compartió y esa conversación ya no se puede compartir; mientras está retirado su contenido se conserva pero no se muestra a nadie, y si deshacemos el retiro el enlace vuelve a funcionar (y volvemos a escribir a quien lo compartió), mientras que eliminar el registro (o quitarlo tú) elimina también el contenido.',
            'Compartir un proyecto: el servidor guarda la lista de miembros de un proyecto compartido (la cuenta, el rol y la hora de entrada), sus enlaces de invitación y, en las invitaciones por correo, la dirección, el rol y la hora. Mientras una persona sea miembro, el servidor lee las conversaciones, mensajes, instrucciones, fuentes y notas de memoria del proyecto del espacio en la nube del propietario y se las entrega (se quitan los rastros de la memoria usada en respuestas anteriores a compartir el proyecto). Los correos de invitación salen de la dirección oficial de Noureon y se cuentan por remitente en la última hora (20 como máximo). Los archivos de un proyecto solo cuentan en el almacenamiento del propietario. Cuando un miembro se va, o el propietario expulsa a uno, lo que esa persona escribió en el proyecto vuelve a su propio historial, en su propia cuenta, y deja de formar parte del proyecto. Si se conserva una copia (la elige quien se va, o el propietario si expulsa a alguien, que no puede rechazarla), el servidor copia esas conversaciones, y los archivos que contienen, a la cuenta del propietario, donde cuentan en su almacenamiento (lo que no cabe se omite y se marca en el texto) y donde el propietario puede borrarlas. El propietario puede sacar del proyecto la conversación de cualquier miembro, pero no puede borrarla. Las fuentes que una persona añadió al proyecto se guardan en la cuenta del propietario. Los demás miembros de un proyecto ven el nombre y la imagen de un miembro (la elegida en Noureon, si no, la foto de su cuenta de Google). Para abrir un proyecto compartido al instante, tu navegador guarda, solo para tu cuenta, la última lista de sus conversaciones (títulos, nombres de quienes las escribieron y primeras palabras de los últimos mensajes) y de sus archivos (nombres y tamaños, y las primeras palabras de una nota); salir del proyecto o ser expulsado la borra.',
            'Agente de navegador (con invitación): cuando el modelo maneja un navegador, se ejecuta un navegador aparte en el servidor de navegadores de Noureon (uno por persona, en pausa al terminar la tarea; como máximo 2 horas por tarea y 30 minutos de inactividad, con un aviso a los 20 y a los 10 minutos restantes). El texto y las imágenes de las páginas que visita y lo que hace se envían al proveedor de modelo que elegiste, como cualquier otro resultado de herramienta; si elegiste en los ajustes un modelo aparte para el navegador, van con el encargo al proveedor de ese modelo, con tu clave (al del modelo del chat si no se puede usar), y el resumen del resultado va después al proveedor del modelo del chat; cuando escribes en la conversación mientras el navegador trabaja, el título, la dirección y un fragmento breve del texto de su página también van al modelo del chat, para que sepa cómo va; mientras tú tienes el control, el modelo no ve la pantalla. La pantalla en directo va del servidor de navegadores directamente a tu navegador. Este navegador se conecta a los sitios desde nuestro servidor, así que los sitios ven la dirección de nuestro servidor, no la tuya. Las contraseñas que decides guardar se sellan (cifradas y ligadas a tu cuenta) y se guardan en la nube de Noureon; para rellenar un inicio de sesión, el servidor lo abre y lo entrega al servidor de navegadores, que lo rellena solo en el sitio para el que se guardó y nunca lo da al modelo, a un registro ni a un evento, de modo que el servidor puede leer tus contraseñas guardadas en ese momento (como con los inicios de sesión de los conectores). Un código de verificación que escribes se transmite igual y no se guarda. Los datos de tarjeta que escribes van desde tu navegador directamente al servidor de navegadores por HTTPS, se mantienen en memoria solo hasta rellenarlos y nunca se escriben en un registro, se guardan ni se envían al modelo ni al servidor principal de Noureon. El estado de sesión del navegador (cookies y datos de sitios) se sella y se guarda en tu almacenamiento en la nube para que sigas con la sesión iniciada, junto con las direcciones de las páginas abiertas, que se vuelven a abrir cuando hace falta (salvo una página que pide una tarjeta). El estado de sesión guardado no contiene el registro de pestañas del navegador ni lo escrito en los formularios. Tras una tarea, el propio navegador queda en pausa en el servidor de navegadores hasta una semana (en memoria los primeros 30 minutos y después en un disco cifrado), con sus páginas y sesiones tal como estaban, cerrando antes la página que pida una tarjeta; se borra cuando eliminas tus datos de sesión o se te retira el acceso. Tu código de invitación, los que repartes y quién los ha usado se guardan con tu cuenta: quien te dio un código ve tu correo en parte oculto, y quienes gestionan Noureon pueden ver quién invitó a quién y retirar el acceso. Un archivo que adjuntas va a un sitio web solo si lo confirmas cada vez (el agente de navegador lo pone en un campo de archivo de la página); un archivo que el navegador descarga para ti se guarda en tus propios archivos del almacenamiento en la nube de Noureon. La última imagen de la página en la que se detuvo el navegador se guarda, en pequeño, con el mensaje del trabajo (en su conversación, como el resto) para que la etiqueta del trabajo pueda mostrarla; forma parte de un enlace compartido de la conversación y se elimina con la conversación.',
            'Extensión de Chrome: una vez conectado un ordenador, y cuando el modelo necesita ver una página, la extensión envía el texto y las imágenes de las pestañas de la tarea (la página que estaba al lado al enviar el mensaje, las que añadiste, las que abrió) y lo que se hizo, a través del servidor de Noureon, al proveedor del modelo que elegiste, como otros resultados de herramientas; el texto que marcas para preguntar también va con tu mensaje. Las demás pestañas no se leen; la lista de tus pestañas y sus miniaturas solo se muestran en el panel y no se envían a nuestro servidor. El título y la dirección de la página que estaba junto a un mensaje y el nombre de cada paso (el sitio, el título de la página, el nombre de un botón) se guardan en la conversación y se sincronizan; la imagen de cada paso se queda en la extensión en ese ordenador, 200 como máximo, y desaparece al quitar la extensión. Lo que hay en los campos de contraseña, código y tarjeta no se da al modelo y se tapa antes de tomar una imagen. Los archivos traídos a la conversación se guardan en tus archivos en la nube. Los sitios ven tu propio ordenador y tu propia sesión. El servidor guarda, de cada ordenador conectado, su nombre (navegador y sistema), un identificador, cuándo se usó por última vez y si se desconectó, solo para mostrarlos y desconectarlos. La extensión pide acceso a todos los sitios porque no se puede saber de antemano dónde la usarás; solo lee una página cuando usas el panel, capturas la pantalla, preguntas por texto marcado o haces que el modelo trabaje allí.',
            'Tareas programadas: cuando creas una tarea en un chat o en la página Programadas, el servidor guarda su nombre, contenido, horario, zona horaria y modelo, y los ajustes con los que se ejecuta (las instrucciones del sistema, con tus instrucciones personalizadas y las notas de memoria dadas en ese momento). Como tu navegador puede estar cerrado cuando se ejecuta, las claves que usa la tarea (la del proveedor del modelo y, si las usa, las de búsqueda, imágenes, transcripción de documentos o búsqueda por significado) permanecen en el servidor mientras la tarea está activa: cifradas con AES-256-GCM bajo una clave maestra que solo existe en el entorno del servidor, vinculadas a ti y a esa tarea, en una tabla que solo el servidor puede leer, nunca devueltas al navegador ni escritas en los registros. Se borran cuando la tarea se pausa, termina o se elimina; cuando cambias una clave, la página da la nueva a las tareas activas. Al ejecutarse, el contenido de la tarea y los últimos mensajes de su chat van al proveedor de modelo que elegiste, como en una respuesta normal; las acciones de conectores con «preguntar cada vez» se hacen sin preguntar. Cuando compartes una tarea, el servidor guarda su nombre, contenido y horario tal como están en ese momento, y el nombre de tu cuenta, y cualquiera que tenga el enlace puede leerlos sin iniciar sesión, hasta que pulses «Dejar de compartir» en la página de ese enlace o elimines la tarea; tus instrucciones, tu memoria y tus claves no se incluyen. Las sugerencias de la página Programadas se hacen enviando los títulos y el comienzo de tus últimos 24 chats como máximo, con tu propia clave, a un modelo pequeño de tu proveedor; el resultado se queda en este dispositivo y se renueva una vez al día. Si creas una tarea sin nombre, su contenido se envía del mismo modo a ese modelo pequeño para ponerle uno.',
            'Espacios: el servidor guarda el nombre y el icono del espacio, el código de su página y de su programa en segundo plano, sus 12 últimas versiones anteriores, lo que registra, los archivos que contiene (en tu propia carpeta de la nube), qué cosas tuyas y qué sitios dice usar, y su modelo, en tablas que solo el servidor puede leer. La página de un espacio se ejecuta en tu navegador dentro de un marco cerrado: no puede leer la página de Noureon, tu sesión ni tus claves, y no puede acceder a la red por sí misma; todo lo que pide lo obtiene el servidor de Noureon, y solo lo que declaró. Un espacio que hiciste tú puede usar directamente lo que tienes en Noureon: tus archivos y el uso del almacenamiento, chats, proyectos, memoria, tareas programadas, nombre y correo de la cuenta, ajustes, Nouras, habilidades, enlaces compartidos, el registro de respuestas, el consumo de tus proveedores y conectores (nunca claves, contraseñas ni inicios de sesión); puede añadir a tu memoria, ejecutar o pausar tus tareas programadas y usar las acciones de conectores que hayas permitido; uno que alguien compartió contigo primero enumera lo que quiere usar y te pregunta. Cuando un espacio lee un sitio, el sitio ve nuestro servidor, no a ti; cuando pregunta a un modelo o busca, la pregunta y lo que la acompaña se envían al proveedor de modelo o de búsqueda que elegiste, con tu propia clave. Cuando el modelo hace un espacio, primero ejecuta unas líneas para ver cómo son los datos reales; lo que ve se envía al proveedor de modelo que elegiste y no se guarda nada. Una clave que necesita un espacio abierto viaja con esa única petición y se descarta después. Como un programa en segundo plano también se ejecuta con la página cerrada, las claves que usa se quedan en el servidor, cifradas con AES-256-GCM y vinculadas a ti y a ese espacio; se borran cuando el programa se detiene, cuando eliminas el espacio o cuando quitas esa clave en Noureon. Al crear o cambiar un espacio, tu navegador toma una imagen de él, que se envía a tu proveedor de modelo si el modelo ve imágenes, para que revise su trabajo; no se guarda. Cuando compartes un espacio, el servidor guarda la página, el programa en segundo plano, el nombre y el icono tal como están en ese momento, y el nombre de tu cuenta, que puede leer sin iniciar sesión cualquiera que tenga el enlace; lo que registra y sus archivos solo se añaden si marcas que estás de acuerdo, y entonces los archivos se copian a una carpeta de almacenamiento pública (su dirección no se puede adivinar, pero puede leerlos cualquiera que tenga el enlace). Las claves y los inicios de sesión de los conectores nunca se comparten. Cuando un espacio usa la cámara, el micrófono o tu ubicación, esta página los abre después de que lo permitas y entrega la imagen, el sonido y el lugar solo a ese espacio; el servidor de Noureon no los recibe, salvo que el espacio los guarde (en tu propio espacio), pregunte a un modelo sobre ellos o los envíe a un sitio al que dice conectarse. Para pasar una grabación a texto se usa la forma que elegiste en Voz a texto. Un espacio que alguien compartió contigo solo puede usarlos después de que lo permitas.'
          ]
        ]
      },
      {
        id: 'memory',
        h: '9. Memoria',
        blocks: [
          [
            'Notas: Noureon guarda notas cortas sobre ti (un hecho cada una, con tus propias palabras que lo muestran, y cuándo se vio y se usó). Con la sesión iniciada se guardan en tu espacio de trabajo en la nube (protegido: solo tú, y el servidor de Noureon cuando hace una respuesta para ti, pueden leerlas); en una cuenta local se guardan en este navegador. Puedes leerlas, editarlas, borrarlas, exportarlas o borrarlas todas en cualquier momento. Una nota borrada solo deja sus palabras clave para que no se vuelva a aprender. El registro de los cambios hechos sin que lo pidas se guarda 30 días para que puedas deshacerlos.',
            'Qué va a un modelo: una primera página breve con tus notas fijadas va en las instrucciones del sistema, y las pocas notas (y fragmentos de conversaciones anteriores) que tienen que ver con tu mensaje van después, al proveedor del modelo que elegiste para esa respuesta. Cuando el servidor de Noureon hace una respuesta, lee tus notas de la nube para esa respuesta y puede guardar notas que el modelo pidió conservar; no guarda ninguna clave cuando la respuesta termina.',
            'Aprendizaje y orden: un modelo pequeño (por defecto el modelo económico del mismo proveedor que tu respuesta, o el que elijas en los ajustes; cuando el servidor hace una respuesta solo puede usar la clave de ese proveedor) lee lo que dijiste en el último turno y decide si guarda una nota. Cada nota debe citar tus propias palabras y el programa lo comprueba. De vez en cuando, grupos de notas parecidas (su texto, no tus conversaciones) se envían a ese modelo para unirlas o reemplazarlas; no se borra nada y puedes deshacerlo durante 30 días. Desactivar el aprendizaje detiene ambas cosas; desactivar el uso impide que las notas se den a ningún modelo.',
            'Creación a partir de conversaciones pasadas: solo cuando pulsas el botón, los últimos mensajes que escribiste en tus 30 conversaciones más recientes se envían a ese modelo para hacer notas.',
            'Conversaciones pasadas: en este navegador se hace un índice de palabras clave con tus conversaciones (se excluyen las temporales y las borradas); no llama a ningún modelo. Cuando el servidor hace una respuesta para una cuenta en la nube, lee el texto (no los archivos) de tus conversaciones más recientes de tu espacio en la nube para buscar en ellas para esa respuesta, y no guarda nada después. La búsqueda por significado está desactivada por defecto y necesita tu consentimiento explícito: una vez dado, el texto de tus conversaciones pasadas, las imágenes, vídeos, sonidos y documentos que adjuntaste y tus preguntas se envían al modelo Gemini Embedding 2 (directamente a Google o a través de OpenRouter) con tu propia clave. Los vectores quedan en este navegador (cada dispositivo crea los suyos), salvo que actives también «Sincronizar con la cuenta en la nube», un interruptor aparte solo para cuentas en la nube: entonces se guardan en tu cuenta en la nube (protegidos para que solo tú y el servidor de Noureon, cuando hace una respuesta para ti, puedan leerlos), y para una respuesta hecha por el servidor tu clave de embedding acompaña la solicitud para convertir tu pregunta en un vector y se descarta cuando termina la respuesta. Desactivar la búsqueda, o la sincronización, borra los vectores que guardó. Una respuesta también guarda, para sus fuentes, el nombre y el día de las conversaciones pasadas que consultó (nunca sus palabras).',
            'Archivos de un proyecto: en una respuesta hecha por el servidor, los archivos que añadiste a un proyecto se leen de tu almacenamiento en la nube solo para esa respuesta: el texto se corta en fragmentos y se busca; si el modelo puede ver imágenes, una imagen, fotogramas de un vídeo (el modelo decide dónde y cuántos; se juntan en una sola imagen) (sacados con ffmpeg en el servidor) o una página de un PDF escaneado (dibujada en el servidor) se reducen y se muestran al modelo que elegiste, solo en esa respuesta. Después no se guarda nada; en un Consejo de modelos cada miembro recibe la misma lectura de solo lectura. Con la búsqueda por significado activada (tu consentimiento de arriba), el texto de estos archivos, sus imágenes, fragmentos cortos de sus vídeos y grabaciones (cortados en tu navegador con ffmpeg, un programa de unos 30 MB que tu navegador descarga la primera vez del propio sitio de Noureon) y las páginas de los PDF escaneados se envían del mismo modo al modelo Gemini Embedding 2 con tu propia clave. Noureon nunca convierte una grabación en texto: una grabación solo se localiza por lo que oye en ella el modelo de embeddings.',
            'Voz a texto: activarla es un consentimiento aparte, y antes no se envía el sonido a ninguna parte. Cuando una respuesta se hace en este navegador, el sonido de una grabación o un vídeo que adjuntas se corta en trozos de un minuto en tu navegador (con ffmpeg, un programa de unos 30 MB que tu navegador descarga la primera vez del propio sitio de Noureon) y cada trozo se envía, con tu propia clave, al modelo de voz del proveedor elegido (OpenRouter o Google), o pasa por Whisper aquí, y entonces nunca sale de tu dispositivo (la primera vez, tu navegador descarga el modelo de Whisper, unos 250 MB para el tamaño small o 80 MB para base, de Hugging Face (huggingface.co) y lo guarda; puedes borrarlo en el mismo sitio). Cuando una respuesta la hace el servidor de Noureon, lo hace el servidor para esa respuesta, para que siga cuando la página se cierra: el archivo va al servidor (un vídeo que el modelo mira se lee de tu almacenamiento en la nube), el servidor lo corta con ffmpeg y envía cada trozo al proveedor con tu clave solo para esa respuesta, o ejecuta Whisper él mismo; el sonido y la clave no se guardan después de la respuesta. El texto que vuelve se guarda en el mensaje al que pertenece cuando lo hace la página (se guarda y se borra con ese mensaje y, con la sincronización en la nube activada, se almacena con él en tu cuenta en la nube); el texto que hace el servidor se usa solo para esa respuesta y el servidor no lo guarda. Un modelo que no puede escuchar recibe el texto en lugar del archivo. En el mismo sitio puedes indicar el idioma que se habla en las grabaciones; es solo una pista para el modelo de voz y no se envía nada más. Las grabaciones y los vídeos de un proyecto se pasan a texto uno a uno mientras tu navegador está abierto, de la misma manera (con tu clave, o con Whisper en este navegador), y el texto se guarda en la fuente del proyecto, así que se guarda y se borra con ella. Desactivar la voz a texto la detiene; el texto ya hecho se queda con su mensaje o su fuente hasta que lo borres.',
            'Memoria del proyecto: al crear un proyecto puedes elegir «Solo este proyecto» (no se puede cambiar después). Los chats de ese proyecto leen y añaden solo las notas del proyecto (cada nota lleva el identificador del proyecto) y no usan tu memoria general; las notas aprendidas allí no aparecen en otros chats, la búsqueda en conversaciones pasadas desde el proyecto solo mira los chats del mismo proyecto (y los chats de fuera nunca buscan en los del proyecto), y la exportación de notas las deja fuera. Eliminar el proyecto elimina sus notas. Se guardan y envían igual que las demás notas; solo cambia el ámbito.',
            'Controles: Ajustes → Memoria tiene los interruptores de uso y aprendizaje (y una pausa), la elección del modelo, la lista de notas, la exportación, borrarlo todo y la búsqueda por significado. Los resúmenes de memoria de versiones anteriores ya no se usan.'
          ]
        ]
      },
      {
        id: 'voice',
        h: '10. Cámara y micrófono',
        blocks: [
          [
            'La cámara y el micrófono se usan solo después de que pulses el botón correspondiente (en el teléfono, también al mantener pulsado el cuadro de mensaje de una línea para hablar) y aceptes la solicitud de permiso del navegador; una foto que haces es el adjunto que añades y se trata según las reglas de los adjuntos.',
            'Entrada de voz: pulsa el micrófono junto al cuadro de mensaje para grabar; tras ■ o ↑ el sonido se convierte en texto y se pone en el cuadro (↑ además envía el mensaje), y ✕ descarta la grabación. La primera vez se te dice adónde va el sonido y se te pide permiso antes de grabar nada. Se convierte en texto como esté configurada la transcripción de voz: con tu propia clave de OpenRouter o Gemini mediante el modelo de voz de ese proveedor, o con Whisper en este dispositivo (entonces el sonido no sale del dispositivo; el modelo se descarga de Hugging Face la primera vez). El sonido solo se usa para esto; Noureon no guarda la grabación y no pasa por el servidor de Noureon. Cuando la pantalla está en chino tradicional y el texto llega en caracteres simplificados, se cambia a tradicionales en tu dispositivo. En el teléfono también puedes mantener pulsado el cuadro de mensaje, cuando tiene una sola línea, y hablar: suelta con el dedo en la mitad izquierda para parar (el texto va al cuadro), en la mitad derecha para enviarlo.'
          ]
        ]
      },
      {
        id: 'p2p',
        h: '11. Transferencia directa entre dispositivos',
        blocks: [
          'La transferencia directa entre dispositivos usa PeerJS: su servidor público de emparejamiento (0.peerjs.com) solo sirve para que dos dispositivos se encuentren, con un código de 8 caracteres o un código QR. Una vez conectados, los elementos que elegiste (por ejemplo, conversaciones, Nouras, ajustes) van directamente entre los dos dispositivos y ni pasan por los servidores de Noureon ni se guardan en ellos. Empareja solo dispositivos de confianza y comprueba qué elementos vas a enviar.'
        ]
      },
      {
        id: 'logs',
        h: '12. Registros, seguridad y límites de frecuencia',
        blocks: [
          [
            'Los registros de nuestros servidores tienen una línea por evento y solo contienen campos elegidos uno a uno; no contienen el contenido de las peticiones, claves ni tokens, y los campos cuyo nombre parece un secreto se ocultan.',
            'Por seguridad y estabilidad el servidor tiene límites de frecuencia, que se cuentan por cuenta y se guardan solo en la memoria del servidor.',
            'Todo el tráfico hacia los servidores de Noureon usa HTTPS; las claves y credenciales en el servidor se guardan cifradas.',
            'El sitio web tiene una política de seguridad de contenido (CSP) que limita desde dónde puede cargar la página y a dónde puede conectarse.',
            'El entorno aislado tiene límites de memoria y de CPU, y el contenedor se elimina al terminar la respuesta.',
            'El servidor de navegadores registra para el agente de navegador solo el dominio del sitio, el tipo de acción y la hora: ni contenido de páginas, ni imágenes, ni contraseñas, códigos o datos de tarjeta.'
          ]
        ]
      },
      {
        id: 'analytics',
        h: '13. Análisis, publicidad y seguimiento',
        blocks: [
          'Noureon no tiene análisis integrado, seguimiento publicitario ni scripts de seguimiento entre sitios, y no vende datos personales. La página de inicio antes de iniciar sesión y las páginas públicas (Términos de uso, Política de privacidad, historial de actualizaciones) tampoco tienen scripts de análisis. Los proveedores que alojan el sitio web y los servidores tratan datos de conexión (por ejemplo, direcciones IP y registros de peticiones) para entregar las páginas y mantener el servicio. Quien aloje Noureon por su cuenta y añada análisis debe describirlo aparte.'
        ]
      },
      {
        id: 'retention',
        h: '14. Cuánto tiempo se conservan los datos y eliminación',
        blocks: [
          [
            'Datos en el navegador: hasta que los elimines o borres los datos del navegador.',
            'El espacio de trabajo en la nube: hasta que lo elimines o elimines la cuenta; cuando has iniciado sesión y sincronizas, las eliminaciones y restauraciones se sincronizan con la nube (con marcas de eliminación). Los elementos de la papelera se pueden restaurar o eliminar para siempre.',
            'Claves guardadas temporalmente en el servidor: como máximo 2 h 15 min para una respuesta normal, 30 minutos para una imagen, 3 horas para una investigación profunda; normalmente se eliminan al terminar la respuesta.',
            'Contenedores del entorno aislado y lo que hay en memoria: se eliminan al terminar la respuesta.',
            'Archivos en la nube: los archivos a los que no remite ninguna conversación se eliminan automáticamente al cabo de un día aproximadamente; el zip de una habilidad se elimina con la habilidad, y un zip al que no apunta ninguna habilidad lo retira la limpieza diaria.',
            'Credenciales seguras: hasta que las elimines o elimines la cuenta.',
            'Accesos de los conectores: hasta que desconectes (el token se revoca entonces en el servicio cuando este lo permite, y se borra aquí) o elimines la cuenta.',
            'Registros del servidor: solo registros de eventos sin contenido, conservados según lo exija la operación. Los registros de ejecución (sin claves) se conservan hasta que se retiran; el prompt y las imágenes de referencia de una imagen se eliminan cuando termina la imagen.',
            'Correos enviados al soporte: se conservan para atender tu consulta y, cuando haga falta, se eliminan a petición tuya.',
            'Conversaciones compartidas: un enlace se conserva hasta que lo revoques o hasta que su conversación se mueva a la papelera o se elimine, lo que hace que deje de funcionar al instante y borra la instantánea; el registro (solo el título, el permiso y la fecha) queda en Ajustes → Gestión de datos → Contenido compartido hasta que lo quites. Los archivos copiados para un enlace los borra la limpieza cuando termina. Las denuncias sobre un enlace se conservan hasta revisarlo. Una conversación que alguien copió desde un enlace es suya y sigue ahí cuando el enlace termina.',
            'Proyectos compartidos: los miembros, los enlaces de invitación y las notas de memoria de un proyecto compartido se conservan hasta que el propietario quite al miembro, renueve o retire los enlaces o elimine el proyecto (con lo que se eliminan con él); quien sale o es quitado queda registrado como quitado para que un enlace antiguo no lo devuelva, y ese registro se elimina con el proyecto o con su cuenta. Las copias conservadas para el propietario cuando un miembro se fue o fue expulsado son conversaciones del propietario y permanecen hasta que las borre (o con el proyecto).',
            'Agente de navegador: tras una tarea el navegador queda en pausa hasta una semana y después se borra con todo lo que contiene (también como máximo una semana después de borrar una cuenta); el estado de sesión y las direcciones de las páginas abiertas se guardan hasta que cierres sesión en un sitio, lo borres o borres la cuenta; si eliges que se cierre tras 1 mes, 3 meses, 6 meses o 1 año sin uso, un inicio de sesión sin usar durante ese tiempo se elimina (Ajustes → Agente de navegador); las contraseñas guardadas permanecen hasta que las borres o borres la cuenta; los códigos de invitación permanecen con la cuenta.',
            'Extensión de Chrome: los nombres de los ordenadores conectados y cuándo se usaron por última vez se guardan hasta que elimines la cuenta, 20 como máximo (primero se van los que llevan más tiempo sin usarse); la credencial con la que la extensión llega al servidor dura 12 horas como máximo y solo está en la memoria del servidor; las imágenes de los pasos se quedan en tu ordenador, se borran las más antiguas a partir de 200, y todas al quitar la extensión.',
            'Tareas programadas: una tarea se conserva hasta que la elimines o elimines la cuenta; sus claves solo se conservan mientras está activa y se borran cuando se pausa, termina o se elimina. La copia que compartiste se elimina cuando dejas de compartirla, eliminas la tarea o la cuenta; lo que otros ya añadieron a sus tareas sigue siendo suyo.',
            'Espacios: un espacio, lo que registra y sus versiones anteriores se conservan hasta que elimines el espacio o la cuenta; las claves de su programa en segundo plano se borran cuando el programa se detiene o se elimina el espacio. La copia que compartiste se elimina cuando dejas de compartirla, eliminas el espacio o la cuenta; lo que otros ya añadieron a sus espacios sigue siendo suyo.'
          ]
        ]
      },
      {
        id: 'rights',
        h: '15. Tus opciones y derechos',
        blocks: [
          [
            'No inicies sesión en una cuenta en la nube y ningún dato del espacio de trabajo saldrá de tu dispositivo (aparte de las peticiones que envías a los proveedores).',
            'En Ajustes → Privacidad elige hacer las respuestas solo en tu dispositivo, y el historial y las claves no se enviarán a nuestros servidores.',
            'Desactiva el aprendizaje y la búsqueda por significado en Ajustes → Memoria para detener esos flujos de datos.',
            'Exporta, importa, elimina, restaura o elimina para siempre tus datos en cualquier momento; usa «Borrar todos los registros y datos» para vaciar este navegador.',
            'Consulta, sustituye o elimina tus credenciales seguras, conectores, habilidades y reglas de sitios.',
            'Para obtener, corregir o eliminar los datos de tu cuenta en la nube, escribe a support@noureon.com desde el correo con el que te registraste; responderemos en un plazo razonable. Según la ley del lugar donde vivas, también puedes tener derechos de acceso, rectificación, supresión, limitación, portabilidad y oposición; escríbenos para ejercerlos.'
          ]
        ]
      },
      {
        id: 'children',
        h: '16. Menores y transferencias internacionales',
        blocks: [
          [
            'Noureon no es un servicio diseñado para menores. Los proveedores que uses también tienen normas de edad; cúmplelas.',
            'Los proveedores que elijas y la infraestructura que usamos pueden estar en distintos países, por lo que los datos pueden tratarse fuera del lugar donde vives.'
          ]
        ]
      },
      {
        id: 'thirdparties',
        h: '17. Los servicios de terceros de un vistazo',
        blocks: [
          [
            'Supabase: verificación de cuentas, base de datos y almacenamiento de archivos (para la sincronización en la nube y la ejecución en el servidor).',
            'Cloudflare: la comprobación anti-bots Turnstile.',
            'Google Gemini, OpenRouter, NVIDIA, OpenCode Go, Tavily, TinyFish: los proveedores de modelos y de búsqueda que configuras.',
            'GitHub: descargas e iconos de algunas herramientas de línea de comandos, y el código fuente.',
            'PyPI: descarga de los paquetes de Python de algunas herramientas.',
            'Google: el inicio de sesión con una cuenta de Google y el selector de archivos de Google Drive en los proyectos (scripts de apis.google.com y accounts.google.com).',
            'Hugging Face: los modelos de voz Whisper que tu navegador descarga cuando usas Whisper para pasar voz a texto.',
            'Los servicios que conectas o añades como conectores (como Google, Notion y GitHub; la lista completa está en Extensiones → Conectores), cuando los conectas o añades (cada uno tiene sus propias condiciones y política de privacidad).',
            'Resend: envía el correo del servidor de Noureon: avisos de seguridad de tu cuenta (con el dispositivo, la dirección IP y aproximadamente desde dónde), invitaciones a un proyecto compartido (con el nombre de quien invita y el nombre del proyecto), avisos de que un enlace compartido se retiró o se restableció, y el correo que recibimos nosotros (una denuncia sobre un enlace compartido o, cuando pulsas «Unirme a la lista de espera» en un conector, la dirección de correo y el identificador de tu cuenta y la dirección que escribiste para la cuenta con la que iniciarás sesión, enviados a nuestro buzón de soporte). Un correo contiene la dirección a la que va y su texto, y Resend lo trata según sus propios términos.',
            'Vercel: alojamiento y entrega del sitio web.',
            'jsDelivr: carga de Python en el navegador (Pyodide).',
            'PeerJS: el servidor de emparejamiento de la transferencia directa entre dispositivos.',
            'Google Forms: comentarios y propuestas de Noura (cuando el operador lo configura).',
            'Un servicio de envío de correo: correos de verificación y recuperación de cuentas.'
          ],
          'Cada uno de estos servicios tiene su propia política de privacidad.'
        ]
      },
      {
        id: 'selfhost',
        h: '18. Alojarlo por tu cuenta',
        blocks: [
          'Si alojas Noureon por tu cuenta, no subas nunca al repositorio claves reales de proveedores, credenciales SMTP, claves de Resend, claves de servicio de Supabase, URL de Google Apps Script ni otros secretos; usa variables de entorno para los ajustes del servidor y guarda las claves de los proveedores en los ajustes locales, salvo que tengas un plan aparte de gestión de secretos cifrados. Si el despliegue añade análisis, su propietario debe describirlo aparte.'
        ]
      },
      {
        id: 'changes',
        h: '19. Cambios en esta política',
        blocks: [
          'Podemos modificar esta política según evolucionen las funciones. La nueva versión se publica en esta página con la fecha de arriba actualizada, y los cambios importantes también se escriben en el historial de actualizaciones (noureon.com/updates). PRIVACY.md en GitHub se actualiza a la vez.'
        ]
      },
      {
        id: 'contact',
        h: '20. Contacto',
        blocks: [
          'Para dudas de privacidad, cuenta, sincronización, correo o datos: support@noureon.com. Por favor, no adjuntes claves de API, contraseñas de sincronización ni datos de recuperación.'
        ]
      }
    ]
  }
};
