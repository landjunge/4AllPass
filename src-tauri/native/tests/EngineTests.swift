import SQLite3
import Foundation

private final class Fixture: NSObject, URLSessionTaskDelegate {
  static let shared = Fixture()
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) { completionHandler(nil) }
  func send(_ input: String) -> String {
    struct Request: Decodable {
      let method, path: String
      let headers: [String: String]
      let body: String?
    }
    struct Reply: Encodable {
      let status: Int
      let body: String
    }
    let r = try! JSONDecoder().decode(Request.self, from: Data(input.utf8))
    precondition(r.path.hasPrefix("/api/v1/"))
    if !r.path.hasPrefix("/api/v1/auth/") {
      precondition(!(r.body ?? "").contains("fixture-only"))
    }
    guard let port = UInt16(CommandLine.arguments[2]), port > 1023 else { return "{}" }
    var req = URLRequest(url: URL(string: "http://127.0.0.1:\(port)" + r.path)!)
    req.httpMethod = r.method
    req.allHTTPHeaderFields = r.headers
    req.setValue(String(repeating: "a", count: 64), forHTTPHeaderField: "X-4AP-Desktop")
    req.httpBody = r.body?.data(using: .utf8)
    let semaphore = DispatchSemaphore(value: 0)
    final class Box: @unchecked Sendable { var result = "{}" }
    let box = Box()
    let config = URLSessionConfiguration.ephemeral
    config.connectionProxyDictionary = [:]
    let client = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    client.dataTask(with: req) { data, resp, _ in
      defer { semaphore.signal() }
      guard let http = resp as? HTTPURLResponse, let data else { return }
      box.result = String(
        decoding: try! JSONEncoder().encode(
          Reply(status: http.statusCode, body: String(decoding: data, as: UTF8.self))),
        as: UTF8.self)
    }.resume()
    semaphore.wait()
    client.finishTasksAndInvalidate()
    return box.result
  }
}
@main struct EngineTests {
  static func main() {
    var step = "startup"
    do {
      var memory = [String: String]()
      var offline = false
      var damaged = 0
      var cancelOnRead: Engine.Permit?
      var sends = 0
      let engine = try Engine(
        script: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])),
        transport: { input in
          if offline { return #"{"error":{"code":"offline_network"}}"# }
          sends += 1
          let response = Fixture.shared.send(input)
          cancelOnRead?.invalidate()
          // Break only the latest synthetic wire snapshot, including the historic route.
          if damaged > 0, let data = response.data(using: .utf8),
             var reply = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
             let body = reply["body"] as? String,
             var wire = try? JSONSerialization.jsonObject(with: Data(body.utf8)) as? [String: Any],
             wire["revision"] as? Int == damaged {
            wire["envelopes"] = []
            reply["body"] = String(decoding: try! JSONSerialization.data(withJSONObject: wire), as: UTF8.self)
            return String(decoding: try! JSONSerialization.data(withJSONObject: reply), as: UTF8.self)
          }
          return response
        }
      ) { key, val in
        if key == "4allpass.cache.trash-keys" {
          guard val.isEmpty else { return nil }
          let keys = memory.keys.filter { $0.hasPrefix("4allpass.cache.trash.") }
          return (try? JSONEncoder().encode(keys)).map { String(decoding: $0, as: UTF8.self) }
        }
        if !val.isEmpty { memory[key] = val == "{}" ? nil : val }
        return memory[key] ?? "{}"
      }
      typealias Dict = [String: Any]
      @discardableResult func run(_ op: String, _ args: [String: String] = [:]) throws -> Dict {
        step = op
        let reply = try engine.call(op, args)
        print("PASS", op)
        fflush(stdout)
        return try JSONSerialization.jsonObject(with: reply) as! Dict
      }
      func rejected(_ op: String, _ args: [String: String] = [:]) throws {
        do {
          try run(op, args)
          fatalError("unexpected success")
        } catch Engine.Failure.rejected { print("PASS refused", op) }
      }
      let account = ["email": "native@example.org", "password": UUID().uuidString + "!7a"]
      let master = "fixture-only-" + UUID().uuidString
      try run("health")
      try run("localSession")
      let local = try run("create", ["master": master])["selected"] as! String
      try run("ack")
      let demo = try run("demo")
      let again = try run("demo")
      precondition((again["rows"] as! [Dict]).count == 1 && demo["revision"] as! Int == again["revision"] as! Int)
      try run("logout")
      let existing = try run("localSession")
      precondition(existing["ids"] as! [String] == [local] && existing["open"] as? Bool == false)
      let credentials = ["id": local, "master": master]
      try rejected("unlock", ["id":local,"master":"wrong"])
      try run("unlock", credentials)
      let later = try run("save", ["title":"Later","kind":"web","password":"fixture-only"])
      try run("lock")
      try rejected("findHead", credentials)
      damaged = later["revision"] as! Int
      try rejected("unlock", credentials)
      try rejected("findHead", ["id":local,"master":"wrong"])
      let preview = try run("findHead", credentials)
      precondition(preview["candidate"] as? Int == damaged - 1 && preview["count"] as? Int == 1)
      precondition(preview["open"] as? Bool == false && (preview["rows"] as! [Dict]).isEmpty)
      var choice = credentials
      choice["candidate"] = String(damaged - 1)
      choice["broken"] = String(damaged)
      try rejected("restoreHead", credentials)
      try rejected("restoreHead", choice)
      try run("findHead", credentials)
      let interrupted = Engine.Permit()
      cancelOnRead = interrupted
      let beforeLock = sends
      do {
        _ = try engine.call("restoreHead", choice, permit: interrupted)
        fatalError("accepted cancelled restore")
      } catch Engine.Failure.rejected(499) {}
      precondition(sends == beforeLock + 1)
      cancelOnRead = nil
      print("PASS lock during native restore blocks all following dispatches")
      try run("findHead", credentials)
      let repaired = try run("restoreHead", choice)
      precondition(repaired["revision"] as? Int == damaged + 1 && (repaired["rows"] as! [Dict]).count == 1)
      damaged = 0
      try run("lock")
      try run("unlock", credentials)
      try run("logout")
      print("PASS existing local account, demo, confirmed forward recovery and reopen")
      try run("register", account)
      try run("logout")
      try run("login", account)
      let checked = try run("health")
      precondition(checked["connection"] as? String == "signedIn")
      try rejected("create", ["master": account["password"]!])
      let made = try run("create", ["master": master])
      let id = made["selected"] as! String
      func checkSelection() throws {
        let stored = memory["4allpass.active-vault"]!
        let selection = try JSONDecoder().decode([String: String].self, from: Data(stored.utf8))
        precondition(UUID(uuidString: id) != nil && selection == ["value": id.lowercased()])
        precondition(memory["4allpass.last-email"] == nil)
      }
      try checkSelection()
      let key = made["kit"] as! String
      try rejected("generate")
      try run("ack")
      let verified = try run("health")
      precondition(verified["connection"] as? String == "current")
      let row = ["title": "Test 🔐", "kind": "web", "password": "fixture-only-secret"]
      let saved = try run("save", row)
      let entry = (saved["rows"] as! [Dict])[0]
      precondition(entry["password"] == nil)
      let target = ["id": entry["id"] as! String]
      try run("favorite", target)
      try rejected("trash", target)
      let trashHead = try run("trash", target.merging(["accountPassword":account["password"]!]) { _,new in new })
      precondition(memory["4allpass.cache.live." + id] == nil)
      try rejected("edit", target)
      try run("restore", target)
      let oldTrash = ["revision":String(trashHead["revision"] as! Int)]
      try run("inspectRevision", oldTrash)
      let repairedRows = try run("historic", oldTrash)["rows"] as! [Dict]
      precondition(repairedRows.count == 1 && repairedRows[0]["deleted"] as? Bool == false)
      try run("edit", target)
      try run("lock")
      try rejected("edit", target)
      try rejected("unlock", ["id": id, "master": "wrong-credential"])
      try run("unlock", ["id": id, "master": master])
      try checkSelection()
      let draft = try run("edit", target)["draft"] as! [String: String]
      precondition(draft["password"] == row["password"] && draft["title"] == row["title"])
      try run("lock")
      // Exercise a new JS context with only WebKit's persistent, non-session fields.
      let home = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        .resolvingSymlinksInPath()
      defer { try? FileManager.default.removeItem(at: home) }
      let site = home.appendingPathComponent(
        "Library/WebKit/de.netzwerkpunkt.fourallpass/WebsiteData/Default/a/b")
      let folder = site.appendingPathComponent("LocalStorage")
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try Profile.origin.write(to: site.appendingPathComponent("origin"))
      let dbURL = folder.appendingPathComponent("localstorage.sqlite3")
      var db: OpaquePointer?
      guard sqlite3_open(dbURL.path, &db) == SQLITE_OK else { throw Profile.Invalid.store }
      do {
        defer { sqlite3_close(db) }
        guard sqlite3_exec(db, "CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB)", nil, nil, nil)
          == SQLITE_OK else { throw Profile.Invalid.store }
        for (name, raw) in memory where name.hasPrefix("4allpass.pin.")
          || name == "4allpass.deviceId" || name == "4allpass.active-vault" {
          guard let value = try JSONDecoder().decode([String: String].self, from: Data(raw.utf8))["value"]
          else { throw Profile.Invalid.entry }
          let hex = value.utf16.map { String(format: "%04x", $0.byteSwapped) }.joined()
          let sql = "INSERT INTO ItemTable VALUES ('\(name.replacingOccurrences(of: "'", with: "''"))',x'\(hex)')"
          guard sqlite3_exec(db, sql, nil, nil, nil) == SQLITE_OK else { throw Profile.Invalid.store }
        }
      }
      let original = try Data(contentsOf: dbURL)
      let imported = try Profile(home: home)
      precondition(imported.store("4allpass.pin." + id, "")?.contains(id) == true)
      let restarted = try Profile(home: home)
      let fresh = try Engine(
        script: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])),
        transport: Fixture.shared.send, storage: restarted.store)
      _ = try fresh.call("login", account)
      _ = try fresh.call("unlock", ["id": id, "master": master])
      let recovered = try JSONSerialization.jsonObject(with: fresh.call("edit", target)) as! Dict
      precondition((recovered["draft"] as? [String: String])?["password"] == row["password"])
      _ = try fresh.call("lock", [:])
      let persisted = try Data(contentsOf: home.appendingPathComponent(
        "Library/Application Support/de.netzwerkpunkt.fourallpass/Native/profile.json"))
      for secret in [master, account["password"]!, row["password"]!] {
        precondition(persisted.range(of: Data(secret.utf8)) == nil)
      }
      let unchanged = try Data(contentsOf: dbURL)
      precondition(unchanged == original)
      print("PASS migration, restart, sign-in, unlock and protected item read")
      offline = true
      try run("unlock", ["id": id, "master": master])
      offline = false
      try run("devices")
      try run("history")
      let previous = String(saved["revision"] as! Int)
      try run("inspectRevision", ["revision": previous])
      try run("historic", ["revision": previous])
      let secondSave = try run("save", ["kind":"web","title":"Discard","password":"fixture-remove"])
      let drop = (secondSave["rows"] as! [Dict]).first { $0["title"] as? String == "Discard" }!["id"] as! String
      let both = String(secondSave["revision"] as! Int)
      let oldFile = try run("backup")["file"] as! String
      try run("trash", ["id":drop,"accountPassword":account["password"]!])
      try rejected("purge", ["id":drop])
      try run("purge", ["id":drop,"accountPassword":account["password"]!])
      let past = try run("inspectRevision", ["revision":both])["past"] as! [Dict]
      precondition(past.count == 1 && past[0]["id"] as? String == target["id"])
      try rejected("restoreItem", ["revision":both, "id":drop])
      let permitted = try run("copyBackup", ["file":oldFile,"key":key,"method":"recovery"])["preview"] as! [Dict]
      precondition(permitted.count == 1 && permitted[0]["id"] as? String == target["id"])
      try run("cancel")
      try run("inspectRevision", ["revision":both])
      try run("historic", ["revision":both])
      try run("edit", target)
      try run("totp", ["secret": "JBSWY3DPEHPK3PXP"])
      let share = try run("share", target)
      try run("preview", ["file": share["file"] as! String, "key": share["shareKey"] as! String])
      try run("cancel")
      let sample =
        #"{"rows":[{"title":"Test","username":"fixture","password":"fixture-only","url":"https://example.org","source":"fixture"}],"skipped":3}"#
      let browser = try run("browser-preview", ["file": sample])
      precondition((browser["preview"] as? [Dict])?.count == 1 && browser["skipped"] as? Int == 3)
      let unknown = try run("browser-preview", ["file": #"{"rows":[],"skipped":null}"#])
      precondition(unknown["incomplete"] as? Bool == true)
      try rejected("browser-preview", ["file": #"{"rows":[],"skipped":-1}"#])
      try run("cancel")
      func browserImport(_ file: String) throws -> [Dict] {
        let preview = try run("browser-preview", ["file": file])["preview"] as! [Dict]
        let picks = try JSONEncoder().encode(preview.map { $0["id"] as! String })
        return try run("import", ["selected":String(decoding:picks, as:UTF8.self)])["rows"] as! [Dict]
      }
      let first = try browserImport(sample)
      let second = try browserImport(sample)
      let conflict = sample.replacingOccurrences(of:"fixture-only",with:"fixture-only-new")
      let conflictPreview = try run("browser-preview", ["file":conflict])["preview"] as! [Dict]
      let conflictIDs = try JSONEncoder().encode(conflictPreview.map { $0["id"] as! String })
      try rejected("import", ["selected":String(decoding:conflictIDs,as:UTF8.self)])
      try run("cancel")
      let importedID = first.first { $0["title"] as? String == "Test" }!["id"] as! String
      precondition(first.count == second.count && second.contains { $0["id"] as? String == importedID })
      let updated = try run("edit", ["id":importedID])["draft"] as! [String:String]
      precondition(updated["password"] == "fixture-only")
      let review = try run(
        "preview",
        ["file": "name,url,username,password\nExample,https://example.org,user,fixture-only-value"])
      let selected = (review["preview"] as! [Dict]).compactMap { $0["id"] as? String }
      try run(
        "import", ["selected": String(decoding: try JSONEncoder().encode(selected), as: UTF8.self)])
      precondition(selected.count == 1)
      let pack = try run("backup")["file"] as! String
      precondition(!pack.contains("fixture-only"))
      try run("restoreBackup", ["file": pack])
      try run("copyBackup", ["file":pack,"key":key,"method":"recovery"])
      try run("cancel")
      try rejected("copyBackup", ["file":pack,"key":"wrong","method":"recovery"])
      try run("lock")
      try run("recover", ["id": id, "key": key, "master": master + "2"])
      try run("lock")
      try run("unlock", ["id": id, "master": master + "2"])
      try run("logout")
      try run("localSession")
      try run("unlock", credentials)
      let liveRows = try run("save", ["kind":"web","title":"Delete fixture","password":"fixture-only"])["rows"] as! [Dict]
      let remove = liveRows.first { $0["title"] as? String == "Delete fixture" }!["id"] as! String
      try run("trash", ["id":remove])
      let kept = try run("purge", ["id":remove])["rows"] as! [Dict]
      precondition(kept.count == liveRows.count-1)
      try rejected("edit", ["id":remove])
      let timed = try run("save", ["kind":"web","title":"Timed fixture","password":"fixture-only"])
      let timedId = (timed["rows"] as! [Dict]).first { $0["title"] as? String == "Timed fixture" }!["id"] as! String
      let scheduled = try run("trash", ["id":timedId])
      try run("lock")
      let marker = URL(fileURLWithPath: ProcessInfo.processInfo.environment["AP4_TEST_MARKER"]!)
      try Data().write(to: marker, options: .withoutOverwriting)
      let done = marker.appendingPathExtension("done")
      let limit = Date().addingTimeInterval(60)
      while !FileManager.default.fileExists(atPath: done.path) {
        precondition(Date() < limit)
        Thread.sleep(forTimeInterval: 0.25)
      }
      let resumed = try run("unlock", credentials)
      let surviving = Set(kept.map { $0["id"] as! String })
      precondition(Set((resumed["rows"] as! [Dict]).map { $0["id"] as! String }) == surviving)
      for revision in [timed,scheduled] {
        let past = try run("inspectRevision", ["revision":String(revision["revision"] as! Int)])["past"] as! [Dict]
        precondition(Set(past.map { $0["id"] as! String }) == surviving)
      }
      print("PASS locked automatic purge, database history and surviving sealed revisions")
      try run("lock")
      let moved = try run("moveVault", ["id":local])["bin"] as! [Dict]
      try rejected("unlock", credentials)
      let ticket = moved[0]["ticket"] as! String
      precondition(memory.keys.filter { $0.hasPrefix("4allpass.cache.trash.") }.count == 1)
      let restored = try run("restoreVault", ["id":local,"ticket":ticket])
      precondition(restored["cleanupPending"] as? Bool == false)
      precondition(!memory.keys.contains { $0.hasPrefix("4allpass.cache.trash.") })
      try run("unlock", credentials)
      try run("lock")
      let reTrashed = try run("moveVault", ["id":local])["bin"] as! [Dict]
      try rejected("purgeVault", ["id":local,"ticket":ticket])
      let empty = try run("purgeVault", ["id":local,"ticket":reTrashed[0]["ticket"] as! String])
      precondition((empty["bin"] as! [Dict]).isEmpty)
      precondition(empty["cleanupPending"] as? Bool == false)
      precondition(!memory.keys.contains { $0.hasPrefix("4allpass.cache.trash.") })
      try run("logout")
      precondition(!memory.values.contains { $0.contains("fixture-only") })
      print("PASS native engine roundtrip")
    } catch {
      print("FAIL", step, error is Engine.Failure ? String(describing: error) : "invalid")
      exit(1)
    }
  }
}
