/**
 * WavingTools - Configuración pública del cobro.
 * Nada secreto va acá: este archivo lo descarga cualquier visitante.
 */
window.WAVING_CONFIG = {
  // Texto del precio que se muestra en botones y avisos
  priceLabel: 'USD 15',
  // Link de checkout de Polar (https://buy.polar.sh/...). Vacío = el botón de compra no se muestra.
  checkoutUrl: 'https://sandbox-api.polar.sh/v1/checkout-links/polar_cl_Yve6ut84zmM22GbGN3mlYeonZd2OUTbcZO6Kv1WHFc5/redirect', // SANDBOX - NO MERGEAR A MAIN
  // Portal del cliente de Polar: ahí el comprador recupera su clave con su email. Vacío = no se muestra el link.
  portalUrl: 'https://polar.sh/wavingtools/portal',
  // Cada cuántas horas se vuelve a validar la clave contra Polar (para detectar reembolsos/revocadas)
  revalidateAfterHours: 24
};
