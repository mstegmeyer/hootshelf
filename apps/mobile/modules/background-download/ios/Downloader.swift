import Foundation

/// Runs downloads in a background URLSession, so that they go on while the
/// app is suspended and even after the system ended it. Each piece lands at
/// its destination whole or not at all. All state is touched on `state`.
final class Downloader: NSObject, URLSessionDownloadDelegate {
  static let shared = Downloader()
  static let identifier = (Bundle.main.bundleIdentifier ?? "hootshelf") + ".downloads"
  private static let jobsKey = "hootshelf.backgroundDownloads"

  struct Request {
    let url: URL
    let destination: URL
    let size: Double
  }

  private final class Item {
    let task: URLSessionTask
    let destination: URL
    var written: Double
    var done = false

    init(task: URLSessionTask, destination: URL, written: Double) {
      self.task = task
      self.destination = destination
      self.written = written
    }
  }

  private final class Job {
    let id: String
    var items: [Int: Item] = [:]
    var total: Double = 0
    var waiters: [(String?) -> Void] = []
    var lastSent = Date.distantPast

    init(id: String) {
      self.id = id
    }
  }

  var onProgress: ((String, Double, Double) -> Void)?

  private let state = DispatchQueue(label: "dev.stegmeyer.hootshelf.downloads")
  private var jobs: [String: Job] = [:]
  /// Why a finished task's file was not kept, by task, until it completes.
  private var refused: [Int: String] = [:]
  private var eventsDone: (() -> Void)?

  private lazy var session: URLSession = {
    let configuration = URLSessionConfiguration.background(withIdentifier: Self.identifier)
    configuration.sessionSendsLaunchEvents = true
    configuration.isDiscretionary = false
    configuration.httpMaximumConnectionsPerHost = 2
    let queue = OperationQueue()
    queue.maxConcurrentOperationCount = 1
    queue.underlyingQueue = state
    return URLSession(configuration: configuration, delegate: self, delegateQueue: queue)
  }()

  static func fileURL(_ uri: String) -> URL? {
    if uri.hasPrefix("file:") {
      return URL(string: uri)
    }
    return URL(fileURLWithPath: uri)
  }

  // MARK: Stored jobs

  func storedJobs() -> [String: String] {
    UserDefaults.standard.dictionary(forKey: Self.jobsKey) as? [String: String] ?? [:]
  }

  private func store(_ id: String, meta: String?) {
    var stored = storedJobs()
    stored[id] = meta
    UserDefaults.standard.set(stored, forKey: Self.jobsKey)
  }

  // MARK: Commands

  func download(
    id: String,
    requests: [Request],
    headers: [String: String],
    cellular: Bool,
    meta: String,
    done: @escaping (String?) -> Void
  ) {
    state.async {
      if let job = self.jobs[id] {
        job.waiters.append(done)
        return
      }
      self.store(id, meta: meta)
      let job = Job(id: id)
      job.waiters.append(done)
      job.total = requests.reduce(0) { $0 + $1.size }
      self.jobs[id] = job
      self.session.getAllTasks { tasks in
        self.state.async {
          guard self.jobs[id] === job else { return }
          let plan = planDownload(
            job: id,
            destinations: requests.map(\.destination.path),
            cellular: cellular,
            tasks: tasks.compactMap(Self.sessionTask)
          )
          for task in tasks {
            if let index = plan.keep[task.taskIdentifier] {
              job.items[task.taskIdentifier] = Item(
                task: task,
                destination: requests[index].destination,
                written: Double(task.countOfBytesReceived)
              )
            } else if plan.cancel.contains(task.taskIdentifier) {
              task.cancel()
            }
          }
          for index in plan.start {
            let request = requests[index]
            var urlRequest = URLRequest(url: request.url)
            urlRequest.allowsCellularAccess = cellular
            for (name, value) in headers {
              urlRequest.setValue(value, forHTTPHeaderField: name)
            }
            let task = self.session.downloadTask(with: urlRequest)
            task.taskDescription = "\(id)\n\(request.destination.path)"
            job.items[task.taskIdentifier] = Item(task: task, destination: request.destination, written: 0)
            task.resume()
          }
          if job.items.isEmpty {
            self.finish(job, failure: nil)
          }
        }
      }
    }
  }

  func cancel(id: String) {
    state.async {
      if let job = self.jobs[id] {
        self.finish(job, failure: "cancelled")
      }
      self.store(id, meta: nil)
      self.cancelLeftTasks { $0 == id }
    }
  }

  func cancelAll() {
    state.async {
      for job in Array(self.jobs.values) {
        self.finish(job, failure: "cancelled")
      }
      UserDefaults.standard.removeObject(forKey: Self.jobsKey)
      self.cancelLeftTasks { _ in true }
    }
  }

  /// Cancels the session's tasks for the matching jobs, except those a job
  /// started since, so that a cancel followed by a new download keeps the new one.
  private func cancelLeftTasks(of matches: @escaping (String) -> Bool) {
    session.getAllTasks { tasks in
      self.state.async {
        for task in tasks {
          guard let id = Self.describe(task)?.id, matches(id) else { continue }
          if self.jobs[id]?.items[task.taskIdentifier] == nil {
            task.cancel()
          }
        }
      }
    }
  }

  /// Reconnects the session at launch, so that tasks of an earlier launch deliver their files.
  func connect() {
    state.async {
      _ = self.session
    }
  }

  func resumeForEvents(_ completionHandler: @escaping () -> Void) {
    state.async {
      self.eventsDone = completionHandler
      // Creating the session with its identifier reconnects it, and its events follow.
      _ = self.session
    }
  }

  // MARK: Jobs

  private static func describe(_ task: URLSessionTask) -> (id: String, destination: URL)? {
    guard let parts = task.taskDescription?.split(separator: "\n", maxSplits: 1), parts.count == 2 else {
      return nil
    }
    return (String(parts[0]), URL(fileURLWithPath: String(parts[1])))
  }

  private static func sessionTask(_ task: URLSessionTask) -> SessionTask? {
    guard let description = describe(task) else { return nil }
    return SessionTask(
      id: task.taskIdentifier,
      job: description.id,
      destination: description.destination.path,
      cellular: task.originalRequest?.allowsCellularAccess ?? true,
      state: task.state
    )
  }

  /// Answers the job's waiters and forgets it; a failure stops what is left of it.
  private func finish(_ job: Job, failure: String?) {
    guard jobs[job.id] === job else { return }
    jobs[job.id] = nil
    if failure != nil {
      for item in job.items.values where !item.done {
        item.task.cancel()
      }
    }
    if !job.waiters.isEmpty {
      store(job.id, meta: nil)
    }
    for waiter in job.waiters {
      waiter(failure)
    }
  }

  private func report(_ job: Job, force: Bool = false) {
    let now = Date()
    guard force || now.timeIntervalSince(job.lastSent) >= 0.25 else { return }
    job.lastSent = now
    let written = job.items.values.reduce(0) { $0 + $1.written }
    onProgress?(job.id, written, job.total)
  }

  // MARK: URLSessionDownloadDelegate

  func urlSession(
    _ session: URLSession,
    downloadTask: URLSessionDownloadTask,
    didWriteData bytesWritten: Int64,
    totalBytesWritten: Int64,
    totalBytesExpectedToWrite: Int64
  ) {
    guard let description = Self.describe(downloadTask),
          let job = jobs[description.id],
          let item = job.items[downloadTask.taskIdentifier] else { return }
    item.written = Double(totalBytesWritten)
    report(job)
  }

  // The file at `location` is gone when this returns, so it moves now, also
  // for a task of an earlier launch that no job waits for.
  func urlSession(
    _ session: URLSession,
    downloadTask: URLSessionDownloadTask,
    didFinishDownloadingTo location: URL
  ) {
    guard let description = Self.describe(downloadTask) else { return }
    let status = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 0
    guard (200..<300).contains(status) else {
      refused[downloadTask.taskIdentifier] = "status \(status)"
      return
    }
    let manager = FileManager.default
    do {
      try manager.createDirectory(
        at: description.destination.deletingLastPathComponent(),
        withIntermediateDirectories: true
      )
      if manager.fileExists(atPath: description.destination.path) {
        try manager.removeItem(at: description.destination)
      }
      try manager.moveItem(at: location, to: description.destination)
    } catch {
      refused[downloadTask.taskIdentifier] = "storage: \(error.localizedDescription)"
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    let failure = refused.removeValue(forKey: task.taskIdentifier)
    guard let description = Self.describe(task),
          let job = jobs[description.id],
          let item = job.items[task.taskIdentifier] else { return }
    if let error {
      finish(job, failure: "network: \(error.localizedDescription)")
      return
    }
    if let failure {
      finish(job, failure: failure)
      return
    }
    item.done = true
    item.written = max(item.written, Double(task.countOfBytesReceived))
    if job.items.values.allSatisfy(\.done) {
      report(job, force: true)
      finish(job, failure: nil)
    }
  }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    let done = eventsDone
    eventsDone = nil
    DispatchQueue.main.async {
      done?()
    }
  }
}
