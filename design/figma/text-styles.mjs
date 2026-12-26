// Los estilos de texto del archivo de Figma (`data/text-styles.json`).
//
// La app no tiene una tabla de estilos: cada letra lleva sus clases de Tailwind.
// Estos salieron de medir las 129 pantallas en el navegador y quedarse con las
// combinaciones que se repiten, así que si una cambia en el código hay que cambiarla
// también aquí. Los lleva a Figma `plugin/sync-text-styles.js`, que compara por
// nombre: cambiarle el nombre a uno crea otro y deja el viejo.
//
// [nombre, tamaño, línea, grosor, espaciado en %, para qué, mono, tachado]
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ESTILOS = [
  ["Title/Page", 30, 33, 700, -2, "El título de una página de la app."],
  ["Title/Large", 24, 32, 600, -2.5, "Título de las pantallas de una sola pregunta (bienvenida, invitación, entrar)."],
  ["Title/Section", 18, 28, 600, 0, "Título de un bloque dentro de una página."],
  ["Title/Feature", 20, 28, 600, 0, "Título de un paso a pantalla completa: preparar, cocinar y terminar."],
  ["Title/Reading", 18, 28, 600, -2.5, "Título de un apartado en los textos legales."],
  ["Title/Reading Large", 30, 36, 600, -2.5, "Título de un texto legal en el ordenador. En el móvil, Title/Large."],
  ["Title/Panel", 19, 28.5, 700, -1, "Título de un panel: el bottom sheet del móvil y el diálogo del ordenador."],
  ["Title/Dialog", 19, 19, 700, -1, "Título del diálogo en el ordenador."],
  ["Title/Jar", 38, 38, 700, -2, "El título de la página sobre la jarra (Lista e Inventario)."],
  ["Title/Base", 16, 24, 600, 0, "Encabezado de tarjeta o de grupo."],
  ["Title/Card", 16, 22, 500, 0, "Título de una tarjeta de shadcn (CardTitle)."],
  ["Title/Product", 16, 20, 600, 0, "El nombre de un producto en el inventario."],
  ["Title/Aisle", 15, 21.42, 700, 0, "Pasillo del modo compra."],
  ["Title/Small", 14, 20, 600, 0, "Encabezado pequeño: un día del menú, una sección de la ficha."],
  ["Body/Base", 16, 24, 400, 0, "Texto normal, y el de los campos en el móvil."],
  ["Body/Base · tachado", 16, 24, 400, 0, "Lo mismo, en el modo compra.", 0, 1],
  ["Body/Base Medium", 16, 24, 500, 0, "Texto normal que manda en su fila."],
  ["Body/Product", 16, 20, 500, 0, "El nombre de un producto en la lista."],
  ["Body/Product · tachado", 16, 20, 500, 0, "Un producto que ya está en el carro.", 0, 1],
  ["Body/Small", 14, 20, 400, 0, "Texto de apoyo."],
  ["Body/Small · tachado", 14, 20, 400, 0, "Un ingrediente que ya has sacado para cocinar.", 0, 1],
  ["Body/Small Medium", 14, 20, 500, 0, "Botones, filas de ajustes y nombres en listas densas."],
  ["Body/Small Bold", 14, 20, 700, 0, "Lo que se marca dentro de un texto de apoyo."],
  ["Body/Snug", 14, 19.25, 400, 0, "La cantidad bajo el nombre en el inventario."],
  ["Body/Reading", 14, 22.75, 400, 0, "Párrafos largos: privacidad, términos y ayudas."],
  ["Body/Reading Medium", 14, 22.75, 500, 0, "Lo que se marca dentro de un párrafo largo."],
  ["Body/Lead", 18, 28, 400, 0, "Entradilla de la portada."],
  ["Body/Step", 20, 32.5, 500, 0, "El paso que se lee en el modo cocinado."],
  ["Label/Default", 14, 14, 500, 0, "La etiqueta de un campo."],
  ["Label/Regular", 14, 14, 400, 0, "Etiqueta de una casilla que cuelga de otra."],
  ["Label/Base", 16, 16, 500, 0, "Etiqueta de una fila con interruptor."],
  ["Label/Button Small", 12.8, 20, 500, 0, "El botón pequeño (size sm)."],
  ["Caption/Default", 12, 16, 400, 0, "Lo secundario de una fila."],
  ["Caption/Medium", 12, 16, 500, 0, "Insignias y rótulos pequeños."],
  ["Caption/Strong", 12, 16, 600, 0, "Números de paso e insignias que mandan."],
  ["Caption/Tight", 12, 15, 500, 0, "Las cifras bajo los vasos de «¿Cuánto queda?»."],
  ["Caption/Kbd", 10, 14.29, 500, 0, "Atajos de teclado."],
  ["Caption/Shortcut", 12, 16, 400, 10, "El atajo de teclado de una opción de menú."],
  ["Caption/Bold", 12, 16, 700, 0, "Cuentas de la barra lateral."],
  ["Caption/Alert", 13, 17.88, 600, 0, "El aviso de caducidad bajo un producto."],
  ["Caption/Alert Medium", 13, 17.88, 500, 0, "Lo mismo, cuando no corre prisa."],
  ["Caption/Toast", 13, 20, 400, 0, "El detalle de un aviso."],
  ["Caption/Toast Medium", 13, 20, 500, 0, "El título de un aviso."],
  ["Nav/Label", 11, 16.5, 500, 0, "Etiqueta de la barra de abajo."],
  ["Nav/Label Active", 11, 16.5, 700, 0, "La de la pestaña en la que estás."],
  ["Nav/Label Primary", 11, 13.75, 500, 0, "«Añadir ticket», bajo el botón amarillo de la barra."],
  ["Number/Jar", 26, 26, 700, -2, "La cuenta grande de la jarra («Faltan 12»)."],
  ["Number/Mark", 12, 12, 600, 0, "Las marcas de la jarra."],
  ["Number/Quantity", 15, 21.42, 600, 0, "La cantidad entre el «−» y el «+»."],
  ["Number/Level", 14, 17.5, 700, -1.4, "La cuenta de una sección del inventario, con su nivel."],
  ["Number/Nav", 10, 10, 700, 0, "La cuenta sobre un icono de la barra."],
  ["Display/2xl", 24, 32, 600, 0, "Lo que llevas en el carro, en el modo compra."],
  ["Display/3xl", 30, 36, 600, 0, "El gasto del mes en Precios."],
  ["Display/4xl", 36, 40, 600, 0, "La cifra del mes en Perfil y en el resumen."],
  ["Landing/Hero", 96, 94.08, 800, -3.5, "El titular de la portada en escritorio."],
  ["Landing/Hero Mobile", 56, 55, 800, -3.5, "El titular de la portada en el móvil."],
  ["Landing/Closing Mobile", 50.7, 49.69, 800, -3.5, "El titular con el que acaba la portada, en el móvil."],
  ["Landing/Section", 52, 55.12, 700, -2.5, "Título de una sección de la portada en escritorio."],
  ["Landing/Section Mobile", 32, 33.92, 700, -2.5, "Lo mismo en el móvil."],
  ["Landing/Step", 24, 30, 700, -1.5, "Título de una tarjeta de la portada."],
  ["Landing/Lead", 20, 28, 400, 0, "Entradilla de la portada en escritorio."],
  ["Landing/Points", 18, 28, 500, 0, "Productos del móvil de muestra en la portada."],
  ["Landing/Card", 20, 27.5, 600, 0, "Título de los tres pasos de la portada."],
  ["Landing/Product", 16, 22, 600, 0, "Nombre de producto en las tarjetas de la portada."],
  ["Landing/Price", 16, 24, 700, 0, "Precio en las tarjetas de la portada."],
  ["Landing/Mark", 16, 16, 700, 0, "Las marcas de la jarra de la portada."],
  ["Clerk/Title", 17, 24, 600, 0, "El título de sus tarjetas: entrar, crear la cuenta."],
  ["Clerk/Text", 13, 18, 400, 0, "El resto de lo que escribe Clerk."],
  ["Mono/Code", 16, 24, 400, 5, "Códigos: el de invitación y el de Alexa.", 1],
  ["Mono/Small", 14, 20, 400, 0, "Precios en columna.", 1],
];

const OUT = fileURLToPath(new URL("./data/", import.meta.url));
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + "text-styles.json", JSON.stringify({ estilos: ESTILOS }));
console.log({ estilos: ESTILOS.length });
