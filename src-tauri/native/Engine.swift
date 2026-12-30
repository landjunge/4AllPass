import CryptoKit
import Foundation
import JavaScriptCore
import Security

// Owned by one serial queue. Input is always passed as data, never evaluated.
final class Engine {
  typealias Transport = (String) -> String
  typealias Storage = (String, String) -> String?
  enum Failure: Error {
    case startup, invalidReply
    case rejected(Int)
  }
  // UI lock invalidates the permit synchronously, even while the JS queue
  // is blocked on a previous read. Never hold the mutex during network I/O.
  final class Permit: @unchecked Sendable {
    private let mutex = NSLock()
    private var allowed = true
    func invalidate() {
      mutex.lock()
      allowed = false
      mutex.unlock()
    }
    var valid: Bool {
      mutex.lock()
      defer { mutex.unlock() }
      return allowed
    }
  }
  private final class DispatchContext { var permit: Permit? }
  private let dispatch = DispatchContext()
  private let context: JSContext
  private let perform: JSValue
  init(
    script: Data, transport: @escaping Transport, storage: @escaping Storage,
    remote: @escaping (String) -> String? = { _ in nil }
  ) throws {
    guard let js = JSContext() else { throw Failure.startup }
    context = js
    // A volatile, per-session comparison tag replaces the long-lived JS
    // account password. It never authenticates, derives or wraps a vault key.
    var comparison: (SymmetricKey, HMAC<SHA256>.MAC)?
    let remember: @convention(block) (String) -> Void = { password in
      comparison = nil
      guard !password.isEmpty else { return }
      let key = SymmetricKey(size: .bits256)
      comparison = (key, HMAC<SHA256>.authenticationCode(for: Data(password.utf8), using: key))
    }
    let matches: @convention(block) (String) -> Bool = { candidate in
      guard let (key, tag) = comparison else { return false }
      return HMAC<SHA256>.isValidAuthenticationCode(tag, authenticating: Data(candidate.utf8), using: key)
    }
    js.setObject(remember, forKeyedSubscript: "rememberAccount" as NSString)
    js.setObject(matches, forKeyedSubscript: "sameAccount" as NSString)
    let random: @convention(block) (Int) -> [UInt8]? = { count in
      guard (1...65536).contains(count) else { return nil }
      var bytes = [UInt8](repeating: 0, count: count)
      guard SecRandomCopyBytes(kSecRandomDefault, count, &bytes) == errSecSuccess else {
        return nil
      }
      return bytes
    }
    let encode: @convention(block) (String) -> [UInt8] = { Array($0.utf8) }
    let decode: @convention(block) ([UInt8]) -> String? = { String(bytes: $0, encoding: .utf8) }
    let store: @convention(block) (String, String) -> String? = storage
    let call: @convention(block) (String) -> String = { [dispatch] input in
      guard dispatch.permit?.valid != false else { return #"{"error":{"code":"cancelled"}}"# }
      return transport(input)
    }
    let parse: @convention(block) (String) -> String? = { raw in
      guard !raw.contains("\\"), let parts = URLComponents(string: raw),
        let scheme = parts.scheme?.lowercased(), let host = parts.host?.lowercased(), !host.isEmpty
      else { return nil }
      var root = URLComponents()
      root.scheme = scheme
      root.host = host
      if !((scheme == "https" && parts.port == 443) || (scheme == "http" && parts.port == 80)) {
        root.port = parts.port
      }
      guard let origin = root.string else { return nil }
      let values = [
        "hostname": host, "origin": origin, "protocol": scheme + ":",
        "pathname": parts.path.isEmpty ? "/" : parts.path, "username": parts.user ?? "",
        "password": parts.password ?? "",
      ]
      guard let buffer = try? JSONEncoder().encode(values) else { return nil }
      return String(decoding: buffer, as: UTF8.self)
    }
    let sign: @convention(block) ([UInt8], [UInt8]) -> [UInt8]? = { key, counter in
      guard !key.isEmpty, counter.count == 8 else { return nil }
      return Array(
        HMAC<Insecure.SHA1>.authenticationCode(for: counter, using: SymmetricKey(data: key)))
    }
    js.setObject(sign, forKeyedSubscript: "nativeTOTP" as NSString)
    js.setObject(parse, forKeyedSubscript: "nativeURL" as NSString)
    let external: @convention(block) (String) -> String? = remote
    js.setObject(external, forKeyedSubscript: "nativeRemote" as NSString)
    js.setObject(random, forKeyedSubscript: "randomBytesNative" as NSString)
    js.setObject(encode, forKeyedSubscript: "encodeUTF8" as NSString)
    js.setObject(decode, forKeyedSubscript: "decodeUTF8" as NSString)
    js.setObject(store, forKeyedSubscript: "nativeStore" as NSString)
    js.setObject(call, forKeyedSubscript: "nativeCall" as NSString)
    js.evaluateScript(String(decoding: script, as: UTF8.self))
    guard js.exception == nil,
      let fn = js.objectForKeyedSubscript("VaultService")?.objectForKeyedSubscript("perform"),
      !fn.isUndefined
    else { throw Failure.startup }
    perform = fn
  }
  func call(_ op: String, _ payload: [String: String] = [:], permit: Permit? = nil) throws -> Data {
    guard permit?.valid != false else { throw Failure.rejected(499) }
    dispatch.permit = permit
    defer { dispatch.permit = nil }
    let input = try JSONEncoder().encode(payload)
    var output: Data?
    let finish: @convention(block) (String) -> Void = { output = Data($0.utf8) }
    context.exception = nil
    perform.call(withArguments: [op, String(decoding: input, as: UTF8.self), finish])
    guard permit?.valid != false else { throw Failure.rejected(499) }
    guard context.exception == nil, let reply = output else { throw Failure.invalidReply }
    if let status = try JSONDecoder().decode(Status.self, from: reply).error {
      throw Failure.rejected(status)
    }
    return reply
  }
  private struct Status: Decodable { let error: Int? }
}
