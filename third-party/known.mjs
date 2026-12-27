const github = (license, repository) => ({
  license,
  url: `https://github.com/${repository}`,
});

/**
 * Software whose own package names no licence, or a wrong one: React Native's
 * pods call everything MIT. Read from the projects themselves; the text is in
 * `<name>.txt` beside this file. A package that has neither its own metadata nor
 * an entry here stops `pnpm third-party`.
 */
export const known = {
  // Inside React Native, on both platforms.
  boost: github("BSL-1.0", "boostorg/boost"),
  DoubleConversion: github("BSD-3-Clause", "google/double-conversion"),
  fast_float: github("MIT", "fastfloat/fast_float"),
  fmt: github("MIT", "fmtlib/fmt"),
  glog: github("BSD-3-Clause", "google/glog"),
  "RCT-Folly": github("Apache-2.0", "facebook/folly"),
  SocketRocket: github("BSD-3-Clause", "facebookincubator/SocketRocket"),

  "hermes-engine": github("MIT", "facebook/hermes"),

  // Frameworks inside Expo's modules for iOS.
  libavif: github("BSD-2-Clause AND Apache-2.0", "AOMediaCodec/libavif"),
  libdav1d: github("BSD-2-Clause", "videolan/dav1d"),
  libwebp: github("BSD-3-Clause", "webmproject/libwebp"),
  SDWebImage: github("MIT", "SDWebImage/SDWebImage"),
  SDWebImageAVIFCoder: github("MIT", "SDWebImage/SDWebImageAVIFCoder"),
  SDWebImageSVGCoder: github("MIT", "SDWebImage/SDWebImageSVGCoder"),
  SDWebImageWebPCoder: github("MIT", "SDWebImage/SDWebImageWebPCoder"),
  ZXingObjC: github("Apache-2.0", "zxingify/zxingify-objc"),

  // Readium's pods are not on cocoapods.org.
  ReadiumFuzi: github("MIT", "readium/Fuzi"),
  ReadiumInternal: github("BSD-3-Clause", "readium/swift-toolkit"),
  ReadiumNavigator: github("BSD-3-Clause", "readium/swift-toolkit"),
  ReadiumShared: github("BSD-3-Clause", "readium/swift-toolkit"),
  ReadiumStreamer: github("BSD-3-Clause", "readium/swift-toolkit"),
  ReadiumZIPFoundation: github("MIT", "readium/ZIPFoundation"),

  // Its licence is no SPDX one. It asks for a credit in the documentation,
  // which this list is; AGPL-3.0 allows such a term (section 7b).
  CryptoSwift: github("Zlib with acknowledgement", "krzyzanowskim/CryptoSwift"),

  // Its POM only says "Other".
  "com.github.marain87:PdfiumAndroid": {
    ...github("Apache-2.0 AND BSD-3-Clause", "marain87/PdfiumAndroid"),
    file: "PdfiumAndroid",
  },
  // Its POM only says "BSD License".
  "com.parse.bolts": github("BSD-3-Clause", "BoltsFramework/Bolts-Android"),

  // Packages without a licence file whose text has a known holder.
  "onnxruntime-web": github("MIT", "microsoft/onnxruntime"),
  "qrcode-generator": github("MIT", "kazuhikoarase/qrcode-generator"),

  SQLite: {
    license: "Public domain",
    url: "https://sqlite.org/copyright.html",
  },
  "Node.js": github("MIT", "nodejs/node"),
  "Alpine Linux": {
    license: "MIT, GPL-2.0 and others",
    url: "https://pkgs.alpinelinux.org/packages",
  },
};

/** What React Native has built in on both platforms. */
export const insideReactNative = [
  "boost",
  "DoubleConversion",
  "fast_float",
  "fmt",
  "glog",
  "RCT-Folly",
];

/** Licences that fit AGPL-3.0, so far as Hootshelf uses software under them. */
export const fitting = new Set([
  "0BSD",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSL-1.0",
  "ISC",
  "LGPL-3.0-or-later",
  "MIT",
  "MPL-2.0",
  "OFL-1.1",
  "Public domain",
  "Unlicense",
  "Zlib with acknowledgement",
]);

/**
 * Terms of Google's closed-source libraries in the Android app: the scanner,
 * tips and notifications. They do not fit AGPL-3.0, so the lists mark them.
 */
export const closedSource = new Set([
  "Android Software Development Kit License",
  "ML Kit Terms of Service",
  "Play Core Software Development Kit Terms of Service",
  "Play Integrity API Terms of Service",
]);
