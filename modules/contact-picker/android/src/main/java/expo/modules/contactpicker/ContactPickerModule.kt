package expo.modules.contactpicker

import android.app.Activity
import android.content.Intent
import android.provider.ContactsContract.CommonDataKinds.Phone
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val REQUEST = 48213

// Opens the phone's own contact picker. Android lets the app read only the one
// number the person chose, so READ_CONTACTS is not needed.
class ContactPickerModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("SettleContactPicker")

    AsyncFunction("pickPhone") { promise: Promise ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      pending?.resolve(null)
      pending = promise
      try {
        activity.startActivityForResult(Intent(Intent.ACTION_PICK, Phone.CONTENT_URI), REQUEST)
      } catch (e: Exception) {
        pending = null
        promise.reject(CodedException("ERR_NO_CONTACTS_APP", "No contacts app was found on this phone.", e))
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST) return@OnActivityResult
      val promise = pending ?: return@OnActivityResult
      pending = null
      val uri = payload.data?.data
      if (payload.resultCode != Activity.RESULT_OK || uri == null) {
        promise.resolve(null)
        return@OnActivityResult
      }
      try {
        val resolver = appContext.reactContext?.contentResolver ?: throw Exceptions.ReactContextLost()
        val found = resolver.query(uri, arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER), null, null, null)?.use { c ->
          if (c.moveToFirst()) mapOf("name" to (c.getString(0) ?: ""), "phone" to (c.getString(1) ?: "")) else null
        }
        promise.resolve(found)
      } catch (e: Exception) {
        promise.reject(CodedException("ERR_CONTACT_READ", "That contact could not be read.", e))
      }
    }
  }
}
