/**
 * WavingTools - Configuración pública del cobro.
 * Nada secreto va acá: este archivo lo descarga cualquier visitante.
 */
window.WAVING_CONFIG = {
  // Texto del precio que se muestra en botones y avisos
  priceLabel: 'USD 15',
  // Link de checkout de Polar (https://buy.polar.sh/...). Vacío = el botón de compra no se muestra.
  checkoutUrl: 'https://buy.polar.sh/polar_cl_Hz4anAmRTJz0hktRfGhoDgKp8HaA1uxvEeSCj2YSrHX',
  // Cada cuántas horas se vuelve a validar la clave contra Polar (para detectar reembolsos/revocadas)
  revalidateAfterHours: 24
};
