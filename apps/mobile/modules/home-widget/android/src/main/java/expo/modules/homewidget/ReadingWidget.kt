package expo.modules.homewidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.widget.RemoteViews

/** One row's views, the same ids in both layouts. */
private val rows = listOf(
  Row(R.id.hootshelf_widget_row0, R.id.hootshelf_widget_cover0, R.id.hootshelf_widget_placeholder0, R.id.hootshelf_widget_title0, R.id.hootshelf_widget_progress0, R.id.hootshelf_widget_bar0),
  Row(R.id.hootshelf_widget_row1, R.id.hootshelf_widget_cover1, R.id.hootshelf_widget_placeholder1, R.id.hootshelf_widget_title1, R.id.hootshelf_widget_progress1, R.id.hootshelf_widget_bar1),
  Row(R.id.hootshelf_widget_row2, R.id.hootshelf_widget_cover2, R.id.hootshelf_widget_placeholder2, R.id.hootshelf_widget_title2, R.id.hootshelf_widget_progress2, R.id.hootshelf_widget_bar2),
)

private data class Row(
  val row: Int,
  val cover: Int,
  val placeholder: Int,
  val title: Int,
  val progress: Int,
  val bar: Int,
)

/**
 * The books being read, drawn from the app's snapshot. Signed out (no
 * snapshot) or with nothing being read, it shows a line that opens the app.
 */
abstract class ReadingWidget : AppWidgetProvider() {
  protected abstract val layout: Int
  protected abstract val shown: Int

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, render(context, id))
  }

  private fun render(context: Context, widgetId: Int): RemoteViews {
    val views = RemoteViews(context.packageName, layout)
    val snapshot = WidgetStore.read(context)
    val books = snapshot?.books.orEmpty().take(shown)
    val coverHeight = (context.resources.displayMetrics.density * 72).toInt()

    if (books.isEmpty()) {
      views.setViewVisibility(R.id.hootshelf_widget_books, View.GONE)
      views.setViewVisibility(R.id.hootshelf_widget_empty, View.VISIBLE)
      if (snapshot != null) views.setTextViewText(R.id.hootshelf_widget_empty, snapshot.empty)
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
        views.setOnClickPendingIntent(
          R.id.hootshelf_widget_empty,
          PendingIntent.getActivity(context, widgetId * 10, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
        )
      }
      return views
    }

    views.setViewVisibility(R.id.hootshelf_widget_books, View.VISIBLE)
    views.setViewVisibility(R.id.hootshelf_widget_empty, View.GONE)
    rows.take(shown).forEachIndexed { index, row ->
      val book = books.getOrNull(index)
      if (book == null) {
        views.setViewVisibility(row.row, View.INVISIBLE)
        return@forEachIndexed
      }
      views.setViewVisibility(row.row, View.VISIBLE)
      views.setTextViewText(row.title, book.title)
      views.setTextViewText(row.progress, book.progress)
      views.setContentDescription(row.row, listOf(book.title, book.authors, book.progress).filter { it.isNotEmpty() }.joinToString(", "))
      val cover = book.cover?.let { WidgetStore.cover(context, it, coverHeight) }
      if (cover != null) {
        views.setImageViewBitmap(row.cover, cover)
        views.setViewVisibility(row.cover, View.VISIBLE)
        views.setViewVisibility(row.placeholder, View.GONE)
      } else {
        views.setViewVisibility(row.cover, View.GONE)
        views.setViewVisibility(row.placeholder, View.VISIBLE)
        views.setTextViewText(row.placeholder, book.letter)
        runCatching { Color.parseColor(book.tile) }.getOrNull()?.let { tile ->
          views.setInt(row.placeholder, "setBackgroundColor", tile)
        }
      }
      val share = book.share
      if (share == null) {
        views.setViewVisibility(row.bar, View.GONE)
      } else {
        views.setViewVisibility(row.bar, View.VISIBLE)
        views.setProgressBar(row.bar, 1000, (share * 1000).toInt(), false)
      }
      val open = Intent(Intent.ACTION_VIEW, Uri.parse(book.url)).setPackage(context.packageName)
      views.setOnClickPendingIntent(
        row.row,
        PendingIntent.getActivity(context, widgetId * 10 + index + 1, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
      )
    }
    return views
  }

  companion object {
    /** Redraws every placed widget from the snapshot. */
    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      for (widget in listOf(SmallReadingWidget(), MediumReadingWidget())) {
        val ids = manager.getAppWidgetIds(ComponentName(context, widget::class.java))
        if (ids.isNotEmpty()) widget.onUpdate(context, manager, ids)
      }
    }
  }
}

/** The book last active: cover, title, progress. */
class SmallReadingWidget : ReadingWidget() {
  override val layout = R.layout.hootshelf_widget_small
  override val shown = 1
}

/** Up to three books, a row each. */
class MediumReadingWidget : ReadingWidget() {
  override val layout = R.layout.hootshelf_widget_medium
  override val shown = 3
}
