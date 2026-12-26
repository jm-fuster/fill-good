import type { Instrumentation } from "next";

/**
 * Lo que se rompe en el servidor sin que nadie lo capture. Next lo cuenta aquí; el
 * usuario ve «No se pudo cargar» y, hasta ahora, solo lo sabía él.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  _request,
  context,
) => {
  const [{ recordUncaught }, { placeOfRequest }] = await Promise.all([
    import("@/lib/failure-log"),
    import("@/lib/failure-shape"),
  ]);
  await recordUncaught(placeOfRequest(context), err);
};
