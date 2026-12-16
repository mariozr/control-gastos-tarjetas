package ar.mario.gastosnotif

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.Executors

class MainActivity : Activity() {

    private lateinit var config: Configuracion
    private lateinit var estadoPermiso: TextView
    private lateinit var registro: TextView
    private val trabajo = Executors.newSingleThreadExecutor()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        config = Configuracion(this)

        val margen = (16 * resources.displayMetrics.density).toInt()
        val columna = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(margen, margen, margen, margen)
        }

        fun titulo(texto: String) = TextView(this).apply {
            text = texto
            textSize = 16f
            setPadding(0, margen, 0, margen / 4)
        }

        fun campo(pista: String, valor: String, oculto: Boolean) = EditText(this).apply {
            hint = pista
            setText(valor)
            isSingleLine = true
            inputType = if (oculto) {
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            } else {
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            }
        }

        fun boton(texto: String, accion: (View) -> Unit) = Button(this).apply {
            text = texto
            setOnClickListener(accion)
        }

        estadoPermiso = TextView(this)
        columna.addView(estadoPermiso)
        columna.addView(boton("Permitir leer notificaciones") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        })

        columna.addView(titulo("Conexión con la app de gastos"))
        val url = campo("https://TU-PROYECTO.supabase.co", config.urlSupabase, false)
        val anon = campo("anon key de Supabase", config.anonKey, true)
        val token = campo("token del celular", config.token, true)
        columna.addView(url)
        columna.addView(anon)
        columna.addView(token)
        columna.addView(boton("Guardar") {
            config.urlSupabase = url.text.toString()
            config.anonKey = anon.text.toString()
            config.token = token.text.toString()
            Toast.makeText(this, if (config.completa) "Guardado" else "Faltan datos", Toast.LENGTH_SHORT).show()
        })
        columna.addView(boton("Probar conexión") { probarConexion() })

        columna.addView(titulo("Últimos envíos"))
        registro = TextView(this).apply { setTextIsSelectable(true) }
        columna.addView(registro)

        setContentView(ScrollView(this).apply { addView(columna) })
    }

    override fun onResume() {
        super.onResume()
        actualizarPantalla()
    }

    override fun onDestroy() {
        trabajo.shutdown()
        super.onDestroy()
    }

    private fun actualizarPantalla() {
        estadoPermiso.text = if (tienePermiso()) {
            "✅ Leyendo notificaciones de Mercado Pago"
        } else {
            "❌ Falta el permiso para leer notificaciones"
        }
        registro.text = Registro.leer(this).ifEmpty { "Todavía no se mandó nada." }
    }

    private fun tienePermiso(): Boolean {
        val habilitados = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: ""
        val propio = ComponentName(this, LectorNotificaciones::class.java).flattenToString()
        return habilitados.split(":").any { it == propio }
    }

    /**
     * Manda un texto que no es una transferencia: la base lo anota como
     * "ignorado" sin crear ningún gasto. Sirve para probar URL, key y token.
     */
    private fun probarConexion() {
        if (!config.completa) {
            Toast.makeText(this, "Primero completá y guardá los datos", Toast.LENGTH_SHORT).show()
            return
        }
        trabajo.execute {
            val resultado = try {
                when (val r = EnvioSupabase.enviar(config, "Prueba", "Prueba de conexión desde el celular")) {
                    "ignorado" -> "✅ Conexión correcta"
                    else -> "Respuesta inesperada: $r"
                }
            } catch (e: Exception) {
                "❌ ${e.message}"
            }
            Registro.anotar(this, "Prueba: $resultado")
            runOnUiThread {
                Toast.makeText(this, resultado, Toast.LENGTH_LONG).show()
                actualizarPantalla()
            }
        }
    }
}
