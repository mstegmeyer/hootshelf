package expo.modules.shake

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.PowerManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val SAMPLE_US = 40_000

/** Readings per event, so that JavaScript wakes five times a second and not 25 times. */
private const val BATCH = 5

/** Android sends the accelerometer to an app behind others only while its foreground service runs, here the player's. */
class ShakeModule : Module(), SensorEventListener {
  private lateinit var sensors: SensorManager
  private lateinit var wakeLock: PowerManager.WakeLock
  private val samples = mutableListOf<Double>()

  override fun definition() = ModuleDefinition {
    Name("Shake")

    Events("motion")

    OnCreate {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
      wakeLock = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "hootshelf:shake")
      wakeLock.setReferenceCounted(false)
    }

    OnStartObserving {
      sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let {
        sensors.registerListener(this@ShakeModule, it, SAMPLE_US)
      }
    }

    OnStopObserving {
      stop()
    }

    OnDestroy {
      stop()
    }

    // Without a sound, the phone would sleep and its sensor with it.
    Function("stayAwake") { ms: Double ->
      wakeLock.acquire(ms.toLong())
    }
  }

  private fun stop() {
    sensors.unregisterListener(this)
    if (wakeLock.isHeld) wakeLock.release()
  }

  override fun onSensorChanged(event: SensorEvent) {
    samples += event.timestamp / 1_000_000.0
    for (axis in 0..2) samples += event.values[axis].toDouble() / SensorManager.GRAVITY_EARTH
    if (samples.size < BATCH * 4) return
    sendEvent("motion", mapOf("samples" to samples.toList()))
    samples.clear()
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
