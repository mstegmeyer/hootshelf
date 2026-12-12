import ExpoModulesCore
import UIKit

public class PdfReaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PdfReader")

    View(PdfReaderView.self) {
      Events("onLoad", "onPageChange", "onCenterTap", "onError")

      Prop("uri") { (view: PdfReaderView, uri: URL?) in view.uri = uri }
      Prop("startPage") { (view: PdfReaderView, page: Int?) in view.startPage = page ?? -1 }
      Prop("columns") { (view: PdfReaderView, columns: Int?) in view.columns = columns == 2 ? 2 : 1 }
      Prop("pageColor") { (view: PdfReaderView, color: UIColor?) in view.pageColor = color ?? .white }
      Prop("insetTop") { (view: PdfReaderView, inset: Double?) in view.insetTop = CGFloat(inset ?? 0) }
      Prop("insetBottom") { (view: PdfReaderView, inset: Double?) in view.insetBottom = CGFloat(inset ?? 0) }

      OnViewDidUpdateProps { (view: PdfReaderView) in view.applyProps() }

      AsyncFunction("goToPage") { (view: PdfReaderView, page: Int) in view.goToPage(page) }.runOnQueue(.main)
      AsyncFunction("search") { (view: PdfReaderView, query: String, promise: Promise) in
        view.finder.search(query) { promise.resolve($0) }
      }.runOnQueue(.main)
      AsyncFunction("searchMore") { (view: PdfReaderView, promise: Promise) in
        view.finder.searchMore { promise.resolve($0) }
      }.runOnQueue(.main)
      AsyncFunction("cancelSearch") { (view: PdfReaderView) in view.finder.cancel() }.runOnQueue(.main)
    }
  }
}
