import Foundation

// Only an explicitly configured storage origin can receive account requests.
// A session cannot follow a redirect, reuse cookies or inherit URL credentials.
final class Endpoint: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  struct Request: Decodable {
    let url, method: String
    let headers: [String: String]
    let body: String?
  }
  struct Response: Encodable {
    let status: Int
    let body: String
  }
  private var data = Data()
  private let done = DispatchSemaphore(value: 0)
  private var status: Int?
  private var valid = false
  static func allowed(_ origin: String) -> Bool {
    guard let u = URLComponents(string: origin),
      let host = u.host, !host.isEmpty, u.user == nil, u.password == nil,
      u.path.isEmpty, u.query == nil, u.fragment == nil, u.url?.absoluteString == origin,
      !origin.contains("\\"), !origin.contains("%")
    else { return false }
    return u.scheme == "https"
      || (u.scheme == "http" && ["127.0.0.1", "localhost", "[::1]"].contains(host))
  }
  static func destination(_ raw: String, _ origin: String) -> URL? {
    guard allowed(origin), raw.hasPrefix(origin + "/api/v1/"), let url = URL(string: raw),
      !raw.contains("\\"), !raw.contains("#"), url.standardized.path.hasPrefix("/api/v1/"),
      !url.pathComponents.contains(".."), url.absoluteString == raw
    else { return nil }
    return url
  }
  func send(_ input: String, origin: String) -> String? {
    guard let req = try? JSONDecoder().decode(Request.self, from: Data(input.utf8)),
      let url = Self.destination(req.url, origin),
      ["GET", "POST", "PUT", "DELETE", "PATCH"].contains(req.method),
      req.headers.keys.allSatisfy({ ["Authorization", "Content-Type", "X-Device-Id"].contains($0) })
    else { return nil }
    let config = URLSessionConfiguration.ephemeral
    if URLComponents(string: origin)?.scheme == "http" {
      // Only loopback HTTP is allowed. Do not route a local tunnel through a proxy.
      config.connectionProxyDictionary = [:]
    }
    config.urlCredentialStorage = nil
    config.httpCookieStorage = nil
    config.urlCache = nil
    config.httpShouldSetCookies = false
    config.timeoutIntervalForResource = req.url == origin + "/api/v1/health" ? 5 : 30
    let session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    var request = URLRequest(url: url)
    request.httpMethod = req.method
    request.httpBody = req.body?.data(using: .utf8)
    request.allHTTPHeaderFields = req.headers
    session.dataTask(with: request).resume()
    guard done.wait(timeout: .now() + 32) == .success, valid, let status,
      let text = String(data: data, encoding: .utf8),
      let json = try? JSONEncoder().encode(Response(status: status, body: text))
    else { return nil }
    return String(decoding: json, as: UTF8.self)
  }
  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive chunk: Data) {
    guard data.count + chunk.count <= 48 * 1024 * 1024 else {
      dataTask.cancel()
      return
    }
    data.append(chunk)
  }
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) { completionHandler(nil) }
  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    status = (task.response as? HTTPURLResponse)?.statusCode
    valid = error == nil
    done.signal()
  }
}

/// Optional, device-local indicator. Never used as an account or storage route.
enum PrivateServerStatus {
  static func origin(home: URL) -> String? {
    let path = home.appendingPathComponent(
      "Library/Application Support/de.netzwerkpunkt.fourallpass/Native/status-port")
    guard path.resolvingSymlinksInPath().path == path.path,
      let a = try? FileManager.default.attributesOfItem(atPath: path.path),
      a[.type] as? FileAttributeType == .typeRegular,
      a[.ownerAccountID] as? NSNumber == NSNumber(value: getuid()),
      a[.posixPermissions] as? NSNumber == 0o600,
      let size = a[.size] as? NSNumber, size.intValue <= 6,
      let raw = try? String(contentsOf: path, encoding: .utf8),
      let port = UInt16(raw.trimmingCharacters(in: .newlines)), port > 1023, port != 8788
    else { return nil }
    return "http://127.0.0.1:\(port)"
  }
  static func probe(_ origin: String) -> Bool {
    struct Wire: Decodable { let status: Int; let body: String }
    struct Health: Decodable { let status: String; let database: Bool; let redis: Bool }
    let input = #"{"url":"\#(origin)/api/v1/health","method":"GET","headers":{}}"#
    guard let raw = Endpoint().send(input, origin: origin),
      let wire = try? JSONDecoder().decode(Wire.self, from: Data(raw.utf8)), wire.status == 200,
      let health = try? JSONDecoder().decode(Health.self, from: Data(wire.body.utf8))
    else { return false }
    return health.database && health.redis && health.status == "ok"
  }
}
