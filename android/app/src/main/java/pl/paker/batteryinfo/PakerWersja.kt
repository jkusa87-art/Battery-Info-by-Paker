package pl.paker.batteryinfo

import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/**
 * Wspólne dla programów Paker na Androida bez strony w środku: „Znaleziono nową wersję: Aktualizuj / Pomiń”.
 * Najnowsze numery są w https://pakersoft.com/versions.json (bez limitów GitHuba). „Pomiń” dotyczy tylko tej jednej wersji,
 * a Wstecz odkłada pytanie do następnego uruchomienia. Wzór: jkusa87-art.github.io/wspolne/PakerWersja.kt.
 */
object PakerWersja {
    private const val MANAGER = "io.github.jkusa87art.pakermenedzer"
    private const val FILES = "https://github.com/jkusa87-art/"
    private var asked = false

    private val TX = mapOf(
        "pl" to arrayOf("Znaleziono nową wersję", "Dostępna jest wersja {v}, a masz {m}.", "Aktualizuj", "Pomiń"),
        "en" to arrayOf("New version found", "Version {v} is available, and you have {m}.", "Update", "Skip"),
        "de" to arrayOf("Neue Version gefunden", "Version {v} ist verfügbar, Sie haben {m}.", "Aktualisieren", "Überspringen"),
        "fr" to arrayOf("Nouvelle version trouvée", "La version {v} est disponible, vous avez la {m}.", "Mettre à jour", "Ignorer"),
        "es" to arrayOf("Hay una versión nueva", "Está disponible la versión {v} y tienes la {m}.", "Actualizar", "Omitir"),
        "it" to arrayOf("Trovata una nuova versione", "È disponibile la versione {v}, tu hai la {m}.", "Aggiorna", "Salta"),
        "pt" to arrayOf("Nova versão encontrada", "A versão {v} está disponível e você tem a {m}.", "Atualizar", "Ignorar"),
        "nl" to arrayOf("Nieuwe versie gevonden", "Versie {v} is beschikbaar, u hebt {m}.", "Bijwerken", "Overslaan"),
        "cs" to arrayOf("Nalezena nová verze", "Je dostupná verze {v}, máte {m}.", "Aktualizovat", "Přeskočit"),
        "sk" to arrayOf("Našla sa nová verzia", "Dostupná je verzia {v}, máte {m}.", "Aktualizovať", "Preskočiť"),
        "uk" to arrayOf("Знайдено нову версію", "Доступна версія {v}, а у вас {m}.", "Оновити", "Пропустити"),
        "ru" to arrayOf("Найдена новая версия", "Доступна версия {v}, а у вас {m}.", "Обновить", "Пропустить"),
        "tr" to arrayOf("Yeni sürüm bulundu", "{v} sürümü hazır, sizdeki sürüm {m}.", "Güncelle", "Atla"),
        "zh" to arrayOf("发现新版本", "最新版本为 {v}，您当前的版本为 {m}。", "更新", "跳过")
    )

    private fun parts(s: String?) = Regex("^v?(\\d+)\\.(\\d+)\\.(\\d+)").find(s ?: "")?.groupValues?.drop(1)?.map { it.toIntOrNull() ?: 0 }

    fun newer(a: String?, b: String?): Boolean {
        val x = parts(a) ?: return false; val y = parts(b) ?: return false
        for (i in 0..2) if (x[i] != y[i]) return x[i] > y[i]
        return false
    }

    /** Raz na uruchomienie programu. [app] to identyfikator z apps.json, [lang] – język wybrany w programie. */
    @JvmStatic fun check(a: Activity, app: String, lang: String? = null) {
        if (asked) return
        asked = true
        try { if (a.packageManager.getInstallerPackageName(a.packageName) == "com.android.vending") return } catch (e: Exception) { /* nieznane źródło */ } // w Sklepie Play aktualizuje Sklep
        val mine = try { a.packageManager.getPackageInfo(a.packageName, 0).versionName ?: "" } catch (e: Exception) { "" }
        val main = Handler(Looper.getMainLooper())
        main.postDelayed({
            Thread {
                try {
                    val c = URL("https://pakersoft.com/versions.json").openConnection() as HttpURLConnection
                    c.connectTimeout = 15000; c.readTimeout = 15000
                    val text = try { if (c.responseCode != 200) return@Thread; c.inputStream.bufferedReader().use { it.readText() } } finally { c.disconnect() }
                    val o = JSONObject(text).getJSONObject("apps").optJSONObject(app) ?: return@Thread
                    val v = o.optString("version"); val url = o.optJSONObject("files")?.optString("android") ?: ""
                    if (!url.startsWith(FILES) || !newer(v, mine) || prefs(a).getString("skip", "") == v) return@Thread
                    main.post { wait(main, a, v, mine, url, lang) }
                } catch (e: Exception) { /* bez internetu pytamy następnym razem */ }
            }.start()
        }, 4000)
    }

    private fun prefs(c: Context) = c.getSharedPreferences("paker-wersja", Context.MODE_PRIVATE)

    /** Okno pokazujemy dopiero, gdy program jest na wierzchu i nic go nie zasłania. */
    private fun wait(h: Handler, a: Activity, v: String, mine: String, url: String, lang: String?) {
        if (a.isFinishing || a.isDestroyed) return
        if (!a.hasWindowFocus()) { h.postDelayed({ wait(h, a, v, mine, url, lang) }, 1500); return }
        val t = TX[(lang ?: Locale.getDefault().language).lowercase(Locale.ROOT).take(2)] ?: TX.getValue("en")
        val d = AlertDialog.Builder(a).setTitle(t[0]).setMessage(t[1].replace("{v}", v).replace("{m}", mine))
            .setPositiveButton(t[2]) { _, _ -> update(a, url) }
            .setNegativeButton(t[3]) { _, _ -> prefs(a).edit().putString("skip", v).apply() }
            .create()
        try { d.show(); d.getButton(AlertDialog.BUTTON_POSITIVE)?.requestFocus() } catch (e: Exception) { /* okno programu właśnie się zamyka */ }
    }

    /** Menedżer aplikacji Paker instaluje sam; gdy go nie ma, otwieramy plik z wydania. */
    private fun update(a: Activity, url: String) {
        val p = a.packageManager
        val m = p.getLaunchIntentForPackage(MANAGER) ?: p.getLeanbackLaunchIntentForPackage(MANAGER)
        try { a.startActivity(m ?: Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: ActivityNotFoundException) { /* brak przeglądarki */ }
    }
}
