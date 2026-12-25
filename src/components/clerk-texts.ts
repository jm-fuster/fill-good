import type { esES } from "@clerk/localizations/es-ES";

/*
 * Los textos de Clerk que escribimos nosotros. `clerk-config` los pone encima de su
 * traducción al español, que trata de usted, deja sin traducir lo más nuevo y a veces
 * dice otra cosa: «Regístrese», «Confirme la contraseña», los consejos para elegir una
 * contraseña en inglés, «Contáctanos para más información» en el enlace de iniciar
 * sesión.
 *
 * Solo está lo que esta app puede enseñar: se entra con correo o con Google, y la
 * sesión es una. Con otro método en el panel de Clerk (teléfono, llaves de acceso, dos
 * pasos) salen textos que aquí no se han mirado.
 */

const CONTINUE_TO_APP = "para continuar en {{applicationName}}";
const CHECK_EMAIL = "Revisa tu correo";
const RESEND_CODE = "Reenviar código";
const OTHER_METHOD = "Usar otro método";
const WRITE_US = "Escribir un correo";
const UNSAFE_PASSWORD = "Tu contraseña ya no es segura";
const SIGN_UP_CLOSED = "Por ahora no se pueden crear cuentas nuevas.";
const SLOW_DOWN =
  "Demasiados intentos seguidos. Espera un poco y vuelve a intentarlo.";
const NOT_A_ROBOT =
  "No se pudo comprobar que no eres un robot. Recarga la página e inténtalo de nuevo.";
const BAD_EMAIL = "Ese correo no es válido.";

/*
 * Avisos que el servidor de Clerk manda en inglés y que no están en la lista de sus
 * tipos. Los enseña en español igual, porque los busca por el código, pero escritos
 * dentro de `unstable__errors` TypeScript los da por erratas. La lista completa, en
 * https://clerk.com/docs/guides/development/errors/frontend-api
 */
const SERVER_ERRORS = {
  // Quien pulsa «Continuar con Google» sin tener cuenta, con el registro cerrado.
  sign_up_restricted_waitlist: `${SIGN_UP_CLOSED} Apúntate a la lista de espera y te avisamos.`,
  sign_up_mode_restricted: SIGN_UP_CLOSED,
  user_locked:
    "Tu cuenta está bloqueada por demasiados intentos fallidos. Podrás probar otra vez en una hora como mucho.",
  account_lockout_warning:
    "Te quedan muy pocos intentos antes de que la cuenta se bloquee.",
  verification_expired: "El código ha caducado. Pide otro.",
  verification_code_too_many_requests:
    "Espera medio minuto antes de pedir otro código.",
  verification_code_rate_limit_exceeded: SLOW_DOWN,
  verification_code_too_many_attempts: "Demasiados intentos. Pide otro código.",
  verification_code_not_sent: "No se pudo enviar el código. Pide otro.",
  captcha_missing_token: NOT_A_ROBOT,
  legal_not_accepted: "Tienes que aceptar los términos para continuar.",
  oauth_identification_claimed: "Ese correo ya lo usa otra cuenta.",
  delete_linked_identification_disallowed:
    "Este correo va unido a una cuenta conectada. Quita antes esa cuenta.",
  last_required_identification_deletion_failed:
    "Tu cuenta necesita al menos un correo. Añade otro antes de quitar este.",
  invitation_already_accepted: "Esa invitación ya se usó. Inicia sesión.",
  invitation_account_exists: "Ya tienes cuenta. Inicia sesión.",
  revoked_invitation: "Esa invitación ya no vale.",
};

export const clerkTexts: typeof esES = {
  signIn: {
    start: {
      subtitle: CONTINUE_TO_APP,
      actionLink: "Crear cuenta",
      actionText__join_waitlist: "¿No tienes cuenta?",
      actionLink__join_waitlist: "Lista de espera",
    },
    password: {
      title: "Escribe tu contraseña",
      subtitle: CONTINUE_TO_APP,
      actionLink: OTHER_METHOD,
    },
    emailCode: {
      title: CHECK_EMAIL,
      subtitle: CONTINUE_TO_APP,
    },
    // El código que pide al entrar con contraseña desde un dispositivo nuevo.
    emailCodeMfa: {
      title: CHECK_EMAIL,
      subtitle: CONTINUE_TO_APP,
      formTitle: "Código de verificación",
      resendButton: RESEND_CODE,
    },
    alternativeMethods: {
      title: OTHER_METHOD,
      getHelp: {
        content:
          "Si no consigues entrar en tu cuenta, escríbenos y te ayudaremos a recuperarla.",
        blockButton__emailSupport: WRITE_US,
      },
    },
    forgotPasswordAlternativeMethods: {
      label__alternativeMethods: "O inicia sesión con otro método",
    },
    passwordPwned: { title: UNSAFE_PASSWORD },
    passwordCompromised: { title: UNSAFE_PASSWORD },
    resetPassword: {
      requiredMessage: "Por seguridad, tienes que cambiar la contraseña.",
      formButtonPrimary: "Restablecer contraseña",
    },
    noAvailableMethods: { title: "No se puede iniciar sesión" },
  },
  signUp: {
    continue: {
      title: "Rellena lo que falta",
      subtitle: CONTINUE_TO_APP,
      actionText: "¿Ya tienes una cuenta?",
      actionLink: "Iniciar sesión",
    },
    emailCode: {
      title: "Verifica tu correo",
      subtitle: CONTINUE_TO_APP,
      formSubtitle: "Escribe el código que te hemos enviado por correo",
      resendButton: RESEND_CODE,
    },
    /*
     * El registro cerrado. La traducción le decía «Te has unido a la lista de espera» a
     * quien acababa de llegar.
     */
    restrictedAccess: {
      title: "Registro cerrado",
      subtitle: SIGN_UP_CLOSED,
      subtitleWaitlist: `${SIGN_UP_CLOSED} Si quieres una, apúntate a la lista de espera.`,
      blockButton__joinWaitlist: "Ir a la lista de espera",
      blockButton__emailSupport: WRITE_US,
      actionText: "¿Ya tienes cuenta?",
      actionLink: "Iniciar sesión",
    },
  },
  // La tarjeta de `/lista-de-espera`.
  waitlist: {
    start: {
      title: "Lista de espera",
      subtitle: `${SIGN_UP_CLOSED} Deja tu correo y te avisamos cuando puedas crear la tuya.`,
      formButton: "Avísame",
      actionText: "¿Ya tienes cuenta?",
      actionLink: "Iniciar sesión",
    },
    success: {
      title: "Ya estás en la lista de espera",
      subtitle: "Te escribiremos cuando puedas crear tu cuenta.",
    },
  },
  // Confirmar que eres tú antes de un cambio delicado, como poner otra contraseña.
  reverification: {
    // Ponía «¿Olvidaste tu contraseña? Recupérala aquí», y no lleva a eso.
    password: { actionLink: OTHER_METHOD },
    alternativeMethods: {
      title: OTHER_METHOD,
      blockButton__emailCode: "Enviar código a {{identifier}}",
      actionText: "¿No tienes ninguno de estos?",
      actionLink: "Consigue ayuda",
      getHelp: { title: "¿Necesitas ayuda con la verificación?" },
    },
    emailCode: { formTitle: "Escribe el código que te hemos enviado por correo" },
    passwordPwned: {
      title: UNSAFE_PASSWORD,
      subtitle__saveNewPassword:
        "Ha aparecido en una filtración de datos. Confirma que eres tú para guardar la nueva.",
    },
    passwordCompromised: {
      title: UNSAFE_PASSWORD,
      subtitle__saveNewPassword:
        "Confirma que eres tú para guardar la nueva.",
    },
    resetPassword: {
      title: "Elige una contraseña nueva",
      formButtonPrimary: "Continuar",
    },
    resetPasswordAlternativeMethods: {
      blockButton__resetPassword: "Restablecer tu contraseña",
      label__alternativeMethods: "O confirma que eres tú de otra forma",
    },
    resetPasswordCode: {
      title__saveNewPassword_email: CHECK_EMAIL,
      subtitle__saveNewPassword_email:
        "Escribe el código que te hemos enviado para guardar la contraseña nueva",
      formTitle: "Código de verificación",
      resendButton: RESEND_CODE,
    },
  },
  taskResetPassword: {
    title: "Cambia tu contraseña",
    subtitle: "Tu cuenta necesita una contraseña nueva para continuar",
    formButtonPrimary: "Cambiar contraseña",
    signOut: {
      actionText: "Has entrado como {{identifier}}",
      actionLink: "Cerrar sesión",
    },
  },
  userProfile: {
    formButtonPrimary__add: "Añadir",
    start: {
      emailAddressesSection: { primaryButton: "Añadir correo" },
      connectedAccountsSection: {
        subtitle__disconnected: "Esta cuenta se ha desconectado.",
        actionLabel__connectionFailed: "Volver a conectar",
      },
    },
    profilePage: {
      title: "Actualizar perfil",
      // Cortos: van uno al lado del otro y más largos se parten en un móvil.
      imageFormSubtitle: "Subir foto",
      imageFormDestructiveActionSubtitle: "Quitar foto",
      fileDropAreaHint: "JPG, PNG, GIF o WEBP de menos de 10 MB",
    },
    emailAddressPage: {
      title: "Añadir correo",
      formHint: "Para añadirlo a tu cuenta, antes tienes que verificarlo.",
      emailCode: {
        formSubtitle: "Escribe el código que hemos enviado a {{identifier}}",
        resendButton: RESEND_CODE,
      },
      removeResource: {
        messageLine2: "Ya no podrás iniciar sesión con este correo.",
        successMessage: "{{emailAddress}} se ha eliminado de tu cuenta.",
      },
    },
    connectedAccountPage: {
      removeResource: {
        messageLine2:
          "Dejarás de poder usarla, y lo que dependa de ella no funcionará.",
        successMessage: "{{connectedAccount}} se ha eliminado de tu cuenta.",
      },
    },
    passwordPage: {
      title__set: "Establecer contraseña",
      successMessage__set: "Tu contraseña se ha guardado.",
      checkboxInfoText__signOutOfOtherSessions:
        "Hazlo si alguien más puede tener tu contraseña anterior.",
    },
  },
  actionBlocked: {
    title: "No se ha podido completar",
    subtitle: "Por seguridad, hemos parado esta acción.",
    traceIdLabel: "Referencia",
  },
  maintenanceMode:
    "Estamos en mantenimiento. No debería durar más de unos minutos.",
  formFieldAction__forgotPassword: "¿Has olvidado tu contraseña?",
  formFieldLabel__confirmPassword: "Repite la contraseña",
  formFieldInputPlaceholder__emailAddress: "Escribe tu correo",
  formFieldInputPlaceholder__password: "Escribe tu contraseña",
  formFieldInputPlaceholder__signUpPassword: "Crea una contraseña",
  formFieldInputPlaceholder__firstName: "Escribe tu nombre",
  formFieldInputPlaceholder__lastName: "Escribe tu apellido",
  // Sale en el aviso del navegador con un correo mal escrito.
  formFieldInput__emailAddress_format: "Ejemplo: nombre@correo.com",
  // El lápiz que vuelve a pedir el correo. Solo lo oye un lector de pantalla.
  identityPreviewEditButton__emailAddress: "Cambiar el correo",
  identityPreviewEditButton__identifier: "Cambiar el correo",
  // Cuándo se usó cada dispositivo. La traducción ponía «Último martes en 13:20».
  dates: {
    previous6Days:
      "El {{ date | weekday('es-ES','long') }} pasado a las {{ date | timeString('es-ES') }}",
  },
  unstable__errors: {
    ...SERVER_ERRORS,
    action_blocked:
      "No se ha podido completar. Inténtalo más tarde y, si sigue pasando, escríbenos.",
    something_went_wrong: "Algo ha fallado. Inténtalo de nuevo.",
    too_many_requests: SLOW_DOWN,
    signup_rate_limit_exceeded: SLOW_DOWN,
    captcha_invalid: NOT_A_ROBOT,
    captcha_unavailable: NOT_A_ROBOT,
    form_identifier_not_found: "No hay ninguna cuenta con ese correo.",
    external_account_not_found:
      "No hay ninguna cuenta con esos datos. Prueba con otra.",
    oauth_access_denied: "No has dado permiso para entrar con esa cuenta.",
    form_param_format_invalid: "No es válido. Revísalo.",
    form_param_format_invalid__email_address: BAD_EMAIL,
    form_param_format_invalid__identifier: BAD_EMAIL,
    form_email_address_blocked:
      "No se admiten correos temporales. Usa tu correo de siempre.",
    not_allowed_access:
      "Con ese correo no se puede crear una cuenta. Prueba con otro o escríbenos si crees que es un error.",
    too_many_unverified_identifications:
      "Tienes demasiados correos sin verificar. Borra alguno que no uses e inténtalo de nuevo.",
    form_code_incorrect: "El código no es correcto.",
    verification_failed:
      "Demasiados intentos. Pide otro código o entra de otra forma.",
    ticket_expired_code: "Este enlace ha caducado. Pide otro.",
    ticket_invalid_code: "Este enlace ya no vale o ya se ha usado. Pide otro.",
    form_password_validation_failed:
      "Contraseña incorrecta. Inténtalo de nuevo.",
    form_password_pwned:
      "Esta contraseña ha aparecido en una filtración de datos. Elige otra.",
    // Ponía «La contraseña ya está en uso en otro servicio».
    form_password_pwned__sign_in:
      "Tu contraseña ha aparecido en una filtración de datos. Tienes que cambiarla.",
    form_password_compromised__sign_in:
      "Puede que alguien más conozca tu contraseña. Entra de otra forma y después te pediremos que la cambies.",
    form_password_matches_identifier:
      "La contraseña no puede ser igual que tu correo.",
    form_new_password_matches_current:
      "La contraseña nueva no puede ser igual que la actual.",
    avatar_file_size_exceeded:
      "La foto pasa de 10 MB. Elige una más pequeña.",
    avatar_file_type_invalid:
      "Ese archivo no vale. Elige una foto JPG, PNG, GIF o WEBP.",
    // Lo que se lee debajo mientras escribes una contraseña nueva.
    zxcvbn: {
      goodPassword: "Esta contraseña es válida.",
      couldBeStronger:
        "Vale, pero podría ser más segura. Prueba a añadir más caracteres.",
      notEnough: "Esta contraseña es fácil de adivinar.",
      suggestions: {
        anotherWord: "Añade más palabras, mejor si son poco comunes.",
        useWords: "Usa varias palabras, pero no una frase hecha.",
        noNeed:
          "No hacen falta símbolos, números ni mayúsculas para que sea segura.",
        repeated: "Evita repetir palabras o letras.",
        sequences: "Evita letras o números seguidos, como «abc».",
        longerKeyboardPattern:
          "Si usas teclas que van seguidas, pon más y cambia de dirección varias veces.",
        dates: "Evita fechas y años que tengan que ver contigo.",
        associatedYears: "Evita años que tengan que ver contigo.",
        recentYears: "Evita los años recientes.",
        capitalization: "Pon más mayúsculas, no solo la primera letra.",
        allUppercase: "Pon solo algunas letras en mayúscula, no todas.",
        reverseWords: "No escribas palabras comunes al revés.",
        l33t: "No cambies letras por símbolos parecidos, como «@» por «a».",
        pwned: "Si usas esta contraseña en otros sitios, cámbiala también allí.",
      },
    },
  },
};
