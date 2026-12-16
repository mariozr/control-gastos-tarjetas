package ar.mario.gastosnotif

import android.content.Context

/** Datos para llamar a Supabase. Se guardan solo en este celular. */
class Configuracion(context: Context) {
    private val prefs = context.getSharedPreferences("configuracion", Context.MODE_PRIVATE)

    var urlSupabase: String
        get() = prefs.getString("url", "") ?: ""
        set(v) = prefs.edit().putString("url", v.trim().trimEnd('/')).apply()

    var anonKey: String
        get() = prefs.getString("anon_key", "") ?: ""
        set(v) = prefs.edit().putString("anon_key", v.trim()).apply()

    var token: String
        get() = prefs.getString("token", "") ?: ""
        set(v) = prefs.edit().putString("token", v.trim()).apply()

    val completa: Boolean
        get() = urlSupabase.startsWith("https://") && anonKey.isNotEmpty() && token.isNotEmpty()
}
