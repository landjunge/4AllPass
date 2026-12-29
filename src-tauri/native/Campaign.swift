import AVKit
import Compression
import CryptoKit
import Foundation
import JavaScriptCore
import SwiftUI

struct Campaign: Decodable {
  struct Layer: Decodable {
    let typ: String
    let medium, text: String?
    let start, end, fadeIn, fadeOut: Int
  }
  struct Manifest: Decodable {
    let bytes: Int
    let sha256: String
  }
  let kampagne, version: String
  let dauer_ms: Int
  let wiederholen: Bool
  let ebenen: [Layer?]
  let medien: [String: Manifest]
}
final class Package {
  enum Invalid: Error { case archive }
  struct Member: Decodable {
    let name: String
    let offset, length, method, size, crc: Int
  }
  let project: Campaign
  let urls: [String: URL]
  let temp: URL
  deinit { try? FileManager.default.removeItem(at: temp) }
  init(url: URL, side: String) throws {
    let invalid = Invalid.archive
    guard url.isFileURL, let length = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize,
      (22...41 * 1024 * 1024).contains(length), let js = JSContext()
    else { throw invalid }
    let decoder: @convention(block) ([UInt8]) -> String? = { String(bytes: $0, encoding: .utf8) }
    js.setObject(decoder, forKeyedSubscript: "decodeName" as NSString)
    js.evaluateScript(String(decoding: Embedded.Campaign, as: UTF8.self))
    guard js.exception == nil, let module = js.objectForKeyedSubscript("Campaign") else {
      throw invalid
    }
    func buffer(_ bytes: Data) throws -> JSValue {
      let storage = (bytes as NSData)
      let handle = Unmanaged.passRetained(storage)
      guard
        let ptr = JSObjectMakeArrayBufferWithBytesNoCopy(
          js.jsGlobalContextRef, UnsafeMutableRawPointer(mutating: storage.bytes), storage.length,
          { _, p in
            if let p { Unmanaged<NSData>.fromOpaque(p).release() }
          }, handle.toOpaque(), nil), let value = JSValue(jsValueRef: ptr, in: js)
      else { throw invalid }
      return value
    }
    let file = try Data(contentsOf: url)
    guard file.count == length,
      let raw = module.invokeMethod("directory", withArguments: [try buffer(file)])?.toString()
    else { throw invalid }
    let members = try JSONDecoder().decode([Member].self, from: Data(raw.utf8))
    func unpack(_ item: Member, _ limit: Int, _ path: String) throws -> Data {
      guard item.size > 0, item.size <= limit, item.offset >= 0,
        item.offset + item.length <= length, item.length > 0
      else { throw invalid }
      let source = file.subdata(in: item.offset..<(item.offset + item.length))
      var data = source
      if item.method == 8 {
        data = Data(count: item.size + 1)
        let count = data.withUnsafeMutableBytes { (dest: UnsafeMutableRawBufferPointer) in
          source.withUnsafeBytes { (src: UnsafeRawBufferPointer) in
            compression_decode_buffer(
              dest.bindMemory(to: UInt8.self).baseAddress!, dest.count,
              src.bindMemory(to: UInt8.self).baseAddress!, src.count, nil, COMPRESSION_ZLIB)
          }
        }
        guard count == item.size else { throw invalid }
        data.count = count
      }
      guard data.count == item.size,
        module.invokeMethod("check", withArguments: [try buffer(data), item.crc, path])?.toBool()
          == true
      else { throw invalid }
      return data
    }
    let projects = members.filter {
      $0.name.split(separator: "/").count <= 2
        && $0.name.split(separator: "/").last == "projekt.json"
    }
    guard projects.count == 1, let item = projects.first,
      let source = String(data: try unpack(item, 65536, ""), encoding: .utf8),
      let validated = module.invokeMethod("project", withArguments: [source, side])?.toString(),
      js.exception == nil
    else { throw invalid }
    let manifest = try JSONDecoder().decode(Campaign.self, from: Data(validated.utf8))
    guard members.count == manifest.medien.count + 1 else { throw invalid }
    let prefix = String(item.name.dropLast("projekt.json".count))
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(
      at: folder, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    var map = [String: URL]()
    do {
      for (path, meta) in manifest.medien {
        guard let item = members.first(where: { $0.name == prefix + path }) else { throw invalid }
        let bytes = try unpack(item, meta.bytes, path)
        guard bytes.count == meta.bytes,
          SHA256.hash(data: bytes).map({ String(format: "%02x", $0) }).joined() == meta.sha256
        else { throw invalid }
        let dst = folder.appendingPathComponent(
          UUID().uuidString + (path.hasSuffix(".mp4") ? ".mp4" : ".png"))
        try bytes.write(to: dst, options: .withoutOverwriting)
        map[path] = dst
      }
    } catch {
      try? FileManager.default.removeItem(at: folder)
      throw error
    }
    temp = folder
    project = manifest
    urls = map
  }
}

struct CampaignPlayer: View {
  let pack: Package
  @State private var offset = 0
  @State private var playing = false
  @State private var muted = true
  var body: some View {
    VStack {
      Text(pack.project.kampagne).bold()
      ZStack {
        Color.black
        ForEach(0..<3) { i in
          if let l = pack.project.ebenen[i], offset >= l.start, offset < l.end {
            Group {
              if let text = l.text, l.typ == "text" {
                Text(verbatim: text).padding(5)
              } else if let path = l.medium, let url = pack.urls[path] {
                if l.typ == "bild", let img = NSImage(contentsOf: url) {
                  Image(nsImage: img).resizable().scaledToFit()
                } else if l.typ == "video" {
                  LocalVideo(url: url, position: offset - l.start, playing: playing, muted: muted)
                }
              }
            }.opacity(
              min(
                1, l.fadeIn == 0 ? 1 : Double(offset - l.start) / Double(l.fadeIn),
                l.fadeOut == 0 ? 1 : Double(l.end - offset) / Double(l.fadeOut)))
          }
        }
      }.frame(width: 242, height: 242).clipped()
      HStack {
        Button(playing ? "Pause" : "Play") {
          if offset >= pack.project.dauer_ms { offset = 0 }
          playing.toggle()
        }
        Button {
          muted.toggle()
        } label: {
          Image(systemName: muted ? "speaker.slash" : "speaker.wave.2")
        }
      }
    }.task(id: playing) {
      guard playing else { return }
      while !Task.isCancelled && playing {
        do { try await Task.sleep(nanoseconds: 50_000_000) } catch { return }
        offset += 50
        if offset >= pack.project.dauer_ms {
          if pack.project.wiederholen { offset = 0 } else { playing = false }
        }
      }
    }
  }
}
final class VideoClock {
  private var last = 0
  func rewound(to position: Int) -> Bool {
    defer { last = position }
    return position < last
  }
}
private struct LocalVideo: NSViewRepresentable {
  let url: URL
  let position: Int
  let playing, muted: Bool
  func makeCoordinator() -> VideoClock { VideoClock() }
  func makeNSView(context: Context) -> AVPlayerView {
    let view = AVPlayerView()
    view.controlsStyle = .none
    view.player = AVPlayer(url: url)
    return view
  }
  func updateNSView(_ view: AVPlayerView, context: Context) {
    if context.coordinator.rewound(to: position) {
      view.player?.seek(to: CMTime(value: Int64(position), timescale: 1000),
                        toleranceBefore: .zero, toleranceAfter: .zero)
    }
    view.player?.isMuted = muted
    if playing { view.player?.play() } else { view.player?.pause() }
  }
  static func dismantleNSView(_ view: AVPlayerView, coordinator: VideoClock) {
    view.player?.pause()
    view.player = nil
  }
}
