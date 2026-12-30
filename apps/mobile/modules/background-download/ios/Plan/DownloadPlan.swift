import Foundation

/// A task the URLSession still has, with the job, the file and the limit it was started for.
struct SessionTask {
  let id: Int
  let job: String
  let destination: String
  let cellular: Bool
  let state: URLSessionTask.State
}

/// What a download does with the files asked for and the tasks already there.
struct DownloadPlan: Equatable {
  /// Tasks that go on, each with the index of its file in the list asked for.
  var keep: [Int: Int] = [:]
  /// Indexes of the files that need a new task.
  var start: [Int] = []
  /// Tasks left from an earlier launch for files no longer asked for, or with another limit.
  var cancel: Set<Int> = []
}

/// `cellular` is whether mobile data may be used; a task's own limit cannot be changed once it runs.
func planDownload(job: String, destinations: [String], cellular: Bool, tasks: [SessionTask]) -> DownloadPlan {
  var plan = DownloadPlan()
  var running: [String: Int] = [:]
  for task in tasks where task.job == job && (task.state == .running || task.state == .suspended) {
    if task.cellular == cellular {
      running[task.destination] = task.id
    } else {
      plan.cancel.insert(task.id)
    }
  }
  for (index, destination) in destinations.enumerated() {
    if let task = running.removeValue(forKey: destination) {
      plan.keep[task] = index
    } else {
      plan.start.append(index)
    }
  }
  plan.cancel.formUnion(running.values)
  return plan
}

/// Whether `path`, with `..` and links resolved as the file system does, is inside `folder`.
func isInside(_ path: String, folder: String) -> Bool {
  resolved(path).hasPrefix(resolved(folder) + "/")
}

private func resolved(_ path: String) -> String {
  (path as NSString).pathComponents.reduce("/") { parent, part in
    if part == ".." {
      return (parent as NSString).deletingLastPathComponent
    }
    return (((parent as NSString).appendingPathComponent(part)) as NSString).resolvingSymlinksInPath
  }
}
