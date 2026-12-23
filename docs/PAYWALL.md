# Cobro con Polar: configuración

El acceso Pro (3 Estaciones + Informe Global) se desbloquea con una **clave de licencia** de Polar.

## Cómo funciona
1. El cliente paga en Polar y recibe la clave por email.
2. La pega en el aviso de la estación; la página llama a `/api/validate-license` (función de Vercel).
3. La función consulta a Polar (endpoint público, sin token secreto) y responde si la clave es válida.
4. Si es válida, el navegador guarda la clave y la fecha de verificación. Cada 24 h (configurable) se revalida
   en segundo plano: si Polar dice "revocada/vencida" (por ejemplo, un reembolso), se vuelve a bloquear.
   Si Polar no responde, el acceso se mantiene.

> Es un candado del lado del cliente (sitio estático): disuade el uso sin pagar, pero alguien con conocimientos
> técnicos puede saltearlo, como en cualquier sitio estático. Para una calculadora de 15 USD es lo habitual.

## Pasos en Polar
1. Crear la organización y el payout account (Stripe Connect Express).
2. Crear el producto **WavingTools Pro** (pago único, 15 USD) con el beneficio **License Keys**.
3. Copiar: el **ID de la organización**, el **ID del beneficio** y el **link de checkout** del producto.
4. Recomendado: probar todo primero en el **sandbox** de Polar (`https://sandbox-api.polar.sh`).

## Variables de entorno en Vercel (Project > Settings > Environment Variables)
| Variable | Obligatoria | Valor |
|---|---|---|
| `POLAR_ORGANIZATION_ID` | sí | ID de la organización (no es secreto) |
| `POLAR_BENEFIT_ID` | recomendada | ID del beneficio License Key del producto Pro |
| `POLAR_API_BASE` | no | `https://api.polar.sh` (por defecto) o `https://sandbox-api.polar.sh` para pruebas |

Después de cambiar variables hay que volver a desplegar (Redeploy).

## Archivo público de configuración: `js/waving-config.js`
- `checkoutUrl`: link de checkout de Polar (`https://buy.polar.sh/...`). Vacío = no se muestra el botón de compra.
- `priceLabel`: texto del precio en botones y avisos (hoy `USD 15`).
- `revalidateAfterHours`: cada cuánto se revalida la clave.

## Modo preview (sin licencia)
Las Estaciones abren para todos con lo básico; lo avanzado se ve borroso con un candado y un botón de compra.
- Se marca en el HTML: `data-pro-lock="blur"` (bloque borroso) o `data-pro-lock="action"` (botón/chip que abre el aviso).
- `js/preview-mode.js` aplica/quita los candados según la licencia y muestra una barra de aviso arriba.
- **Datos de ejemplo:** en la primera visita (o siempre con `?demo=1`) cada estación carga un ejemplo.
  Enlace para anuncios: `https://TU-DOMINIO/stations/room.html?demo=1`. Los datos propios del usuario no se pisan.
- `stations/index.html` es la página central de Estaciones (a donde lleva el banner Pro del home).
- Igual que el candado de licencia, es del lado del cliente: disuade, no es un DRM.
