# Cimientos de UX

Guía compartida para planear y revisar cambios de interfaz. La edición canónica se mantiene en `hitzu/template-ops`, en `docs/design/cimientos-de-ux.md`. Brillipoint Ops y Gineprove Ops heredan una copia de consulta. Para cambiar una regla compartida, edita primero la edición canónica y actualiza las dos copias. Cada producto conserva sus decisiones de marca, componentes y lenguaje.

Adaptación de *Cimientos de UX*, vol. 1, de Roberto Jirón (2026), sobre las diez heurísticas de Jakob Nielsen. El PDF de referencia se encuentra junto a esta guía en el repositorio canónico. Las referencias de página permiten localizar los ejemplos ilustrados.

## Cómo usarla en una iteración

Al planear un cambio de interfaz, identifica la tarea que la persona quiere completar. Elige la heurística pertinente y escribe qué comportamiento podrá observar quien revise el cambio. Por ejemplo, para una carga de archivos, «Mientras se carga el archivo, se ve el progreso y un segundo clic no inicia otra carga» (UX-01).

La experiencia de usuario (UX) abarca si la persona logra su objetivo, incluidos los pasos, la navegación y el lenguaje. La interfaz (UI) expresa esas decisiones mediante controles, estados, tipografía y jerarquía. Una heurística es una pregunta práctica para detectar dificultades. Las pruebas con usuarios permiten comprobar cómo se vive realmente el flujo (pp. 4–5).

## Las diez heurísticas

### UX-01 · Visibilidad del estado del sistema (pp. 7–8)

Indica dónde está la persona, qué está ocurriendo y cuál fue el resultado. Al subir un archivo, muestra actividad si tarda más de un segundo, indica el avance cuando sea medible y evita un envío duplicado. Al terminar, confirma el éxito o explica el fallo.

**Revisión.** Tras guardar, enviar o borrar, ¿se distingue una operación en curso de una que ya terminó?

### UX-02 · Coincidencia con el mundo real (pp. 9–10)

Usa palabras, símbolos, formatos locales y un orden familiar para quien realiza la tarea. En un pedido, traduce el estado interno a una descripción fiel de lo que ocurre y muestra la fecha de entrega cuando se conozca.

**Revisión.** ¿Una persona nueva entiende qué hará cada botón? ¿Se ha filtrado algún nombre de base de datos al contenido visible?

### UX-03 · Control y libertad del usuario (pp. 11–12)

Ofrece una salida al explorar, cancelar o regresar. Conserva los datos al volver al paso anterior. Tras archivar o eliminar un elemento recuperable, ofrece «Deshacer» y comprueba que lo restaura.

**Revisión.** ¿Se puede salir del flujo y retomar el trabajo? ¿Qué sucede si se elige el elemento equivocado?

### UX-04 · Consistencia y estándares (pp. 13–14)

Mantén nombre, aspecto y ubicación para acciones equivalentes. Si tres pasos permiten seguir adelante, usa «Continuar» en los tres. Respeta convenciones conocidas como cerrar un diálogo con la X.

**Revisión.** ¿Los controles que parecen iguales producen el mismo efecto en todo el flujo?

### UX-05 · Prevención de errores (pp. 15–16)

Muestra los requisitos antes de enviar, valida el formato durante la captura y limita opciones inválidas cuando sea posible. Elige valores iniciales seguros. Antes de una operación irreversible, permite revisar y confirmar lo que sucederá.

**Revisión.** ¿Es posible anticipar y corregir un dato inválido antes del envío? ¿Una acción irreversible identifica lo que se va a afectar?

### UX-06 · Reconocer antes que recordar (pp. 17–18)

Presenta las opciones y los datos en el paso donde se necesitan. Una búsqueda puede ofrecer sugerencias o términos recientes. Acompaña con texto los iconos cuyo significado sea difícil de reconocer.

**Revisión.** ¿La persona tendría que volver a otra pantalla para recordar un dato? ¿Puede descubrir las acciones importantes a simple vista?

### UX-07 · Flexibilidad y eficiencia (pp. 19–20)

Conserva un camino fácil de descubrir y acorta las tareas frecuentes. Un filtro «Sin leer» puede ahorrar abrir y configurar un panel cada vez. Otros recursos son atajos de teclado, vistas guardadas y acciones en lote.

**Revisión.** ¿Qué paso repetitivo podría ahorrarse una persona habitual sin complicar el primer uso?

### UX-08 · Estética y diseño minimalista (pp. 21–22)

Da prioridad visual a la acción principal. En una tarjeta de compra, distingue el producto, el precio y la acción de comprar. Agrupa o retira distintivos, botones repetidos y detalles que compitan con esa decisión.

**Revisión.** ¿Se reconoce la acción principal? ¿Qué se podría quitar sin perder información necesaria?

### UX-09 · Ayudar a recuperarse de errores (pp. 23–24)

Explica qué ocurrió y cómo corregirlo, cerca del elemento afectado y con un tono respetuoso. Si falta el dominio de un correo, indica qué falta, da un ejemplo válido y conserva lo ya escrito.

**Revisión.** ¿Se puede localizar y resolver el problema a partir del mensaje, sin interpretar un código técnico?

### UX-10 · Ayuda y documentación (pp. 25–26)

Sitúa la ayuda donde surge la duda. Junto a un campo de CLABE, indica que tiene 18 dígitos y dónde encontrarla. En una lista vacía, explica qué aparecerá y cómo agregar el primer elemento.

**Revisión.** ¿Una persona nueva puede encontrar la respuesta y continuar sin abandonar la tarea?

## Evaluación en cinco pasos (pp. 27–29)

1. Delimita un flujo concreto, como registrarse, comprar o buscar.
2. Recórrelo dos veces. Primero intenta completar la tarea. Después revisa cada pantalla con las diez preguntas anteriores.
3. Anota la pantalla, la acción, lo que ocurrió y la heurística afectada. Adjunta una captura cuando ayude a reproducirlo.
4. Asigna severidad según la frecuencia, el impacto y la posibilidad de recuperarse sin ayuda.
5. Prioriza por gravedad. Entre hallazgos comparables, considera la facilidad de corrección. Si hay varios revisores, cada uno puede hacer primero su recorrido por separado.

| Severidad | Efecto observado | Prioridad de la guía |
| --- | --- | --- |
| 0 · Sin problema | La tarea se completa sin dificultad atribuible al hallazgo. | Descartar el hallazgo. |
| 1 · Cosmético | Detalle visual con impacto mínimo. | Si hay tiempo. |
| 2 · Menor | La tarea cuesta más, pero se completa. | Baja. |
| 3 · Mayor | La dificultad provoca errores. | Alta. |
| 4 · Crítico | Impide completar una tarea esencial. | Resolver antes de lanzar. |

## Diez consignas para revisar con IA (pp. 30–33)

Adjunta el código o una captura del flujo. Pide que cada propuesta identifique la pantalla, la evidencia y la heurística aplicada.

| Regla | Consigna |
| --- | --- |
| UX-01 | Localiza acciones sin respuesta visible y describe sus estados de carga, éxito y error. |
| UX-02 | Detecta jerga interna y propone etiquetas, fechas y monedas familiares para el público. |
| UX-03 | Busca salidas ausentes y explica cómo cancelar, deshacer o regresar conservando los datos. |
| UX-04 | Compara pantallas e identifica nombres, estilos o posiciones distintos para una misma acción. |
| UX-05 | Identifica errores evitables y propone restricciones, validación temprana o confirmación según el caso. |
| UX-06 | Señala qué debe memorizar la persona y dónde conviene mostrar el dato o las opciones. |
| UX-07 | Detecta tareas repetitivas y propone un atajo que mantenga accesible el recorrido inicial. |
| UX-08 | Identifica la acción principal y qué contenido se puede agrupar, retirar o bajar de jerarquía. |
| UX-09 | Reescribe un error real e indica dónde mostrarlo y cómo conservar los datos al corregirlo. |
| UX-10 | Localiza dudas previsibles y redacta una ayuda breve que permita continuar la tarea. |
