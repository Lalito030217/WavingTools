/**
 * WavingTools - Configuración pública del cobro.
 * Nada secreto va acá: este archivo lo descarga cualquier visitante.
 */
window.WAVING_CONFIG = {
  // Texto del precio que se muestra en botones y avisos
  priceLabel: 'USD 15',
  // Link de checkout de Polar (https://buy.polar.sh/...). Vacío = el botón de compra no se muestra.
  checkoutUrl: 'https://buy.polar.sh/polar_cl_Hz4anAmRTJz0hktRfGhoDgKp8HaA1uxvEeSCj2YSrHX',
  // Portal del cliente de Polar: ahí el comprador recupera su clave con su email. Vacío = no se muestra el link.
  portalUrl: 'https://polar.sh/wavingtools/portal',
  // Email de contacto que se muestra en las páginas legales (soporte y reembolsos). Vacío = se muestra un texto genérico.
  contactEmail: 'contact@wavingtools.app',
  // Días de reembolso que prometen las páginas legales (si lo cambiás, tiene que coincidir con tu política en Polar).
  refundDays: 7,
  // Anuncios de AdSense al pie de las calculadoras. Vacío = no se muestran anuncios.
  // client: 'ca-pub-0000000000000000', slot: '0000000000' (los da AdSense; son públicos).
  adsense: { client: '', slot: '' },
  // Cada cuántas horas se vuelve a validar la clave contra Polar (para detectar reembolsos/revocadas)
  revalidateAfterHours: 24
};
