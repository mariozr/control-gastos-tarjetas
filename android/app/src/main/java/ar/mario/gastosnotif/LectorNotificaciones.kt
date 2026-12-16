package ar.mario.gastosnotif

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.Executors

/**
 * Recibe las notificaciones del celular. Solo mira las de Mercado Pago que
 * hablan de transferencias y se las pasa a Supabase. El resto se ignora y
 * no sale del celular.
 */
class LectorNotificaciones : NotificationListenerService() {

    private val trabajo = Executors.newSingleThreadExecutor()

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName !in APPS_MERCADO_PAGO) return
        val notificacion = sbn.notification ?: return
        if (notificacion.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

        val extras = notificacion.extras ?: return
        val titulo = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val texto = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()

        if (!PARECE_TRANSFERENCIA.containsMatchIn("$titulo $texto")) return

        val config = Configuracion(applicationContext)
        if (!config.completa) {
            Registro.anotar(applicationContext, "⚠️ Falta configurar la app: $titulo")
            return
        }

        trabajo.execute {
            val resultado = try {
                EnvioSupabase.enviar(config, titulo, texto)
            } catch (e: Exception) {
                "error: ${e.message}"
            }
            Registro.anotar(applicationContext, "$resultado · $titulo · ${texto.take(80)}")
        }
    }

    override fun onDestroy() {
        trabajo.shutdown()
        super.onDestroy()
    }

    companion object {
        val APPS_MERCADO_PAGO = setOf("com.mercadopago.wallet")

        // Mismo filtro que la macro de MacroDroid ("transf"), más "envia/enviaste".
        // La base vuelve a filtrar con más detalle.
        val PARECE_TRANSFERENCIA = Regex("transf|envia", RegexOption.IGNORE_CASE)
    }
}
