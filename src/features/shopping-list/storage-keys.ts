/**
 * Con qué nombre guarda la lista sus cosas en `localStorage`; detrás va el id de la
 * lista. Empiezan por `lista:` a propósito: es uno de los prefijos que borra
 * `clearLocalAppData` al cerrar sesión, así que la siguiente persona que use el
 * móvil no encuentra la lista de la anterior.
 *
 * Aparte y sin nada más porque ese archivo también necesita una, y va en todas las
 * pantallas: no tiene por qué arrastrar la lista entera.
 */

/** Lo hecho sin cobertura que aún no tiene el servidor (`outbox.ts`). */
export const PENDING_PREFIX = "lista:pendientes:";

/** La última lista que se vio (`list-copy.ts`). */
export const COPY_PREFIX = "lista:copia:";
