import Foundation
import SQLite3

// Keep the first native profile distinct. Never open the legacy store for
// writing. A failed or ambiguous migration must not turn into a fresh pin set.
final class Profile {
  enum Invalid: Error {
    case store, legacy, entry

    var guidance: String {
      switch self {
      case .legacy:
        return "Das frühere WebKit-Profil ist unvollständig oder nicht eindeutig. Beide Profile erhalten und die Migration prüfen.\n"
          + "The previous WebKit profile is incomplete or ambiguous. Keep both profiles and review the migration."
      case .entry:
        return "Profil oder gespeicherter Versionsstand nicht bestätigt. Nichts zurücksetzen. Beide Profile vor einer Reparatur prüfen.\n"
          + "Profile or saved revision could not be verified. Do not reset. Check both profiles before repair."
      case .store:
        return "Profilspeicher nicht sicher zugänglich. Pfad und Zugriffsrechte prüfen. Profil nicht löschen.\n"
          + "Profile storage cannot be accessed safely. Check the path and permissions. Do not delete the profile."
      }
    }
  }
  private let file: URL
  private var values: [String: String]
  static let origin = Data(
    Array(repeating: Array("\u{05}\0\0\0\u{01}tauri\t\0\0\0\u{01}localhost\0".utf8), count: 2)
      .flatMap { $0 })
  init(home: URL) throws {
    let fm = FileManager.default
    let folder = home.appendingPathComponent(
      "Library/Application Support/de.netzwerkpunkt.fourallpass/Native", isDirectory: true)
    try fm.createDirectory(
      at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    guard try folder.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink == false else {
      throw Invalid.store
    }
    file = folder.appendingPathComponent("profile.json")
    let root = home.appendingPathComponent(
      "Library/WebKit/de.netzwerkpunkt.fourallpass/WebsiteData/Default")
    let legacy = try Self.readLegacy(root)
    if fm.fileExists(atPath: file.path) {
      guard try file.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink == false else {
        throw Invalid.store
      }
      values = try JSONDecoder().decode([String: String].self, from: Data(contentsOf: file))
      try Self.validateIdentity(values)
      for (key, value) in legacy where key.hasPrefix("4allpass.pin.") {
        guard let current = values[key], try Self.validPin(current, key: key, previous: value)
        else { throw Invalid.entry }
      }
    } else {
      values = legacy
      try save(legacy)
    }
    for (k, v) in values where k.hasPrefix("4allpass.pin.") {
      guard try Self.validPin(v, key: k, previous: nil) else { throw Invalid.entry }
    }
  }
  private struct Pin: Decodable {
    let vaultId: String
    let revision, vaultKeyVersion: Int
    let manifestDigest: String?
  }
  static func validPin(_ raw: String, key: String, previous: String?) throws -> Bool {
    func decode(_ s: String) throws -> Pin {
      let pin = try JSONDecoder().decode(Pin.self, from: Data(s.utf8))
      guard key == "4allpass.pin." + pin.vaultId, pin.revision >= 0, pin.vaultKeyVersion > 0 else {
        throw Invalid.entry
      }
      if let digest = pin.manifestDigest, Data(base64Encoded: digest)?.count != 32 {
        throw Invalid.entry
      }
      return pin
    }
    let pin = try decode(raw)
    guard let previous else { return true }
    let old = try decode(previous)
    return pin.vaultKeyVersion >= old.vaultKeyVersion
      && (pin.revision > old.revision
        || (pin.revision == old.revision && pin.vaultKeyVersion == old.vaultKeyVersion
          && (old.manifestDigest == nil || old.manifestDigest == pin.manifestDigest)))
  }
  private static func validDevice(_ id: String) -> Bool {
    id.utf8.count == 28 && id.range(of: "^dev_[0-9a-f]{24}$", options: .regularExpression) != nil
  }
  static func validateIdentity(_ data: [String: String]) throws {
    if let id = data["4allpass.deviceId"] {
      guard validDevice(id) else { throw Invalid.entry }
    } else if data.keys.contains(where: { $0.hasPrefix("4allpass.pin.") }) {
      throw Invalid.entry
    }
    if let origin = data["4allpass.storage-origin"], !Endpoint.allowed(origin) {
      throw Invalid.entry
    }
  }
  static func readLegacy(_ root: URL) throws -> [String: String] {
    let fm = FileManager.default
    guard fm.fileExists(atPath: root.path) else { return [:] }
    var found = false
    var result = [String: String]()
    func directories(_ url: URL) throws -> [URL] {
      try fm.contentsOfDirectory(at: url, includingPropertiesForKeys: [.isDirectoryKey]).filter {
        let attrs = try $0.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
        return attrs.isDirectory == true && attrs.isSymbolicLink != true
      }
    }
    for first in try directories(root) {
      for site in try directories(first) {
        let dbURL = site.appendingPathComponent("LocalStorage/localstorage.sqlite3")
        guard fm.fileExists(atPath: dbURL.path) else { continue }
        let bytes = try Data(contentsOf: site.appendingPathComponent("origin"))
        guard bytes == origin else {
          if bytes.range(of: Data("tauri".utf8)) != nil { throw Invalid.legacy }
          continue
        }
        guard !found, dbURL.resolvingSymlinksInPath() == dbURL.standardizedFileURL else {
          throw Invalid.legacy
        }
        found = true
        // A closed WebKit WAL database may have no -shm. macOS SQLite can
        // refuse a read-only open in that case. Recover only a private copy,
        // including committed WAL frames. Never create side files in WebKit.
        let scratch = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: scratch, withIntermediateDirectories: false,
          attributes: [.posixPermissions: 0o700])
        defer { try? fm.removeItem(at: scratch) }
        let copy = scratch.appendingPathComponent("storage.sqlite")
        let wal = URL(fileURLWithPath: dbURL.path + "-wal")
        let hasWAL = fm.fileExists(atPath: wal.path)
        var files = [(dbURL, copy)]
        if hasWAL { files.append((wal, URL(fileURLWithPath: copy.path + "-wal"))) }
        for (src, dst) in files {
          let attrs = try fm.attributesOfItem(atPath: src.path)
          guard attrs[.type] as? FileAttributeType == .typeRegular else { throw Invalid.legacy }
          try fm.copyItem(at: src, to: dst)
          try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: dst.path)
        }
        guard hasWAL == fm.fileExists(atPath: wal.path),
          files.allSatisfy({ fm.contentsEqual(atPath: $0.0.path, andPath: $0.1.path) })
        else { throw Invalid.legacy }
        var db: OpaquePointer?
        var q: OpaquePointer?
        defer {
          sqlite3_finalize(q)
          sqlite3_close(db)
        }
        let sql =
          "SELECT key,value FROM ItemTable WHERE key GLOB '4allpass.pin.*' OR key IN ('4allpass.deviceId','4allpass.active-vault','4allpass.storage-origin')"
        guard sqlite3_open_v2(copy.path, &db, SQLITE_OPEN_READWRITE, nil) == SQLITE_OK,
          sqlite3_exec(db, "PRAGMA query_only=ON; PRAGMA trusted_schema=OFF", nil, nil, nil) == SQLITE_OK,
          sqlite3_prepare_v2(db, sql, -1, &q, nil) == SQLITE_OK
        else { throw Invalid.legacy }
        while true {
          let code = sqlite3_step(q)
          if code == SQLITE_DONE { break }
          guard code == SQLITE_ROW, let k = sqlite3_column_text(q, 0),
            let b = sqlite3_column_blob(q, 1)
          else { throw Invalid.legacy }
          let size = Int(sqlite3_column_bytes(q, 1))
          guard size <= 65536,
            let value = String(data: Data(bytes: b, count: size), encoding: .utf16LittleEndian)
          else { throw Invalid.legacy }
          let key = String(cString: k)
          if key.hasPrefix("4allpass.pin."), try !validPin(value, key: key, previous: nil) {
            throw Invalid.legacy
          }
          result[key] = value
        }
      }
    }
    if !found, !(try directories(root)).isEmpty { throw Invalid.legacy }
    try validateIdentity(result)
    return result
  }
  private func save(_ data: [String: String]) throws {
    try JSONEncoder().encode(data).write(to: file, options: .atomic)
    try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
  }
  var endpoint: String { values["4allpass.storage-origin"] ?? "" }
  func store(_ key: String, _ raw: String) -> String? {
    if key == "4allpass.cache.trash-keys" {
      guard raw.isEmpty else { return nil }
      let keys = values.keys.filter { $0.hasPrefix("4allpass.cache.trash.") }
      return (try? JSONEncoder().encode(keys)).map { String(decoding: $0, as: UTF8.self) }
    }
    guard
      ["4allpass.deviceId", "4allpass.active-vault", "4allpass.storage-origin"].contains(key)
        || key.hasPrefix("4allpass.pin.") || key.hasPrefix("4allpass.cache.")
    else { return "{}" }
    do {
      if !raw.isEmpty {
        let value = try JSONDecoder().decode([String: String].self, from: Data(raw.utf8))["value"]
        if key == "4allpass.storage-origin", let value, !Endpoint.allowed(value) { return nil }
        if key.hasPrefix("4allpass.pin.") {
          guard let value, try Self.validPin(value, key: key, previous: values[key]) else {
            return nil
          }
        }
        var next = values
        next[key] = value
        try Self.validateIdentity(next)
        try save(next)
        values = next
      }
      return String(decoding: try JSONEncoder().encode(["value": values[key]]), as: UTF8.self)
    } catch { return nil }
  }
}
