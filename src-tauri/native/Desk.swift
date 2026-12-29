import SwiftUI

struct Desk: View {
  @Environment(\.accessibilityReduceMotion) var reduced
  @ObservedObject var model: Desktop
  var body: some View {
    GeometryReader { geo in
      VStack(spacing: 0) {
        Workspace(desktop: model).frame(height: 171)
        HStack(spacing: 0) {
          if model.state.left.visible {
            MediaPanel(index: 0).frame(width: 293)
            Divider()
          }
          VStack(spacing: 12) {
            HStack {
              Text(model.endpoint.isEmpty ? model.t("Daten lokal", "Local data") :
                (model.state.server == true ? model.t("Daten auf Server", "Server storage") :
                  model.state.server == false ? model.t("Server offline", "Server offline") : model.t("Server wird geprüft", "Checking server")))
                .font(.caption).foregroundStyle(.secondary).lineLimit(1)
              Spacer()
              if model.state.busy { ProgressView().controlSize(.small) }
              if model.info.authenticated {
                Text(model.email).lineLimit(1).truncationMode(.middle).foregroundStyle(.secondary)
                Button(model.t("Abmelden", "Sign out")) { model.call("logout") }
              }
            }
            Divider()
            if !model.message.isEmpty { Text(model.message).foregroundColor(.orange) }
            switch model.page {
            case .home:
              switch model.state.tab {
              case .entries: Entries()
              case .settings: Preferences()
              case .browser: Browsers()
              default: BlockedAccess()
              }
            case .editor: Editor()
            case .review: ImportReview()
            case .share, .kit: KeyDisplay()
            default: Credentials()
            }
          }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .padding(16).disabled(model.state.busy)
            // KiraBridge stops its metadata-only traversal at this group.
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("fourallpass-active-section")
            .accessibilityLabel(model.sectionLabel)
          if model.state.right.visible {
            Divider()
            MediaPanel(index: 1).frame(width: 293)
          }
        }
      }.onAppear {
        model.layout(geo.size.width)
        model.magnet()
        model.call("health")
      }
      .onChange(of: geo.size.width) { model.layout($0) }
    }.environmentObject(model).buttonStyle(Outline()).tint(accent)
      .background(adaptiveHeader("1a1c20", "ffffff")).preferredColorScheme(.dark)
      .ignoresSafeArea(.container, edges: .top)
      .onReceive(Timer.publish(every: 2, on: .main, in: .common).autoconnect()) { _ in
        model.magnet()
      }
      .task(id: model.storyRunning && !reduced) {
        guard model.storyRunning && !reduced else { return }
        while !Task.isCancelled {
          do { try await Task.sleep(nanoseconds: 12_000_000_000) } catch { return }
          guard model.storyRunning, let c = Catalog.bundled else { return }
          model.pair = (model.pair + 1) % c.shows[model.show].pairs.count
        }
      }
      .onReceive(Timer.publish(every: 10, on: .main, in: .common).autoconnect()) { _ in
        model.checkDeadline()
      }
      .onReceive(NotificationCenter.default.publisher(for: Notification.Name("4AllPassLock"))) { _ in
        model.lock()
      }
      .onReceive(NotificationCenter.default.publisher(for: NSWindow.willCloseNotification)) { event in
        if let window = event.object as? NSWindow, window.isMainWindow { model.lock() }
      }
      .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in
        model.clearClipboard()
      }
      .onReceive(DistributedNotificationCenter.default().publisher(for: Notification.Name("com.apple.screenIsLocked"))) { _ in
        model.lock()
      }
      .onReceive(
        NSWorkspace.shared.notificationCenter.publisher(for: NSWorkspace.willSleepNotification)
      ) { _ in model.lock() }
      .onReceive(
        NSWorkspace.shared.notificationCenter.publisher(
          for: NSWorkspace.sessionDidResignActiveNotification)
      ) { _ in model.lock() }
  }
}
struct Credentials: View {
  @EnvironmentObject var m: Desktop
  var body: some View {
    let auth = m.page == .login || m.page == .register
    let confirm = m.page == .register || m.page == .create || m.page == .recover
    let title = label
    ScrollView {
      VStack(alignment: .leading, spacing: 15) {
        Image(systemName: auth ? "person.crop.circle" : "lock.shield").font(.largeTitle)
          .foregroundColor(accent)
        Text(title).font(.title2.bold())
        if auth {
          Text(m.endpoint.isEmpty ? m.t("Lokaler Speicher", "Local storage") : m.endpoint).font(
            .caption
          ).textSelection(.enabled)
          DisclosureGroup(m.t("Speicherort ändern", "Change storage")) {
            TextField("https://", text: m.binding("origin"))
            Button(m.t("Übernehmen • leer für lokal", "Apply • blank for local")) {
              m.call("endpoint", ["origin": m.values["origin"] ?? ""])
            }
          }
          if m.endpoint.isEmpty && m.page == .login {
            Button(m.t("Lokales Konto auf diesem Mac öffnen", "Open local account on this Mac")) {
              m.call("localSession")
            }
          }
          TextField(m.t("E-Mail", "Email"), text: $m.email)
        } else if m.page != .create {
          Picker(m.t("Tresor", "Vault"), selection: $m.selected) {
            ForEach(m.info.ids, id: \.self) { id in Text(String(id.prefix(8)).uppercased()).tag(id)
            }
          }.onChange(of: m.selected) { _ in m.values = [:]; m.info.candidate = nil }
        }
        if m.page == .recover { SecureField("Recovery-Key", text: m.binding("key")) }
        SecureField(
          auth ? m.t("Kontopasswort", "Account password") : m.t("Tresorpasswort", "Vault password"),
          text: m.binding("password"))
        if confirm {
          SecureField(m.t("Passwort wiederholen", "Repeat password"), text: m.binding("repeat"))
          Text(
            auth
              ? m.t("15 bis 256 Zeichen.", "15 to 256 characters.")
              : m.t(
                "Mindestens 10 Zeichen. Verwende für den Tresor ein eigenes Passwort.",
                "At least 10 characters. Use a separate vault password.")
          ).font(.caption).foregroundStyle(.secondary)
        }
        Button {
          m.call(
            operation,
            [
              "email": m.email, "password": m.values["password"] ?? "",
              "master": m.values["password"] ?? "", "id": m.selected, "key": m.values["key"] ?? "",
            ])
        } label: {
          Text(title).frame(maxWidth: .infinity)
        }.buttonStyle(.borderedProminent).tint(accent).keyboardShortcut(.defaultAction)
          .disabled(invalid(auth, confirm))
        if m.page == .unlock {
          let password = m.values["password"] ?? ""
          if let revision = m.info.candidate, let head = m.info.broken, let count = m.info.count {
            Text(m.t("Stand \(revision) mit \(count) Einträgen als neuen Stand nach \(head) sichern? Spätere Änderungen fehlen darin.",
                     "Save revision \(revision) with \(count) entries as a new revision after \(head)? Later changes will be missing."))
            Button(m.t("Wiederherstellung bestätigen", "Confirm recovery")) {
              m.call("restoreHead", ["id": m.selected, "master": password,
                "candidate": String(revision), "broken": String(head)])
            }.disabled(password.isEmpty)
            Button(m.t("Abbrechen", "Cancel")) { m.info.candidate = nil }
          } else {
            Button(m.t("Bei beschädigtem Tresor früheren Stand prüfen", "Check earlier revision for a damaged vault")) {
              m.call("findHead", ["id": m.selected, "master": password])
            }.disabled(password.isEmpty)
          }
        }
        HStack {
          if auth {
            Button(
              m.page == .login ? m.t("Konto erstellen", "Register") : m.t("Anmelden", "Sign in")
            ) { m.go(m.page == .login ? .register : .login) }
              .buttonStyle(Outline(selected: true))
              .accessibilityIdentifier("fourallpass-account-mode")
          } else if m.page == .unlock {
            Button("Recovery-Key") { m.go(.recover) }
            Button(m.t("Neuer Tresor", "New vault")) { m.go(.create) }
          } else if !m.info.ids.isEmpty {
            Button(m.t("Zurück", "Back")) { m.go(.unlock) }
          }
        }
        if m.page == .create || m.page == .unlock { VaultBinActions() }
      }.textFieldStyle(.roundedBorder).padding(24).frame(maxWidth: 400)
        .background(.white.opacity(0.035), in: RoundedRectangle(cornerRadius: 14))
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
  func invalid(_ auth: Bool, _ confirm: Bool) -> Bool {
    let p = m.values["password"] ?? ""
    return p.isEmpty || (auth && m.email.isEmpty)
      || (confirm
        && ((auth ? !(15...256).contains(p.unicodeScalars.count) : p.utf16.count < 10)
          || p != m.values["repeat"]))
      || (m.page == .recover && (m.values["key"] ?? "").isEmpty)
  }
  var operation: String {
    switch m.page {
    case .register: return "register"
    case .unlock: return "unlock"
    case .recover: return "recover"
    case .create: return "create"
    default: return "login"
    }
  }
  var label: String {
    switch m.page {
    case .register: return m.t("Konto anlegen", "Create account")
    case .create: return m.t("Tresor anlegen", "Create vault")
    case .recover: return m.t("Neues Tresorpasswort setzen", "Reset vault password")
    case .unlock: return m.t("Tresor öffnen", "Unlock vault")
    default: return m.t("Anmelden", "Sign in")
    }
  }
}
struct KeyDisplay: View {
  @EnvironmentObject var m: Desktop
  @State private var confirmed = false
  var body: some View {
    let kit = m.page == .kit
    VStack(alignment: .leading, spacing: 16) {
      Text(kit ? "Recovery-Key" : m.t("Freigabeschlüssel", "Share key")).font(.title2.bold())
      Text(
        kit
          ? m.t(
            "Bewahre diesen Schlüssel getrennt vom Tresor auf.",
            "Store this key separately from the vault.")
          : m.t(
            "Sende den Schlüssel getrennt von der Datei. Eine Kopie lässt sich nicht zurückrufen.",
            "Send the key separately. Copies cannot be recalled."))
      Text(m.secret).font(.body.monospaced()).privacySensitive().fixedSize(
        horizontal: false, vertical: true)
      Button(m.t("30 Sekunden kopieren", "Copy for 30 seconds")) { m.copy(m.secret) }
      if !kit { Button(m.t("Datei sichern", "Save file")) { m.export(m.pendingFile) } }
      Toggle(m.t("Schlüssel gesichert", "Key stored safely"), isOn: $confirmed)
      Button(m.t("Fertig", "Done")) { if kit { m.call("ack") } else { m.go(.home) } }.disabled(
        !confirmed)
    }.padding().frame(maxWidth: 420)
  }
}

struct VaultBinActions: View {
  @EnvironmentObject var m: Desktop
  @State private var decision = ""
  @State private var showing = false
  @State private var selection = ""
  @State private var id = ""
  @State private var ticket = ""

  var body: some View {
    VStack(alignment: .leading) {
      Button(m.t("Tresor-Papierkorb laden", "Load vault trash")) { m.call("vaultBin") }
      if m.info.cleanupPending == true {
        Text(m.t("Lokale Bereinigung unbestätigt. Beim erneuten Laden wird sie wieder geprüft.",
                 "Local cleanup unconfirmed. It will be checked again when reloading."))
      }
      if let rows = m.info.bin {
        Text(m.t("14 Tage wiederherstellbar. Danach wird der Datenbankbestand samt Verlauf entfernt. Kopien und Backups ungeprüft.",
                 "Restorable for 14 days. Database records and history are then removed. Copies and backups unverified."))
        if m.info.localAccount != true {
          SecureField(m.t("Kontopasswort zur Bestätigung", "Account password to confirm"),
                      text: m.binding("accountPassword"))
        }
        if !m.selected.isEmpty && m.info.ids.contains(m.selected) {
          Button(m.t("Gewählten Tresor in den Papierkorb", "Move selected vault to trash")) {
            id = m.selected
            ticket = ""
            decision = "moveVault"
            showing = true
          }
        }
        if rows.isEmpty { Text(m.t("Papierkorb leer", "Trash is empty")) }
        if !rows.isEmpty {
          Button(m.t("Tresor-Papierkorb leeren", "Empty vault trash"), role: .destructive) {
            guard let data = try? JSONEncoder().encode(rows) else { return }
            selection = String(decoding: data, as: UTF8.self)
            id = rows.map { $0.vaultId }.joined(separator: "\n")
            decision = "emptyVaults"
            showing = true
          }
        }
        ForEach(rows, id: \.ticket) { row in
          Text(row.vaultId).font(.caption)
          let deadline = Date(timeIntervalSince1970: row.expiresAt / 1000)
          Text(deadline, style: .date)
          Text(deadline, style: .time)
          Button(m.t("Zurückholen", "Restore")) {
            id = row.vaultId
            ticket = row.ticket
            decision = "restoreVault"
            showing = true
          }.disabled(deadline <= Date())
          Button(m.t("Jetzt entfernen", "Remove now"), role: .destructive) {
            id = row.vaultId
            ticket = row.ticket
            decision = "purgeVault"
            showing = true
          }
        }
      }
    }.disabled(m.state.busy)
    .alert(["purgeVault", "emptyVaults"].contains(decision) ? m.t("Tresor und Verlauf unwiderruflich aus der Datenbank entfernen?",
      "Permanently remove vault and history from the database?") :
      (decision == "moveVault" ? m.t("Ganzen Tresor in den Papierkorb legen?", "Move entire vault to trash?") :
        m.t("Tresor wiederherstellen?", "Restore vault?")),
      isPresented: $showing) {
      Button(m.t("Bestätigen", "Confirm")) {
        let password = m.values.removeValue(forKey: "accountPassword") ?? ""
        m.call(decision, ["id": id, "ticket": ticket, "rows": selection, "accountPassword": password])
      }
      Button(m.t("Abbrechen", "Cancel"), role: .cancel) {}
    } message: { Text(id) }
  }
}
