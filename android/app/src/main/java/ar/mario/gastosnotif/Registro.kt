package ar.mario.gastosnotif

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Últimos envíos, para ver desde la app qué pasó con cada notificación. */
object Registro {
    private const val MAXIMO = 50

    @Synchronized
    fun anotar(context: Context, linea: String) {
        val prefs = context.getSharedPreferences("registro", Context.MODE_PRIVATE)
        val hora = SimpleDateFormat("dd/MM HH:mm:ss", Locale.getDefault()).format(Date())
        val actuales = (prefs.getString("lineas", "") ?: "").lines().filter { it.isNotBlank() }
        val nuevas = (listOf("$hora  $linea") + actuales).take(MAXIMO)
        prefs.edit().putString("lineas", nuevas.joinToString("\n")).apply()
    }

    fun leer(context: Context): String =
        context.getSharedPreferences("registro", Context.MODE_PRIVATE).getString("lineas", "") ?: ""
}
