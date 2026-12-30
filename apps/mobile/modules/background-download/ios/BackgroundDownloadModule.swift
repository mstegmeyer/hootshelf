import ExpoModulesCore

struct Piece: Record {
  @Field var url: String = ""
  @Field var destination: String = ""
  @Field var size: Double = 0
}

struct DownloadOptions: Record {
  @Field var headers: [String: String] = [:]
  @Field var cellular: Bool = true
  @Field var title: String = ""
  @Field var channel: String = ""
  @Field var meta: String = ""
}

public class BackgroundDownloadModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackgroundDownload")

    Events("progress")

    OnCreate {
      Downloader.shared.connect()
    }

    OnStartObserving {
      Downloader.shared.onProgress = { [weak self] id, written, total in
        self?.sendEvent("progress", ["id": id, "bytesWritten": written, "totalBytes": total])
      }
    }

    OnStopObserving {
      Downloader.shared.onProgress = nil
    }

    // The jobs started and not yet answered to JavaScript, such as those the
    // system finished while the app was not running.
    Function("jobs") { () -> [[String: String]] in
      Downloader.shared.notes.all.map { ["id": $0.key, "meta": $0.value] }
    }

    AsyncFunction("download") { (id: String, pieces: [Piece], options: DownloadOptions, promise: Promise) in
      // The folder of src/features/downloads/files.ts: names in a destination come from the server.
      let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("downloads").path
      let requests = pieces.compactMap { piece -> Downloader.Request? in
        guard let url = URL(string: piece.url), let destination = Downloader.fileURL(piece.destination),
              isInside(destination.path, folder: folder) else {
          return nil
        }
        return Downloader.Request(url: url, destination: destination, size: piece.size)
      }
      guard requests.count == pieces.count else {
        promise.reject("ERR_DOWNLOAD", "invalid address")
        return
      }
      Downloader.shared.download(
        id: id,
        requests: requests,
        headers: options.headers,
        cellular: options.cellular,
        meta: options.meta
      ) { failure in
        if let failure {
          promise.reject("ERR_DOWNLOAD", failure)
        } else {
          promise.resolve(nil)
        }
      }
    }

    // Replaces what `jobs` answers for a job; one that is gone stays gone.
    Function("setMeta") { (id: String, meta: String) in
      Downloader.shared.setMeta(id: id, meta: meta)
    }

    Function("cancel") { (id: String) in
      Downloader.shared.cancel(id: id)
    }

    Function("cancelAll") {
      Downloader.shared.cancelAll()
    }
  }
}
