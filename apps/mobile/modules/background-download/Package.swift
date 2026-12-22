// swift-tools-version: 5.9
import PackageDescription

// Only for `swift test`: the app builds the same file through ios/BackgroundDownload.podspec.
let package = Package(
  name: "BackgroundDownload",
  targets: [
    .target(name: "BackgroundDownload", path: "ios/Plan"),
    .testTarget(name: "BackgroundDownloadTests", dependencies: ["BackgroundDownload"], path: "ios-tests"),
  ]
)
