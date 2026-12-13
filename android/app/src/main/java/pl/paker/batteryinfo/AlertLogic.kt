package pl.paker.batteryinfo

/** Alarm raz na cykl: górny przy ładowaniu (np. 80%), dolny przy rozładowaniu (np. 20%). */
class AlertLogic {
    private var highFired = false
    private var lowFired = false

    /** Zwraca listę (id powiadomienia, tytuł, treść). */
    fun check(d: BatteryData, enabled: Boolean, high: Int, low: Int): List<Triple<Int, String, String>> {
        val out = ArrayList<Triple<Int, String, String>>()
        if (!enabled) {
            highFired = false
            lowFired = false
            return out
        }
        val pluggedIn = d.pluggedText != "Niepodłączony"
        if (pluggedIn) {
            if (d.levelPct >= high && !highFired) {
                highFired = true
                out.add(Triple(2, "Bateria naładowana do ${d.levelPct}%", "Możesz odłączyć ładowarkę (próg: $high%)."))
            }
            if (d.levelPct < high - 2) highFired = false
            lowFired = false
        } else {
            if (d.levelPct <= low && !lowFired) {
                lowFired = true
                out.add(Triple(3, "Niski poziom baterii: ${d.levelPct}%", "Podłącz ładowarkę (próg: $low%)."))
            }
            if (d.levelPct > low + 3) lowFired = false
            highFired = false
        }
        return out
    }
}
