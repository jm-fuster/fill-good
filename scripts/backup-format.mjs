/**
 * El formato de las copias de la base: cómo se cierran, cómo se abren y cómo se
 * convierten en el SQL que las devuelve. Lo usan `backup.mjs` (hace la copia) y
 * `restore.mjs` (la abre), y lo fija `npm run check:copias`.
 *
 * Aquí no hay red ni disco: todo entra y sale por parámetros, que es lo que
 * permite probarlo sin tocar la base de nadie.
 *
 * Por qué van cifradas, y con una clave que no está en ningún servidor. Una
 * copia es la base entera —qué compra cada casa, qué come, qué evita—, y se
 * guarda fuera de Supabase, que es la gracia de una copia. Se cierra con una
 * clave PÚBLICA, que solo sirve para cerrar y puede estar a la vista, y se abre
 * con la secreta, que solo tiene el dueño de la app. Así, quien llegue a donde se
 * guardan se encuentra ruido. El precio es que perder la secreta es perder las
 * copias: no hay otra forma de abrirlas.
 *
 * El esquema es el de siempre para esto (el mismo que usa `age`): X25519 con una
 * clave de un solo uso, HKDF-SHA256 y AES-256-GCM, todo de `node:crypto`. Sin
 * dependencias a propósito: la copia la hace un servidor que tiene a mano la
 * clave de servicio, y cada paquete de más ahí es alguien más que la ve.
 */
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

/** Con qué empieza un archivo de copia. El número sube si cambia el formato. */
const MAGIC = Buffer.from("FGCOPIA1", "latin1");
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + KEY_BYTES + IV_BYTES;

/*
  Las dos claves son una sola línea, para que quepan en un gestor de contraseñas,
  y llevan escrito cuál es cuál: se parecen tanto que, sin el nombre delante,
  pegar una donde va la otra solo se descubriría el día que hiciera falta abrir
  una copia.
*/
const PUBLIC_PREFIX = "copia-publica-";
const SECRET_PREFIX = "copia-secreta-";

// Lo que va delante de los 32 bytes de una clave X25519 para que Node la lea.
const PKCS8_HEAD = Buffer.from("302e020100300506032b656e04220420", "hex");
const SPKI_HEAD = Buffer.from("302a300506032b656e032100", "hex");

const rawPublic = (key) =>
  key.export({ type: "spki", format: "der" }).subarray(SPKI_HEAD.length);

function publicFromRaw(raw) {
  return createPublicKey({
    key: Buffer.concat([SPKI_HEAD, raw]),
    type: "spki",
    format: "der",
  });
}

function readKey(text, prefix, wrong, what) {
  const value = (text ?? "").trim();
  if (value.startsWith(wrong)) {
    throw new Error(
      `Esa es la otra clave: aquí va ${what}, la que empieza por «${prefix}».`,
    );
  }
  const raw = value.startsWith(prefix)
    ? Buffer.from(value.slice(prefix.length), "base64url")
    : Buffer.alloc(0);
  if (raw.length !== KEY_BYTES) {
    throw new Error(`Falta ${what}, o está incompleta: empieza por «${prefix}».`);
  }
  return raw;
}

/** Un par nuevo. La pública cierra copias; la secreta es la única que las abre. */
export function newKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("x25519");
  const secret = privateKey
    .export({ type: "pkcs8", format: "der" })
    .subarray(PKCS8_HEAD.length);
  return {
    publicKey: PUBLIC_PREFIX + rawPublic(publicKey).toString("base64url"),
    secretKey: SECRET_PREFIX + Buffer.from(secret).toString("base64url"),
  };
}

function contentKey(shared, ephemeral, recipient) {
  return Buffer.from(
    hkdfSync(
      "sha256",
      shared,
      Buffer.concat([ephemeral, recipient]),
      "fill-good copia v1",
      32,
    ),
  );
}

/** Cierra una copia: el objeto entero, comprimido y cifrado. */
export function seal(backup, publicKeyText) {
  const recipient = readKey(
    publicKeyText,
    PUBLIC_PREFIX,
    SECRET_PREFIX,
    "la clave pública",
  );
  const pair = generateKeyPairSync("x25519");
  const ephemeral = rawPublic(pair.publicKey);
  const shared = diffieHellman({
    privateKey: pair.privateKey,
    publicKey: publicFromRaw(recipient),
  });
  const iv = randomBytes(IV_BYTES);
  const header = Buffer.concat([MAGIC, ephemeral, iv]);
  const cipher = createCipheriv(
    "aes-256-gcm",
    contentKey(shared, ephemeral, recipient),
    iv,
  );
  cipher.setAAD(header);
  const body = Buffer.concat([
    cipher.update(gzipSync(Buffer.from(JSON.stringify(backup), "utf8"))),
    cipher.final(),
  ]);
  return Buffer.concat([header, body, cipher.getAuthTag()]);
}

/** Abre una copia. Lanza si la clave no es la suya o si el archivo está tocado. */
export function open(file, secretKeyText) {
  if (
    file.length < HEADER_BYTES + TAG_BYTES ||
    !file.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new Error("Este archivo no es una copia de Fill Good, o está cortado.");
  }
  const secret = readKey(
    secretKeyText,
    SECRET_PREFIX,
    PUBLIC_PREFIX,
    "la clave secreta",
  );
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_HEAD, secret]),
    type: "pkcs8",
    format: "der",
  });
  const header = file.subarray(0, HEADER_BYTES);
  const ephemeral = header.subarray(MAGIC.length, MAGIC.length + KEY_BYTES);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    contentKey(
      diffieHellman({ privateKey, publicKey: publicFromRaw(ephemeral) }),
      ephemeral,
      rawPublic(createPublicKey(privateKey)),
    ),
    header.subarray(MAGIC.length + KEY_BYTES),
  );
  decipher.setAAD(header);
  decipher.setAuthTag(file.subarray(file.length - TAG_BYTES));
  let plain;
  try {
    plain = Buffer.concat([
      decipher.update(file.subarray(HEADER_BYTES, file.length - TAG_BYTES)),
      decipher.final(),
    ]);
  } catch {
    // GCM no distingue una clave que no es de un byte cambiado: son lo mismo.
    throw new Error(
      "No se puede abrir: la clave no es la de esta copia, o el archivo está dañado.",
    );
  }
  return JSON.parse(gunzipSync(plain).toString("utf8"));
}

/**
 * Las tablas que tiene que llevar la copia, leídas de las migraciones.
 *
 * Es la red contra la forma callada de fallar: la copia pregunta a la API qué
 * tablas hay, y la API solo enseña las que la clave de servicio puede leer. Una
 * tabla nueva sin su `grant … to service_role` (desde oct-2026 nacen cerradas)
 * no da ningún error: no sale, y la copia se queda sin ella para siempre.
 */
export function tablesInMigrations(files) {
  const tables = new Set();
  for (const sql of files) {
    const clean = sql.replace(/--.*$/gm, "");
    for (const m of clean.matchAll(
      /\b(create|drop)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi,
    )) {
      if (m[1].toLowerCase() === "create") tables.add(m[2]);
      else tables.delete(m[2]);
    }
  }
  return [...tables].sort();
}

/** Las tablas sin las que una copia no es una copia: vacías, algo ha fallado. */
const NEVER_EMPTY = ["households", "household_members", "products"];

/**
 * Qué le pasa a esta copia, en frases. Vacío = se puede guardar.
 *
 * Lo de las tablas vacías no es exagerado: con la clave pública en el sitio de la
 * de servicio, la RLS contesta «cero filas» a todo y sin un solo error. Sin esta
 * comprobación se guardarían treinta copias perfectas de nada, y las buenas de
 * antes ya habrían caducado.
 */
export function problemsIn(tables, expected) {
  const problems = [];
  for (const name of expected) {
    if (!(name in tables)) {
      problems.push(
        `Falta la tabla «${name}»: la clave de servicio no la ve. ¿Lleva su grant a service_role?`,
      );
    }
  }
  for (const name of NEVER_EMPTY) {
    if (name in tables && tables[name].length === 0) {
      problems.push(
        `«${name}» sale vacía, y nunca lo está: revisa que la clave sea la de servicio.`,
      );
    }
  }
  return problems;
}

/** Solo lo de una casa, para devolver lo que se le borró a ella y a nadie más. */
export function onlyHousehold(backup, householdId) {
  const tables = {};
  for (const [name, rows] of Object.entries(backup.tables)) {
    const own = rows.filter((row) =>
      name === "households"
        ? row.id === householdId
        : row.household_id === householdId,
    );
    if (own.length > 0) tables[name] = own;
  }
  if (!tables.households) {
    throw new Error("Esa casa no está en la copia.");
  }
  return { ...backup, tables };
}

/** Filas por sentencia: una sola línea de megas no la traga el editor de SQL. */
const ROWS_PER_CHUNK = 200;

function quoted(json) {
  // Un nombre de producto puede llevar cualquier cosa, también «$fg$».
  let tag = "fg";
  while (json.includes(`$${tag}$`)) tag += randomBytes(3).toString("hex");
  return `$${tag}$${json}$${tag}$`;
}

/**
 * El SQL que devuelve una copia a una base con las tablas ya creadas.
 *
 * No lleva escritas ni las columnas ni el orden de las tablas: los mira en la
 * base que tiene delante. Así una copia de hace un mes entra en el esquema de
 * hoy —las columnas que ya no existen se dejan fuera, las nuevas toman su valor
 * por defecto— y nadie tiene que mantener al día una lista que solo se usaría en
 * el peor momento.
 *
 * Lo que ya está en la base se queda como está (`on conflict do nothing`): esto
 * devuelve lo que falta, no deshace lo que se haya cambiado después. Y va en una
 * transacción: o entra todo o no entra nada.
 */
export function toSql(backup) {
  const inserts = [];
  let total = 0;
  for (const [name, rows] of Object.entries(backup.tables)) {
    if (!/^[a-z_][a-z0-9_]*$/.test(name)) {
      throw new Error(`Nombre de tabla que no se esperaba: ${name}`);
    }
    total += rows.length;
    for (let i = 0; i < rows.length; i += ROWS_PER_CHUNK) {
      inserts.push(
        `insert into copia_filas (tabla, filas) values ('${name}', ${quoted(
          JSON.stringify(rows.slice(i, i + ROWS_PER_CHUNK)),
        )});`,
      );
    }
  }
  return `-- Copia de Fill Good del ${backup.takenAt} (${total} filas).
-- Última migración cuando se hizo: ${backup.migration}
-- Devuelve lo que falta y no toca lo que ya está. O entra todo, o nada.
begin;
create temp table copia_filas (n serial, tabla text, filas jsonb) on commit drop;
${inserts.join("\n")}
do $restaurar$
declare
  t record;
  cols text;
  col record;
  antes bigint;
  despues bigint;
begin
  -- Sin disparadores mientras entra: las fechas de cambio son las de la copia, no
  -- las de hoy. Donde no se pueda apagar, el orden de abajo basta para que cada
  -- fila encuentre a la que apunta.
  begin
    perform set_config('session_replication_role', 'replica', true);
  exception when insufficient_privilege then
    raise notice 'No se han podido apagar los disparadores; se sigue por orden.';
  end;

  for t in
    with recursive enlaces as (
      select distinct c.conrelid as hija, c.confrelid as madre
      from pg_constraint c
      where c.contype = 'f' and c.conrelid <> c.confrelid
        and c.connamespace = 'public'::regnamespace
    ),
    nivel as (
      select r.oid as tabla, 0 as n
      from pg_class r
      where r.relkind = 'r' and r.relnamespace = 'public'::regnamespace
      union
      select e.hija, nivel.n + 1
      from nivel join enlaces e on e.madre = nivel.tabla
      where nivel.n < 40
    )
    select c.relname::text as nombre, max(nivel.n) as orden
    from nivel join pg_class c on c.oid = nivel.tabla
    where c.relname in (select tabla from copia_filas)
    group by c.relname
    order by 2, 1
  loop
    select string_agg(quote_ident(k.column_name), ', ' order by k.ordinal_position)
      into cols
      from information_schema.columns k
      where k.table_schema = 'public' and k.table_name = t.nombre
        and k.is_generated = 'NEVER'
        and exists (
          select 1 from copia_filas f
          where f.tabla = t.nombre and f.filas -> 0 ? k.column_name
        );
    execute format('select count(*) from public.%I', t.nombre) into antes;
    execute format(
      'insert into public.%1$I (%2$s) overriding system value
       select %2$s from copia_filas f,
         jsonb_populate_recordset(null::public.%1$I, f.filas)
       where f.tabla = %1$L
       on conflict do nothing',
      t.nombre, cols
    );
    execute format('select count(*) from public.%I', t.nombre) into despues;
    raise notice '%: % filas devueltas', t.nombre, despues - antes;

    -- Las tablas que se numeran solas siguen contando desde la última.
    for col in
      select k.column_name
      from information_schema.columns k
      where k.table_schema = 'public' and k.table_name = t.nombre
        and k.is_identity = 'YES'
    loop
      execute format(
        'select setval(pg_get_serial_sequence(%1$L, %2$L),
           greatest((select max(%2$I) from public.%3$I), 1))',
        'public.' || t.nombre, col.column_name, t.nombre
      );
    end loop;
  end loop;
end
$restaurar$;
commit;
`;
}
