import SwiftUI

struct Row: Decodable, Identifiable {
  let id, title, kind: String
  let deleted, favorite: Bool
  var expiresAt: Double? = nil
}
struct TrustedDevice: Decodable, Identifiable {
  let id, label: String
  let revoked: Bool
}
struct Revision: Decodable {
  let revision, entryCount: Int
  let isActive: Bool
}
struct BinVault: Codable {
  let vaultId, ticket: String
  let expiresAt: Double
}
struct Reply: Decodable {
  var noChange: Bool?
  var bin: [BinVault]?
  var localAccount: Bool?
  var cleanupPending: Bool?
  var authenticated = false, open = false
  var ids: [String] = [], rows: [Row] = []
  var selected, kit, generated, file, shareKey: String?
  var draft: [String: String]?
  var healthy: Bool?
  var connection: String?
  var revision: Int?
  var devices: [TrustedDevice]?
  var endpoint: String?
  var revisions: [Revision]?
  var preview: [Row]?
  var past: [Row]?
  var inspected: Int?
  var candidate, broken, count: Int?
}
enum Page { case login, register, unlock, create, recover, kit, home, editor, review, share }
@MainActor
final class Desktop: ObservableObject {
  var statusOrigin: String?
  @Published var endpoint = ""
  @Published var state = Presentation()
  @Published var page = Page.login
  @Published var info = Reply()
  @Published var selected = ""
  @Published var email = ""
  @Published var message = ""
  @Published var query = ""
  @Published var filter = "all"
  @Published var values = [String: String]()
  @Published var secret = ""
  @Published var pendingFile = ""
  @Published var showPassword = false
  @Published var left = false
  @Published var right = false
  @Published var leftMedia = true
  @Published var rightMedia = true
  @Published var settings = "general"
  @Published var autostart: Bool?
  func launch(_ command: String) {
    autostart = host("autostart", command).flatMap(Bool.init)
    if autostart == nil { message = t("Autostart nicht verfügbar", "Launch at login unavailable") }
  }
  func browserPreview(_ ids: [String]) {
    guard info.open, state.tab == .browser, !state.busy, let bytes = try? JSONEncoder().encode(ids)
    else { return }
    state.busy = true
    let ticket = epoch
    queue.async { [self, host] in
      let raw = host("browser-preview", String(decoding: bytes, as: UTF8.self))
      DispatchQueue.main.async {
        guard ticket == self.epoch else { return }
        self.state.busy = false
        if let raw {
          self.call("browser-preview", ["file": raw])
        } else {
          self.message = self.t("Browserimport nicht verfügbar", "Browser import unavailable")
        }
      }
    }
  }
  @Published var browsers = [Browser]()
  @Published var tabs = [0, 0]
  @Published var show = 0
  @Published var pair = 0
  @Published var auto = false
  @Published var shuffle = false
  var savedAPI: [String: String]?
  private(set) var epoch = 0
  private var clipChange: Int?
  let queue = DispatchQueue(label: "4allpass.native.session", qos: .userInitiated)
  private let engine: Engine
  let host: (String, String) -> String?
  init(engine: Engine, host: @escaping (String, String) -> String?) {
    self.engine = engine
    self.host = host
    layout(1256)
  }
  func binding(_ name: String) -> Binding<String> {
    Binding(get: { self.values[name] ?? "" }, set: { self.values[name] = $0 })
  }
  func t(_ de: String, _ en: String) -> String { state.english ? en : de }
  var storyRunning: Bool {
    auto && ((state.left.visible && leftMedia && tabs[0] == 0)
          || (state.right.visible && rightMedia && tabs[1] == 0))
  }
  var width: CGFloat = 1256
  func layout(_ w: CGFloat) {
    width = w
    let capacity = w >= (info.open ? 1090 : 963)
    state.left = Panel(visible: left && capacity, enabled: true, playing: leftMedia)
    state.right = Panel(visible: right && capacity, enabled: true, playing: rightMedia)
  }
  func clearClipboard() {
    let board = NSPasteboard.general
    if let n = clipChange, n == board.changeCount { board.clearContents() }
    clipChange = nil
  }
  func copy(_ value: String) {
    let board = NSPasteboard.general
    board.clearContents()
    board.prepareForNewContents(with: .currentHostOnly)
    board.setData(Data(), forType: NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType"))
    board.setString(value, forType: .string)
    let n = board.changeCount
    clipChange = n
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
      if self?.clipChange == n { self?.clearClipboard() }
    }
  }
  func go(_ next: Page) {
    info.candidate = nil
    savedAPI = nil
    values = [:]
    secret = ""
    pendingFile = ""
    showPassword = false
    message = ""
    page = next
  }
  @Published private var awaitingLock = false
  var lockLabel: String {
    if awaitingLock { return "4AllPass" }
    if info.open || page == .kit {
      return t("4AllPass · Tresor geöffnet", "4AllPass · Vault open")
    }
    return t("4AllPass · Gesperrt", "4AllPass · Locked")
  }
  var sectionLabel: String {
    guard info.open, page == .home, let tab = state.tab else { return "4AllPass" }
    return t("4AllPass · Aktiver Bereich · ", "4AllPass · Active section · ") + tab.name(state.english)
  }
  private var lastSweep = ""
  private var lastSweepTime = Date.distantPast
  func checkDeadline() {
    guard info.open || page == .kit else { return }
    let idle = [CGEventType.keyDown, .mouseMoved, .leftMouseDown, .rightMouseDown, .scrollWheel].map {
      CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: $0)
    }.min() ?? 0
    if idle >= 300 { lock(); return }
    guard !state.busy, page == .home, info.localAccount == true, let revision = info.revision,
      info.rows.contains(where: { $0.deleted && ($0.expiresAt ?? .infinity) <= Date().timeIntervalSince1970 * 1000 })
    else { return }
    let key = selected + "/" + String(revision)
    guard key != lastSweep || Date().timeIntervalSince(lastSweepTime) >= 300 else { return }
    lastSweep = key
    lastSweepTime = Date()
    call("sweep")
  }
  func lock() {
    awaitingLock = true
    epoch += 1
    go(info.authenticated ? .unlock : .login)
    query = ""
    filter = "all"
    settings = "general"
    browsers = []
    clearClipboard()
    info.rows = []
    info.open = false
    info.devices = nil
    info.revisions = nil
    info.preview = nil
    info.inspected = nil
    info.past = nil
    state.tab = nil
    state.busy = false
    call("lock")
  }
  private(set) var switching = false
  func send(_ action: String) {
    if action == "lock" {
      lock()
      return
    }
    guard !state.busy else { return }
    switch action {
    case "links": left.toggle()
    case "rechts": right.toggle()
    case "links-media": leftMedia = true
    case "links-settings": leftMedia = false
    case "rechts-media": rightMedia = true
    case "rechts-settings": rightMedia = false
    case "refresh": call("health")
    default:
      if action.hasPrefix("tab-"), info.open, page == .home,
        let tab = Section(rawValue: String(action.dropFirst(4)))
      {
        state.tab = tab
        message = ""
        if tab == .browser { scan() }
      } else if action.hasPrefix("app-") {
        guard !switching else { return }
        switching = true
        let target = String(action.dropFirst(4))
        DispatchQueue.global(qos: .userInitiated).async { [self, host] in
          let confirmed = host("switch", target) == "true"
          DispatchQueue.main.async {
            self.switching = false
            self.state.failed = !confirmed
          }
        }
      } else if action == "magnet" {
        magnet(true)
      }
    }
    layout(width)
  }
  func magnet(_ toggle: Bool = false) {
    if let value = host(toggle ? "magnet" : "state", ""), let status = Bool(value),
      status != state.magnet
    {
      state.magnet = status
    }
  }
  func scan() {
    let ticket = epoch
    queue.async { [self, host] in
      let data = Data((host("profiles", "") ?? "").utf8)
      let result = try? JSONDecoder().decode([Browser].self, from: data)
      DispatchQueue.main.async {
        guard ticket == self.epoch else { return }
        self.browsers = (result ?? []).filter { $0.installed }
        if result == nil {
          self.message = self.t("Browser nicht lesbar", "Unable to read browsers")
        }
      }
    }
  }
  // Check only the managed local service here, without forwarding remote credentials.
  private nonisolated static func localHealth(_ host: (String, String) -> String?) -> Bool {
    struct Response: Decodable { let status: Int; let body: String }
    struct Health: Decodable { let status: String; let database: Bool; let redis: Bool? }
    let request = #"{"method":"GET","path":"/api/v1/health","headers":{}}"#
    guard let raw = host("api", request),
      let response = try? JSONDecoder().decode(Response.self, from: Data(raw.utf8)),
      response.status == 200,
      let health = try? JSONDecoder().decode(Health.self, from: Data(response.body.utf8))
    else { return false }
    return health.status == "ok" && health.database && health.redis != false
  }

  func call(_ op: String, _ args: [String: String] = [:]) {
    guard !state.busy else { return }
    let ticket = epoch
    if op == "findHead" || op == "restoreHead" { info.candidate = nil }
    if op == "inspectRevision" {
      info.inspected = nil
      info.past = nil
    }
    if op == "logout" {
      clearClipboard()
      browsers = []
      settings = "general"
      query = ""
      filter = "all"
    }
    state.busy = true
    message = ""
    let remote = !endpoint.isEmpty
    let privateOrigin = !remote && op == "health" ? statusOrigin : nil
    queue.async { [self, engine, host] in
      let server = privateOrigin.map(PrivateServerStatus.probe)
      let local = op == "health" && remote ? Self.localHealth(host) : nil
      let result = Result { try JSONDecoder().decode(Reply.self, from: engine.call(op, args)) }
      DispatchQueue.main.async {
        guard ticket == self.epoch else { return }
        self.state.busy = false
        switch result {
        case .failure(let error):
          if op == "health" {
            self.state.local = remote ? local : false
            self.state.server = remote ? false : server
          }
          if op == "logout" {
            self.info = Reply()
            self.selected = ""
            self.go(.login)
            self.message = self.t("Lokal abgemeldet. Serverwiderruf nicht bestätigt.",
              "Signed out locally. Server revocation unconfirmed.")
          } else if case Engine.Failure.rejected(413) = error {
            self.message = self.t("Datenumfang zu groß. Bereinigung nicht bestätigt.",
              "Request too large. Cleanup unconfirmed.")
          } else if case Engine.Failure.rejected(403) = error {
            self.message = self.t("Freigabe verweigert. Konto und Geräteberechtigung prüfen.",
              "Access denied. Check account and device permissions.")
          } else if case Engine.Failure.rejected(428) = error {
            self.message = self.t("Vollständigkeit nicht prüfbar. Bitte den Altbestand vor der Migration prüfen.",
              "Cannot verify completeness. Review legacy data before migration.")
          } else if case Engine.Failure.rejected(422) = error {
            self.message = self.t(
              "Eingaben prüfen. Konto und Tresor benötigen getrennte Passwörter.",
              "Check input. Account and vault require separate passwords.")
          } else if case Engine.Failure.rejected(409) = error {
            self.message = self.t(
              "Konflikt. Bitte erneut anmelden und den Stand prüfen.",
              "Conflict. Sign in again and check your data.")
          } else {
            self.message = self.t(
              "Vorgang fehlgeschlagen. Eingabe und Verbindung prüfen.",
              "Could not complete the action. Check input and connection.")
          }
        case .success(var next):
          if op == "lock" { self.awaitingLock = next.open }
          if op == "sweep" {
            if next.noChange == true { return }
            self.info.rows = next.rows
            self.info.revision = next.revision
            self.info.past = nil
            self.info.inspected = nil
            self.info.revisions = nil
            self.message = self.t("Datenbank bereinigt. Kopien ungeprüft.", "Database cleaned. Copies unverified.")
            return
          }
          if op == "vaultBin", next.ids.contains(self.selected) { next.selected = self.selected }
          if op == "health" {
            self.state.local = remote ? local : next.healthy
            self.state.server = remote ? next.healthy : server
            switch next.connection {
            case "expired": self.message = self.t("Sitzung abgelaufen. Bitte erneut anmelden.", "Session expired. Sign in again.")
            case "different": self.message = self.t("Tresorstand weicht ab. Vor dem Speichern prüfen.", "Vault revision differs. Check before saving.")
            case "unverified": self.message = self.t("Anmeldung und Stand nicht bestätigt.", "Session and revision unverified.")
            default: break
            }
            return
          }
          if op == "findHead" {
            if self.selected == args["id"] && self.page == .unlock { self.info = next }
            return
          }
          if op == "demo", next.open, let browser = args["browser"] {
            self.info = next
            if self.host("autofill", browser) == nil {
              self.message = self.t("Browser nicht verfügbar", "Browser unavailable")
            }
            return
          }
          if op == "revoke" {
            self.info = next
            self.call("devices")
            return
          }
          if op == "endpoint" {
            self.endpoint = next.endpoint ?? ""
            self.state.server = nil
            self.go(.login)
            self.call("health")
            return
          }
          if op == "totp" {
            if let code = next.generated { self.copy(code) }
            return
          }
          if op == "generate" {
            self.values["password"] = next.generated
            return
          }
          if op == "backup" {
            self.export(next.file)
            return
          }
          if op == "devices" {
            self.info.devices = next.devices
            return
          }
          if op == "inspectRevision" {
            self.info.past = next.past
            self.info.inspected = next.inspected
            return
          }
          if op == "history" {
            self.info.revisions = next.revisions
            return
          }
          self.go(.home)
          if let id = next.selected, next.ids.contains(id) {
            self.selected = id
          } else if !next.ids.contains(self.selected) {
            self.selected = next.ids.first ?? ""
          }
          if !next.authenticated {
            self.go(.login)
            self.selected = ""
            self.email = ""
            self.clearClipboard()
          } else if let kit = next.kit {
            self.go(.kit)
            self.secret = kit
          } else if !next.open {
            self.go(next.ids.isEmpty ? .create : .unlock)
          } else if let draft = next.draft {
            self.go(.editor)
            self.values = draft
            if draft["kind"] == "api" { self.savedAPI = draft }
          } else if next.preview != nil {
            self.go(.review)
          } else if let key = next.shareKey {
            self.go(.share)
            self.secret = key
            self.pendingFile = next.file ?? ""
          }
          next.kit = nil
          next.file = nil
          next.draft = nil
          next.shareKey = nil
          self.info = next
          if ["purgeVault", "emptyVaults", "purge", "purgeAll"].contains(op) {
            self.message = self.t("Aus der Datenbank entfernt. Externe Kopien ungeprüft.",
              "Removed from database. External copies unverified.")
          }
          self.state.tab = (next.open || self.page == .kit) ? self.state.tab ?? .entries : nil
          self.layout(self.width)
          if next.open && self.state.tab == .settings && self.settings == "security"
            && self.page == .home
          {
            self.call("history")
          }
        }
      }
    }
  }
  func export(_ text: String?) {
    guard let text else { return }
    let sheet = NSSavePanel()
    sheet.nameFieldStringValue = "4AllPass.json"
    let ticket = epoch
    guard sheet.runModal() == .OK, ticket == epoch, let url = sheet.url else { return }
    do { try Data(text.utf8).write(to: url, options: .atomic) } catch {
      message = t("Speichern fehlgeschlagen", "Save failed")
    }
  }
  func load(_ operation: String) {
    let sheet = NSOpenPanel()
    sheet.allowsMultipleSelection = false
    let ticket = epoch
    guard sheet.runModal() == .OK, ticket == epoch, let url = sheet.url else { return }
    guard let n = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, n <= 48 * 1024 * 1024,
      let file = try? String(contentsOf: url, encoding: .utf8)
    else {
      message = t("Datei nicht lesbar", "Unable to read file")
      return
    }
    if operation == "copyBackup" {
      let secret = values.removeValue(forKey: "backupSecret") ?? ""
      call(operation, ["file": file, "key": secret, "method": values["backupMethod"] ?? ""])
    } else {
      call(operation, ["file": file, "key": values["shareKey"] ?? ""])
    }
  }
}
