import Foundation
import SQLite3

@main struct ProfileTests {
  static func main() throws {
    let origin = "https://vault.example.org"
    precondition(Endpoint.destination(origin + "/api/v1/vaults", origin) != nil)
    precondition(Endpoint.destination("https://storage.example.org/api/v1/vaults", origin) == nil)
    precondition(!Endpoint.allowed("http://vault.example.org"))
    precondition(!Endpoint.allowed(origin + "/a"))
    precondition(!Endpoint.allowed("https://name@vault.example.org"))
    print("PASS account route binding")
    let fm = FileManager.default
    let home = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
      .resolvingSymlinksInPath()
    defer { try? fm.removeItem(at: home) }
    let statusDir = home.appendingPathComponent("Library/Application Support/de.netzwerkpunkt.fourallpass/Native")
    try fm.createDirectory(at: statusDir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let port = statusDir.appendingPathComponent("status-port")
    precondition(PrivateServerStatus.origin(home: home) == nil)
    for value in ["8788", "0", "99999", "1234/a", "18788"] {
      try Data(value.utf8).write(to: port)
      try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: port.path)
      precondition(PrivateServerStatus.origin(home: home) == (value == "18788" ? "http://127.0.0.1:18788" : nil))
    }
    try fm.setAttributes([.posixPermissions: 0o644], ofItemAtPath: port.path)
    precondition(PrivateServerStatus.origin(home: home) == nil)
    try fm.removeItem(at: port)
    print("PASS private status file isolation")
    let messages = [Profile.Invalid.entry, .legacy, .store].map { $0.guidance }
    precondition(Set(messages).count == 3 && messages.allSatisfy { $0.split(separator: "\n").count == 2 })
    let stray = home.appendingPathComponent("Library/WebKit/de.netzwerkpunkt.fourallpass/WebsiteData/Default/unknown")
    try fm.createDirectory(at: stray, withIntermediateDirectories: true)
    do {
      _ = try Profile(home: home)
      preconditionFailure("ambiguous profile accepted")
    } catch Profile.Invalid.legacy { print("PASS startup refused unmatched synthetic WebKit directory") }
    try fm.removeItem(at:stray)
    let site = home.appendingPathComponent(
      "Library/WebKit/de.netzwerkpunkt.fourallpass/WebsiteData/Default/a/b")
    let folder = site.appendingPathComponent("LocalStorage")
    try fm.createDirectory(at: folder, withIntermediateDirectories: true)
    try Profile.origin.write(to: site.appendingPathComponent("origin"))
    var db: OpaquePointer?
    let path = folder.appendingPathComponent("localstorage.sqlite3").path
    guard sqlite3_open(path, &db) == SQLITE_OK else { throw Profile.Invalid.store }
    func statement(_ sql: String) throws {
      guard sqlite3_exec(db, sql, nil, nil, nil) == SQLITE_OK else { throw Profile.Invalid.store }
    }
    try statement("PRAGMA journal_mode=WAL")
    try statement("CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB)")
    let fixtureRowName = "4allpass.pin.fixture"
    let pin = #"{"vaultId":"fixture","revision":2,"vaultKeyVersion":1}"#
    for (k, v) in [
      (fixtureRowName, pin), ("4allpass.deviceId", "dev_0123456789abcdef01234567"), ("4allpass.session:sidecar", "disabled"),
    ] {
      let hex = v.utf16.map { String(format: "%04x", $0.byteSwapped) }.joined()
      try statement("INSERT INTO ItemTable VALUES ('\(k)',x'\(hex)')")
    }
    for invalid in [[fixtureRowName: pin], ["4allpass.deviceId": "dev_bad"],
                    ["4allpass.storage-origin": "http://example.org"]] {
      do {
        try Profile.validateIdentity(invalid)
        preconditionFailure("Invalid legacy profile accepted")
      } catch Profile.Invalid.entry {}
    }
    let live = try Profile(home: home)
    precondition(live.store("4allpass.deviceId", "")?.contains("dev_0123456789abcdef01234567") == true)
    guard sqlite3_close(db) == SQLITE_OK else { throw Profile.Invalid.store }
    if fm.fileExists(atPath: path + "-shm") { try fm.removeItem(atPath: path + "-shm") }
    let original = try Data(contentsOf: URL(fileURLWithPath: path))
    precondition(!fm.fileExists(atPath: path + "-shm"))
    let profile = try Profile(home: home)
    precondition(profile.store("4allpass.deviceId", "")?.contains("dev_0123456789abcdef01234567") == true)
    precondition(profile.store("4allpass.session:sidecar", "") == "{}")
    func encode(_ r: Int) throws -> String {
      String(
        decoding: try JSONEncoder().encode([
          "value": pin.replacingOccurrences(of: "2", with: String(r))
        ]), as: UTF8.self)
    }
    let next = try encode(3)
    let old = try encode(2)
    precondition(profile.store(fixtureRowName, next) != nil)
    precondition(profile.store(fixtureRowName, old) == nil)
    let second = try Profile(home: home)
    precondition(second.store(fixtureRowName, "") == next)
    let after = try Data(contentsOf: URL(fileURLWithPath: path))
    precondition(original == after && !fm.fileExists(atPath: path + "-shm"))
    print("PASS live WAL and closed WebKit database without shared memory")
    let marker = "4allpass.cache.trash.fixture"
    precondition(second.store(marker, #"{"value":"123"}"#) != nil)
    let listed = second.store("4allpass.cache.trash-keys", "")!
    let keys = try JSONDecoder().decode([String].self, from: Data(listed.utf8))
    precondition(keys == [marker])
    precondition(second.store("4allpass.cache.trash-keys", "{}") == nil)
    precondition(second.store(marker, "{}") != nil)
    precondition(second.store("4allpass.cache.trash-keys", "") == "[]")
    let nativeFile=statusDir.appendingPathComponent("profile.json")
    let before=try Data(contentsOf:nativeFile)
    guard sqlite3_open(path, &db)==SQLITE_OK else { throw Profile.Invalid.store }
    let newer = pin.replacingOccurrences(of:"2",with:"4").utf16.map { String(format:"%04x",$0.byteSwapped) }.joined()
    try statement("UPDATE ItemTable SET value=x'\(newer)' WHERE key='4allpass.pin.fixture'")
    guard sqlite3_close(db)==SQLITE_OK else { throw Profile.Invalid.store }
    do {
      _ = try Profile(home:home)
      preconditionFailure("inconsistent legacy pin accepted")
    } catch Profile.Invalid.entry { print("PASS startup refused newer legacy pin") }
    let afterError=try Data(contentsOf:nativeFile)
    precondition(before == afterError)
    print("PASS native profile unchanged after refusal")
    print("PASS isolated SQLite pin and device migration, persisted revision, no session copied")
    print("PASS receipt listing contains only pending markers and rejects writes")
  }
}
