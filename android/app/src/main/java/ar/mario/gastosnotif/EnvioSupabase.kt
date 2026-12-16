package ar.mario.gastosnotif

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Llama a la función importar_notificacion_mp de Supabase (BD/migraciones/003). */
object EnvioSupabase {

    /** Devuelve lo que contesta la base: creado, duplicado, ignorado o sin_monto. */
    fun enviar(config: Configuracion, titulo: String, texto: String): String {
        val url = URL("${config.urlSupabase}/rest/v1/rpc/importar_notificacion_mp")
        val cuerpo = JSONObject()
            .put("p_token", config.token)
            .put("p_titulo", titulo)
            .put("p_texto", texto)
            .toString()

        val conexion = url.openConnection() as HttpURLConnection
        try {
            conexion.requestMethod = "POST"
            conexion.connectTimeout = 15_000
            conexion.readTimeout = 15_000
            conexion.doOutput = true
            conexion.setRequestProperty("Content-Type", "application/json")
            conexion.setRequestProperty("apikey", config.anonKey)
            conexion.setRequestProperty("Authorization", "Bearer ${config.anonKey}")
            conexion.outputStream.use { it.write(cuerpo.toByteArray(Charsets.UTF_8)) }

            val codigo = conexion.responseCode
            val respuesta = (if (codigo in 200..299) conexion.inputStream else conexion.errorStream)
                ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (codigo !in 200..299) {
                val mensaje = runCatching { JSONObject(respuesta).optString("message") }
                    .getOrNull().orEmpty().ifEmpty { respuesta.take(200) }
                throw ErrorDeEnvio("HTTP $codigo: $mensaje")
            }
            // La función devuelve un texto JSON, por ejemplo "creado"
            return respuesta.trim().removeSurrounding("\"")
        } finally {
            conexion.disconnect()
        }
    }

    class ErrorDeEnvio(mensaje: String) : Exception(mensaje)
}
