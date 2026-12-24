/**
 * La invitación a un hogar: qué enseña el enlace a quien lo abre sin haber entrado
 * (`invite-preview.ts`) y adónde lleva aceptarla (`joinHouseholdAction`). Lo
 * ejecuta `npm run check:guardas`, que es quien sustituye Supabase y Clerk.
 *
 * Lo que se fija es sobre todo lo que NO debe pasar. La página es pública y la
 * consulta va con la clave de servicio, así que un campo de más se lo enseñaría a
 * cualquiera que tenga el enlace, y un filtro de menos dejaría vivas las
 * invitaciones caducadas: ni los tipos ni el lint dirían nada de lo uno ni de lo
 * otro.
 *
 * No cubre lo que decide la base (`join_household_by_code`: la caducidad al
 * unirse, el límite de intentos) ni la pantalla.
 */
import {
  joinHouseholdAction,
  switchHouseholdAction,
} from "@/features/household/actions";
import {
  invitePath,
  readInviteCode,
  readInviteRef,
} from "@/features/household/invite-link";
import {
  getInvitePreview,
  getMyInvitePath,
} from "@/features/household/invite-preview";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const global = globalThis as {
  __checkUserId?: string | null;
  __checkCookies?: Map<string, string>;
  __fakeSupabase?: unknown;
};

const CASA = "AB12CD34EF56";
const CADUCADA = "0123456789AB";
const horas = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
const HOGARES = [
  {
    name: "Casa de Ana",
    invite_code: CASA,
    invite_code_expires_at: horas(24),
    household_members: [
      { user_id: "user_ana", display_name: "Ana" },
      { user_id: "user_luis", display_name: "Luis" },
      { user_id: "user_nadie", display_name: null },
    ],
  },
  {
    name: "Casa vieja",
    invite_code: CADUCADA,
    invite_code_expires_at: horas(-1),
    household_members: [{ user_id: "user_ana", display_name: "Ana" }],
  },
];

/** La base vista por la clave de servicio: contesta a lo que diga la consulta. */
function contesta(peticion: string): Response {
  const p = new URL(peticion).searchParams;
  const [codigo, desde] = [p.get("invite_code"), p.get("invite_code_expires_at")];
  return Response.json(
    HOGARES.filter(
      (h) =>
        (codigo === null || codigo === `eq.${h.invite_code}`) &&
        (desde === null || h.invite_code_expires_at > desde.replace("gt.", "")),
    ),
  );
}

/** Ejecuta una acción que acaba en `redirect()` y dice adónde llevaba. */
async function adonde(accion: Promise<{ error?: string }>) {
  try {
    return { error: (await accion).error, va: null };
  } catch (e) {
    const digest = String((e as { digest?: unknown }).digest);
    if (!digest.startsWith("NEXT_REDIRECT")) throw e;
    return { error: undefined, va: digest.split(";")[2] };
  }
}

export async function checkInvite(check: Check) {
  const antes = {
    fetch: globalThis.fetch,
    usuario: global.__checkUserId,
    supabase: global.__fakeSupabase,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.prueba";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-de-prueba";

  console.log("\nLa invitación: el enlace");
  check("el código se lee en minúsculas y con un punto pegado", readInviteCode("ab12cd34ef56.") === CASA);
  check("y con lo que pega el teclado detrás", readInviteCode(`${CASA}%20`) === CASA);
  check("más largo de la cuenta no es un código", readInviteCode(`${CASA}7`) === null);
  check("una dirección rota no revienta", readInviteCode("%E0%A4%A") === null);
  check("de quién es, solo con su forma exacta", readInviteRef("<b>Hacienda</b>") === null && readInviteRef(["a", "b"]) === null);

  console.log("\nLa invitación: lo que ve quien no ha entrado");
  {
    globalThis.fetch = (async (entrada: unknown) =>
      contesta(entrada instanceof Request ? entrada.url : String(entrada))) as typeof fetch;
    /** Quien sea comparte su enlace y otra persona lo abre: la vuelta entera. */
    const comparte = async (usuario: string, codigo: string) => {
      global.__checkUserId = usuario;
      const enlace = new URL(await getMyInvitePath(codigo), "https://app.prueba");
      const code = readInviteCode(enlace.pathname.split("/").pop()!)!;
      const ref = readInviteRef(enlace.searchParams.get("de"));
      return { enlace: enlace.href, ref, ve: await getInvitePreview(code, ref) };
    };

    const ana = await comparte("user_ana", CASA);
    check("dice quién invita y a dónde", ana.ve?.inviterName === "Ana" && ana.ve.householdName === "Casa de Ana", ana);
    const luis = await comparte("user_luis", CASA);
    check("quien invita es quien comparte, no quien creó el hogar", luis.ve?.inviterName === "Luis", luis);
    check("de ahí no sale nada más que los dos nombres", Object.keys(ana.ve ?? {}).sort().join() === "householdName,inviterName", ana.ve);
    check("y el enlace no lleva el id de nadie", !ana.enlace.includes("user_"), ana.enlace);

    const sinNombre = await comparte("user_nadie", CASA);
    check("sin nombre puesto, invita el hogar", sinNombre.ve !== null && sinNombre.ve.inviterName === null, sinNombre);
    const suelta = await getInvitePreview(CASA, null);
    check("un enlace que no dice de quién es, también", suelta !== null && suelta.inviterName === null, suelta);
    const inventada = await getInvitePreview(CASA, "deadbeef");
    check("y uno con las señas inventadas", inventada !== null && inventada.inviterName === null, inventada);

    check("caducada no enseña ni el nombre del hogar", (await comparte("user_ana", CADUCADA)).ve === null);
    check("con un código que no es de nadie, tampoco", (await getInvitePreview("NOEXISTE", ana.ref)) === null);

    globalThis.fetch = (async () => Response.json({ message: "la base no contesta" }, { status: 500 })) as typeof fetch;
    const falla = await getInvitePreview(CASA, ana.ref).then(() => "contesta", () => "lanza");
    check("si la base no contesta, no dice que la invitación no vale", falla === "lanza", falla);
  }

  console.log("\nLa invitación: aceptarla");
  {
    global.__checkUserId = "user_marta";
    const llamadas: unknown[] = [];
    const une = (data: string | null, error: { message: string } | null = null) => {
      llamadas.length = 0;
      global.__checkCookies = new Map();
      global.__fakeSupabase = {
        rpc: async (...llamada: unknown[]) => (llamadas.push(llamada), { data, error }),
      };
      const form = new FormData();
      form.set("code", CASA);
      form.set("displayName", "Marta");
      return adonde(joinHouseholdAction({}, form));
    };
    const activo = () => global.__checkCookies?.get("active_household");

    const bien = await une("h-ana");
    check("lleva a la lista, que es lo que se comparte", bien.va === "/lista", bien);
    check("y deja puesto ese hogar", activo() === "h-ana", activo());

    const mal = await une(null);
    check("caducada mientras la mirabas: lo dice y no cambia de hogar", mal.va === null && Boolean(mal.error) && activo() === undefined, mal);

    global.__checkUserId = null;
    const fuera = await une("h-ana");
    check("con la sesión cerrada ni lo intenta", fuera.va === null && Boolean(fuera.error) && llamadas.length === 0, fuera);
    global.__checkUserId = "user_marta";
  }

  console.log("\nLa invitación de un hogar en el que ya estás");
  {
    const fila = {
      role: "member",
      joined_at: horas(-48),
      household: { id: "h-playa", name: "Playa", invite_code: CASA, invite_code_expires_at: horas(-1), created_at: horas(-48), monthly_budget: null },
    };
    const cadena: unknown = new Proxy({}, {
      get: (_, metodo) => metodo === "then"
        ? (listo: (r: unknown) => void) => listo({ data: [fila], error: null })
        : () => cadena,
    });
    global.__fakeSupabase = { from: () => cadena };
    global.__checkCookies = new Map();

    const lista = await adonde(switchHouseholdAction("h-playa", "/lista"));
    check("abre su lista aunque el código haya caducado", lista.va === "/lista" && global.__checkCookies.get("active_household") === "h-playa", lista);
    check("cambiar de hogar desde la app sigue yendo al inventario", (await adonde(switchHouseholdAction("h-playa"))).va === "/inventario");
    const otraWeb = await adonde(switchHouseholdAction("h-playa", "https://otra.web" as "/lista"));
    check("y no se puede usar para mandar a otra web", otraWeb.va === "/inventario", otraWeb);
    check("a un hogar ajeno no cambia", Boolean((await adonde(switchHouseholdAction("h-ajeno", "/lista"))).error));
  }

  check("la dirección se arma y se lee igual", invitePath(CASA, null) === `/unirse/${CASA}` && invitePath(CASA, "1a2b3c4d") === `/unirse/${CASA}?de=1a2b3c4d`);

  globalThis.fetch = antes.fetch;
  global.__checkUserId = antes.usuario;
  global.__fakeSupabase = antes.supabase;
}
