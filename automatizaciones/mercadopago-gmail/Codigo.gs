/**
 * Transferencias de Mercado Pago → Control de Gastos
 *
 * Corre en Google Apps Script con tu cuenta de Gmail. Cada 10 minutos busca
 * los emails "Tu transferencia fue enviada" de Mercado Pago, saca el monto,
 * el destinatario y la fecha, y los carga en la app (quedan marcados para
 * revisar la categoría). Cada email procesado recibe la etiqueta
 * "gastos/importado" para no leerlo dos veces.
 *
 * Instalación paso a paso: ver LEEME.md en esta misma carpeta.
 *
 * Los datos privados NO van en este archivo: se cargan en
 * Configuración del proyecto → Propiedades del script:
 *   SUPABASE_URL       https://TU-PROYECTO.supabase.co
 *   SUPABASE_ANON_KEY  la anon key (la misma que usa la app)
 *   TOKEN_IMPORTACION  el token que devuelve crear_token_importacion(...)
 */

var ETIQUETA_OK = 'gastos/importado';
var ETIQUETA_ERROR = 'gastos/no-se-pudo-importar';
var BUSQUEDA =
  'from:(mercadopago.com OR mercadopago.com.ar) ' +
  'subject:("transferencia fue enviada" OR "transferiste") ' +
  '-label:gastos-importado -label:gastos-no-se-pudo-importar newer_than:30d';
var ZONA_HORARIA = 'America/Argentina/Buenos_Aires';

/** Se ejecuta sola cada 10 minutos (después de correr `instalar`). */
function importarTransferencias() {
  var config = leerConfiguracion_();
  var etiquetaOk = obtenerEtiqueta_(ETIQUETA_OK);
  var etiquetaError = obtenerEtiqueta_(ETIQUETA_ERROR);
  var hilos = GmailApp.search(BUSQUEDA, 0, 50);
  var creados = 0;

  hilos.forEach(function (hilo) {
    var huboError = false;
    hilo.getMessages().forEach(function (mensaje) {
      var datos = leerTransferencia_(mensaje);
      if (!datos) {
        huboError = true;
        console.warn('No entendí el email: ' + mensaje.getSubject() + ' (' + mensaje.getId() + ')');
        return;
      }
      try {
        var resultado = enviarASupabase_(config, datos);
        if (resultado === 'creado') creados++;
      } catch (e) {
        // Error de red o de Supabase: se reintenta en la próxima corrida
        console.error(e);
        throw e;
      }
    });
    hilo.addLabel(huboError ? etiquetaError : etiquetaOk);
  });

  if (creados) console.log('Transferencias cargadas: ' + creados);
}

/** Correlo UNA vez a mano: crea el disparador automático cada 10 minutos. */
function instalar() {
  leerConfiguracion_(); // avisa si falta algún dato
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'importarTransferencias') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('importarTransferencias').timeBased().everyMinutes(10).create();
  obtenerEtiqueta_(ETIQUETA_OK);
  obtenerEtiqueta_(ETIQUETA_ERROR);
  console.log('Listo: se revisará Gmail cada 10 minutos.');
}

/** Prueba sin cargar nada: muestra lo que leería de los últimos emails. */
function probar() {
  var hilos = GmailApp.search(
    'from:(mercadopago.com OR mercadopago.com.ar) subject:("transferencia fue enviada" OR "transferiste")',
    0, 5);
  if (!hilos.length) {
    console.log('No encontré emails de transferencias de Mercado Pago. ' +
      'Revisá que Mercado Pago te avise por email (ver LEEME.md).');
  }
  hilos.forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      console.log(JSON.stringify(leerTransferencia_(m)) + '  ←  ' + m.getSubject());
    });
  });
}

// ---------------------------------------------------------------------------

function leerTransferencia_(mensaje) {
  var texto = limpiar_(mensaje.getPlainBody());
  if (!/\$\s*\d/.test(texto)) texto = limpiar_(htmlATexto_(mensaje.getBody()));
  return extraerDatos_(texto, mensaje.getId(), mensaje.getDate());
}

/** Separado para poder probarlo fuera de Gmail. */
function extraerDatos_(texto, id, fechaEmail) {
  var monto = extraerMonto_(texto);
  if (!monto) return null;

  var nombre = '';
  var m = texto.match(
    /Nombre(?:\s+y)?\s+apellido\s*:\s*(.+?)\s+(?:CUIT|CUIL|Entidad|N[uú]mero|CBU|CVU|Tipo de cuenta|Si no)/i);
  if (m) nombre = m[1].trim();

  var entidad = '';
  var e = texto.match(/Entidad\s*:\s*(.+?)\s+(?:CBU|CVU|N[uú]mero|Tipo de cuenta|Si no|¿)/i);
  if (e) entidad = e[1].trim();

  return {
    referencia: 'gmail:' + id,
    monto: monto,
    fecha: Utilities.formatDate(fechaEmail, ZONA_HORARIA, 'yyyy-MM-dd'),
    destinatario: nombre,
    detalle: entidad ? 'Destino: ' + entidad + '.' : '',
  };
}

/** "$ 620.000" → 620000 ; "$ 140.905,33" → 140905.33 ; "$ 1000" → 1000 */
function extraerMonto_(texto) {
  var m = texto.match(/transferencia de\s*\$\s*([\d.]+(?:,\d{1,2})?)/i) ||
          texto.match(/Los\s*\$\s*([\d.]+(?:,\d{1,2})?)\s*que transferiste/i) ||
          texto.match(/\$\s*([\d.]+(?:,\d{1,2})?)/);
  if (!m) return null;
  var valor = parseFloat(m[1].replace(/\./g, '').replace(',', '.'));
  return valor > 0 ? valor : null;
}

function limpiar_(texto) {
  return String(texto || '').replace(/[*|#]/g, ' ').replace(/\s+/g, ' ').trim();
}

function htmlATexto_(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ')
    .replace(/&amp;/g, '&');
}

function enviarASupabase_(config, datos) {
  var respuesta = UrlFetchApp.fetch(
    config.url.replace(/\/+$/, '') + '/rest/v1/rpc/importar_transferencia_mp', {
      method: 'post',
      contentType: 'application/json',
      headers: { apikey: config.anonKey, Authorization: 'Bearer ' + config.anonKey },
      payload: JSON.stringify({
        p_token: config.token,
        p_referencia: datos.referencia,
        p_monto: datos.monto,
        p_fecha: datos.fecha,
        p_destinatario: datos.destinatario,
        p_detalle: datos.detalle,
      }),
      muteHttpExceptions: true,
    });
  var codigo = respuesta.getResponseCode();
  if (codigo >= 300) {
    throw new Error('Supabase respondió ' + codigo + ': ' + respuesta.getContentText());
  }
  return JSON.parse(respuesta.getContentText());
}

function leerConfiguracion_() {
  var p = PropertiesService.getScriptProperties();
  var config = {
    url: p.getProperty('SUPABASE_URL'),
    anonKey: p.getProperty('SUPABASE_ANON_KEY'),
    token: p.getProperty('TOKEN_IMPORTACION'),
  };
  if (!config.url || !config.anonKey || !config.token) {
    throw new Error('Faltan datos en Propiedades del script: SUPABASE_URL, ' +
      'SUPABASE_ANON_KEY y TOKEN_IMPORTACION (ver LEEME.md).');
  }
  return config;
}

function obtenerEtiqueta_(nombre) {
  return GmailApp.getUserLabelByName(nombre) || GmailApp.createLabel(nombre);
}

// Permite probar el lector con Node; Apps Script ignora estas líneas.
if (typeof module !== 'undefined') {
  module.exports = { extraerDatos_: extraerDatos_, extraerMonto_: extraerMonto_, limpiar_: limpiar_ };
}
