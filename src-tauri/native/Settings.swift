import SwiftUI

struct Preferences: View {
  @EnvironmentObject var m: Desktop
  @State private var confirm = ""
  var confirmation: String {
    if confirm.hasPrefix("item:") {
      return m.t("Diesen Eintrag zurückholen?", "Restore this entry?")
    }
    if confirm.hasPrefix("purge") {
      return m.t("Auch aus früheren Versionen entfernen?", "Remove from every revision?")
    }
    if confirm.hasPrefix("revoke") {
      return m.t(
        "Gerätezugriff widerrufen? Frühere Kopien bleiben erhalten.",
        "Revoke device? Previous copies remain.")
    }
    if confirm == "rotateKit" {
      return m.t(
        "Tresor neu verschlüsseln und bisherigen Schlüssel ersetzen?",
        "Re-encrypt vault and replace recovery key?")
    }
    if confirm == "replaceKit" {
      return m.t(
        "Bisherigen Wiederherstellungsschlüssel ersetzen?", "Replace the old recovery key?")
    }
    return m.t("Aktuelle Einträge ersetzen?", "Replace current entries?")
  }
  var body: some View {
    Picker("", selection: $m.settings) {
      Text(m.t("Allgemein", "General")).tag("general")
      Text(m.t("Geräte", "Devices")).tag("devices")
      Text(m.t("Sicherheit", "Security")).tag("security")
      Text(m.t("Papierkorb", "Trash")).tag("trash")
    }.labelsHidden().pickerStyle(.segmented)
      .onChange(of: m.settings) { tab in
        m.values = [:]
        if tab == "devices" { m.call("devices") }
        if tab == "security" { m.call("history") }
      }
    ScrollView {
      VStack(alignment: .leading, spacing: 14) {
        switch m.settings {
        case "general":
          Toggle(
            m.t("Beim Anmelden starten", "Launch at login"),
            isOn: Binding(get: { m.autostart == true }, set: { m.launch($0 ? "on" : "off") })
          )
          .disabled(m.autostart == nil).onAppear { m.launch("read") }
          Text(m.t("Der Tresor bleibt beim Start gesperrt.", "The vault stays locked on startup."))
            .font(.caption)
          Button(m.t("TollGate öffnen", "Open TollGate")) {
            if m.host("tollgate", "") == nil { m.message = m.t("Nicht verfügbar", "Unavailable") }
          }
          Divider()
          Text(m.t("Daten und Sicherung", "Data and backups")).font(.headline)
          Button(m.t("Verschlüsseltes Backup sichern", "Save encrypted backup")) {
            m.call("backup")
          }
          Button(m.t("Aus Backup wiederherstellen", "Restore backup")) { confirm = "backup" }
          Divider()
          DisclosureGroup(m.t("Aus anderer Sicherung kopieren", "Copy from another backup")) {
            Text(m.t("Aktive Einträge auswählen und als Kopien ergänzen.", "Select active entries to add as copies."))
            Picker(m.t("Zugang", "Credential"), selection: m.binding("backupMethod")) {
              Text(m.t("Master-Passwort", "Master password")).tag("")
              Text(m.t("Wiederherstellungsschlüssel", "Recovery key")).tag("recovery")
            }.onChange(of: m.values["backupMethod"]) { _ in m.values["backupSecret"] = nil }
            SecureField(m.t("Passwort oder Schlüssel", "Password or key"), text: m.binding("backupSecret"))
            Button(m.t("Datei prüfen", "Review file")) { m.load("copyBackup") }
              .disabled((m.values["backupSecret"] ?? "").isEmpty)
          }
          Divider()
          Text(m.t("Freigabe importieren", "Import shared entries")).font(.headline)
          SecureField(m.t("Freigabeschlüssel", "Share key"), text: m.binding("shareKey"))
            .textFieldStyle(.roundedBorder)
          Button(m.t("Datei auswählen", "Choose file")) { m.load("preview") }.disabled(
            (m.values["shareKey"] ?? "").isEmpty)
          if m.info.ids.count > 1 {
            Divider()
            DisclosureGroup(m.t("Aus anderem Tresor kopieren", "Copy from another vault")) {
              Picker(m.t("Quelle", "Source"), selection: m.binding("source")) {
                Text("—").tag("")
                ForEach(m.info.ids.filter { $0 != m.info.selected }, id: \.self) { id in
                  Text(String(id.prefix(8))).tag(id)
                }
              }.onChange(of: m.values["source"]) { _ in m.values["master"] = nil }
              SecureField(m.t("Passwort der Quelle", "Source password"), text: m.binding("master"))
              Button(m.t("Auswahl prüfen", "Review entries")) { m.call("otherVault", m.values) }
                .disabled((m.values["source"] ?? "").isEmpty || (m.values["master"] ?? "").isEmpty)
            }
          }
        case "trash":
          let rows = m.info.rows.filter { $0.deleted }
          if rows.isEmpty { Text(m.t("Papierkorb leer", "Trash is empty")) }
          Text(m.t("14 Tage wiederherstellbar. Externe Kopien und Backups ungeprüft.",
                   "Restorable for 14 days. External copies and backups unverified."))
          if !rows.isEmpty {
            if m.info.localAccount != true {
              SecureField(m.t("Kontopasswort für das Entfernen", "Account password for removal"), text: m.binding("accountPassword"))
            }
            Button(m.t("Papierkorb leeren", "Empty trash")) { confirm = "purgeAll" }
          }
          ForEach(rows) { item in
            HStack {
              Text(item.title).lineLimit(1)
              Spacer()
              Button(m.t("Zurückholen", "Restore")) { m.call("restore", ["id": item.id]) }
                .disabled((item.expiresAt ?? .infinity) <= Date().timeIntervalSince1970 * 1000)
              Button(m.t("Entfernen", "Remove")) { confirm = "purge:" + item.id }
            }
          }
        case "devices":
          Text(m.t("Registrierte Geräte", "Registered devices")).font(.headline)
          if let devices = m.info.devices {
            if devices.isEmpty { Text(m.t("Keine Geräte registriert", "No registered devices")) }
            ForEach(devices) { device in
              HStack {
                Label(device.label, systemImage: "desktopcomputer")
                Spacer()
                if !device.revoked {
                  Button(m.t("Gerät widerrufen", "Revoke device")) {
                    confirm = "revoke:" + device.id
                  }
                }
              }
            }
          }
        default:
          Text(m.t("Wiederherstellung", "Recovery")).font(.headline)
          SecureField("Recovery-Key", text: m.binding("key"))
          Button(m.t("Schlüssel ersetzen", "Replace key")) { confirm = "replaceKit" }.disabled(
            (m.values["key"] ?? "").isEmpty)
          SecureField(m.t("Tresorpasswort", "Vault password"), text: m.binding("master"))
          Button(m.t("Kompromittierten Schlüssel wechseln", "Rotate compromised key")) {
            confirm = "rotateKit"
          }.disabled((m.values["master"] ?? "").isEmpty)
          Divider()
          Text(m.t("Versionsverlauf", "Version history")).font(.headline)
          ForEach(m.info.revisions ?? [], id: \.revision) { item in
            HStack {
              Text("#\(item.revision) · \(item.entryCount) " + m.t("Einträge", "entries"))
              Spacer()
              if item.isActive {
                Text(m.t("Aktuell", "Current")).foregroundColor(.green)
              } else {
                Button(m.t("Prüfen", "Review")) {
                  m.call("inspectRevision", ["revision": String(item.revision)])
                }
              }
            }
            if item.revision == m.info.inspected, let past = m.info.past {
              ForEach(past) { row in
                HStack {
                  Text(row.title).lineLimit(1)
                  Spacer()
                  if !m.info.rows.contains(where: { $0.id == row.id }) {
                    Button(m.t("Eintrag zurückholen", "Restore entry")) {
                      confirm = "item:" + row.id
                    }
                  }
                }
              }
              Button(m.t("Gesamten Stand wiederherstellen", "Restore whole version")) {
                confirm = "historic:" + String(item.revision)
              }
              Divider()
            }
          }
        }
      }.frame(maxWidth: .infinity, alignment: .leading)
    }.alert(
      confirmation,
      isPresented: Binding(get: { !confirm.isEmpty }, set: { if !$0 { confirm = "" } }),
      presenting: confirm
    ) { action in
      Button(m.t("Bestätigen", "Confirm"), role: .destructive) {
        if action.hasPrefix("item:"), let revision = m.info.inspected {
          m.call("restoreItem", ["id": String(action.dropFirst(5)), "revision": String(revision)])
        } else if action.hasPrefix("revoke:") {
          m.call("revoke", ["id": String(action.dropFirst(7))])
        } else if action == "rotateKit" || action == "replaceKit" {
          m.call(action, m.values)
        } else if action == "backup" {
          m.load("restoreBackup")
        } else if action.hasPrefix("purge:") {
          m.call("purge", ["id": String(action.dropFirst(6)), "accountPassword": m.values.removeValue(forKey: "accountPassword") ?? ""])
        } else if action == "purgeAll" {
          m.call("purgeAll", ["accountPassword": m.values.removeValue(forKey: "accountPassword") ?? ""])
        } else if action.hasPrefix("historic:") {
          m.call("historic", ["revision": String(action.dropFirst(9))])
        }
      }
      Button(m.t("Abbrechen", "Cancel"), role: .cancel) {}
    }
  }
}
struct BlockedAccess: View {
  @EnvironmentObject var m: Desktop
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Label(m.t("Programmzugriff gesperrt", "Machine access blocked"), systemImage: "lock.shield")
        .font(.title2)
      Text(
        m.t(
          "Es ist keine geschützte Ausführung verbunden. Frühere Kopien bleiben davon unberührt.",
          "No protected executor is connected. Previous copies remain unaffected."))
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}
struct Browser: Decodable, Identifiable {
  struct User: Decodable, Identifiable { let id, name: String }
  let id, name: String
  let profiles: [User]
  let installed: Bool
}
struct Browsers: View {
  @EnvironmentObject var m: Desktop
  struct Install: Decodable { let bundlePath, page: String }
  @State private var install: Install?
  @State private var source = [String]()
  var body: some View {
    HStack {
      Text(m.t("Browser und Erweiterungen", "Browsers and extensions")).font(.headline)
      Spacer()
      Button(m.t("Aktualisieren", "Refresh")) { m.scan() }
    }
    if m.browsers.isEmpty { Text(m.t("Keine Browser gefunden", "No browsers found")) }
    ScrollView {
      ForEach(m.browsers) { b in
        VStack(alignment: .leading, spacing: 10) {
          HStack {
            Text(b.name).bold()
            Spacer()
            Button("Autofill-Demo") { m.call("demo", ["browser": b.id]) }
            Button(m.t("Erweiterung", "Extension")) {
              let raw = m.host("extension", b.id) ?? ""
              install = try? JSONDecoder().decode(Install.self, from: Data(raw.utf8))
              if install == nil { m.message = m.t("Erweiterung fehlt", "Extension unavailable") }
            }
            Button(m.t("Öffnen", "Open")) {
              if m.host("open", b.id) == nil {
                m.message = m.t("Browser fehlt", "Browser unavailable")
              }
            }
          }
          ForEach(b.profiles) { profile in
            HStack {
              Text(profile.name).foregroundStyle(.secondary)
              Spacer()
              Button(m.t("Import prüfen", "Preview import")) { source = [b.id, profile.id] }
            }
          }
          Divider()
        }
      }
      if let install {
        Text(install.page)
        Button(m.t("Ordner zeigen", "Reveal folder")) {
          NSWorkspace.shared.selectFile(install.bundlePath, inFileViewerRootedAtPath: "")
        }
      }
    }.alert(
      m.t(
        "Gespeicherte Browser-Logins für die Vorschau lesen?",
        "Read saved browser logins for review?"),
      isPresented: Binding(get: { !source.isEmpty }, set: { if !$0 { source = [] } }),
      presenting: source
    ) { ids in
      Button(m.t("Vorschau", "Preview")) { m.browserPreview(ids) }
      Button(m.t("Abbrechen", "Cancel"), role: .cancel) {}
    }
  }
}
