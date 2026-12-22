import Foundation

/// A task the URLSession still has, with the job and the file it was started for.
struct SessionTask {
  let id: Int
  let job: String
  let destination: String
  let state: URLSessionTask.State
}

/// What a download does with the files asked for and the tasks already there.
struct DownloadPlan: Equatable {
  /// Tasks that go on, each with the index of its file in the list asked for.
  var keep: [Int: Int] = [:]
  /// Indexes of the files that need a new task.
  var start: [Int] = []
  /// Tasks left from an earlier launch for files no longer asked for.
  var cancel: Set<Int> = []
}

func planDownload(job: String, destinations: [String], tasks: [SessionTask]) -> DownloadPlan {
  var running: [String: Int] = [:]
  for task in tasks where task.job == job && (task.state == .running || task.state == .suspended) {
    running[task.destination] = task.id
  }
  var plan = DownloadPlan()
  for (index, destination) in destinations.enumerated() {
    if let task = running.removeValue(forKey: destination) {
      plan.keep[task] = index
    } else {
      plan.start.append(index)
    }
  }
  plan.cancel = Set(running.values)
  return plan
}
