import SwiftUI

struct Entries: View {
  @EnvironmentObject var m: Desktop
  @State private var removing: Row?
  var filtered: [Row] {
    m.info.rows.filter {
      !$0.deleted && (m.filter == "all" || $0.kind == m.filter || (m.filter == "★" && $0.favorite))
        && (m.query.isEmpty || $0.title.localizedCaseInsensitiveContains(m.query))
    }
    .sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Text(m.t("Dein Tresor", "Your vault")).font(.title2.bold())
        Spacer()
        Button(m.t("Import", "Import")) { m.load("preview") }
        Menu(m.t("Neu", "New")) {
          ForEach(["web", "api", "sftp"], id: \.self) { kind in
            Button(kind.uppercased()) {
              m.go(.editor)
              m.values = [
                "kind": kind, "port": kind == "sftp" ? "22" : "",
                "protocol": kind == "sftp" ? "sftp" : "",
              ]
            }
          }
        }.frame(width: 96)
      }
      TextField(m.t("Eintrag suchen", "Find an entry"), text: $m.query).textFieldStyle(
        .roundedBorder)
      Picker("", selection: $m.filter) {
        Text(m.t("Alle", "All")).tag("all")
        Text("Login").tag("web")
        Text("API").tag("api")
        Text("SFTP").tag("sftp")
        Text("★").tag("★")
      }.labelsHidden().pickerStyle(.segmented)
      #if DESK_UI_TEST
        .background(GeometryReader { proxy in
          Color.clear.preference(key: EntryFilterFrame.self, value: [proxy.frame(in: .global)])
        }.allowsHitTesting(false))
      #endif
      if filtered.isEmpty {
        VStack(spacing: 16) {
          Image(systemName: "key").font(.largeTitle).foregroundColor(accent)
          Text(m.t("Keine passenden Einträge", "No matching entries"))
          Button(m.t("Login anlegen", "Add login")) {
            m.go(.editor)
            m.values = ["kind": "web"]
          }
        }.frame(maxWidth: .infinity, maxHeight: .infinity)
      }
      ScrollView {
        LazyVStack(spacing: 6) {
          ForEach(filtered) { item in
            HStack {
              Button(item.favorite ? "★" : "☆") { m.call("favorite", ["id": item.id]) }
                .accessibilityLabel(m.t("Favorit", "Favorite"))
              Button {
                m.call("edit", ["id": item.id])
              } label: {
                VStack(alignment: .leading, spacing: 4) {
                  Text(item.title).fontWeight(.semibold).lineLimit(1)
                  Text(item.kind.uppercased()).font(.caption).foregroundStyle(.secondary)
                }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
              }.buttonStyle(.plain)
              Button {
                m.call("share", ["id": item.id])
              } label: {
                Image(systemName: "square.and.arrow.up")
              }
              .accessibilityLabel(m.t("Teilen", "Share"))
              Button {
                removing = item
              } label: {
                Image(systemName: "trash")
              }.accessibilityLabel(m.t("Papierkorb", "Trash"))
            }.padding(10).background(.white.opacity(0.04), in: RoundedRectangle(cornerRadius: 10))
          }
        }
      }
    }.sheet(item: $removing) { row in
      EntryTrashPrompt(row: row).environmentObject(m)
    }
  }
}

struct TrashCredentials: View {
  @EnvironmentObject var m: Desktop
  @Binding var fields: [String:String]
  func field(_ name: String, _ fallback: String = "") -> Binding<String> {
    Binding(get: { fields[name] ?? fallback }, set: { fields[name] = $0 })
  }
  var body: some View {
    if m.info.localAccount != true {
      SecureField(m.t("Kontopasswort", "Account password"), text: field("accountPassword"))
    }
    if let version = m.info.keyGeneration, version > 1 {
      DisclosureGroup(m.t("Bei früheren Schlüsselwechseln", "For earlier key rotations")) {
        Text(m.t("Nur betroffene Versionen. Prüfung auf diesem Mac.",
                 "Affected versions only. Checked on this Mac."))
        ScrollView {
          LazyVStack {
            ForEach(1..<version, id: \.self) { i in
              Picker(String(i), selection: field("method" + String(i), "master")) {
                Text(m.t("Masterpasswort", "Master password")).tag("master")
                Text(m.t("Wiederherstellungsschlüssel", "Recovery key")).tag("recovery")
              }
              SecureField(m.t("Frühere Version ", "Earlier version ") + String(i),
                          text: field("history" + String(i)))
            }
          }
        }.frame(height: 130)
      }
    }
  }
}

struct EntryTrashPrompt: View {
  @EnvironmentObject var m: Desktop
  @Environment(\.dismiss) private var dismiss
  @State private var fields = [String:String]()
  let row: Row
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(m.t("In den Papierkorb legen?", "Move to trash?")).font(.headline)
      Text(row.title).lineLimit(1)
      Text(m.t("Nach 14 Tagen auch aus früheren Datenbankständen entfernen. Externe Kopien ungeprüft.",
               "Remove from database history after 14 days. External copies unverified."))
      TrashCredentials(fields: $fields)
      HStack {
        Button(m.t("Abbrechen", "Cancel")) { dismiss() }
        Button(m.t("In den Papierkorb", "Move to trash"), role: .destructive) {
          var input = fields
          input["id"] = row.id
          fields = [:]
          dismiss()
          m.call("trash", input)
        }.disabled(m.info.localAccount != true && fields["accountPassword", default: ""].isEmpty)
      }
    }.padding(20).frame(width: 420).onDisappear { fields = [:] }
  }
}

struct Editor: View {
  @EnvironmentObject var m: Desktop
  var kind: String { m.values["kind"] ?? "web" }
  func field(_ name: String, _ label: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(label).font(.caption).foregroundStyle(.secondary)
      TextField(label, text: m.binding(name))
    }
  }
  var body: some View {
    VStack(alignment: .leading) {
      Text(kind.uppercased()).font(.title2.bold())
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          field("title", "Name")
          if kind == "sftp" {
            HStack {
              field("host", "Host")
              field("port", "Port")
              field("protocol", m.t("Protokoll", "Protocol"))
            }
          } else {
            field("url", "URL")
          }
          if kind == "api" {
            field("provider", m.t("Anbieter", "Provider"))
              .onChange(of: m.values["provider"]) { _ in
                for field in ["password", "url", "capabilities", "providerId"] {
                  if m.values[field] != nil { m.values[field] = "" }
                }
              }
            field("account", m.t("Konto", "Account"))
            field("capabilities", m.t("Rechte", "Permissions"))
            ProviderPanel()
            field("credentialType", m.t("Schlüsseltyp", "Credential type"))
          }
          field("username", m.t("Benutzername", "Username"))
          Text(kind == "api" ? "API-Key" : m.t("Passwort", "Password")).font(.caption)
          HStack {
            if m.showPassword {
              TextField("", text: m.binding("password")).privacySensitive()
            } else {
              SecureField("", text: m.binding("password"))
            }
            Button {
              m.showPassword.toggle()
            } label: {
              Image(systemName: m.showPassword ? "eye.slash" : "eye")
            }
            .accessibilityLabel(m.t("Sichtbarkeit", "Visibility"))
            Button(m.t("Kopieren", "Copy")) { m.copy(m.values["password"] ?? "") }
          }
          if kind != "api" {
            Button(m.t("Passwort erzeugen", "Generate password")) { m.call("generate") }
          }
          SecureField("TOTP", text: m.binding("totpSecret"))
          if let secret = m.values["totpSecret"], !secret.isEmpty {
            Button(m.t("Einmalcode kopieren", "Copy one-time code")) {
              m.call("totp", ["secret": secret])
            }
          }
          Text(m.t("Notizen", "Notes")).font(.caption)
          TextEditor(text: m.binding("notes")).frame(minHeight: 90).privacySensitive()
        }.padding(4).textFieldStyle(.roundedBorder)
      }
      Divider()
      HStack {
        Button(m.t("Abbrechen", "Cancel")) { m.go(.home) }.keyboardShortcut(.cancelAction)
        Spacer()
        Button(m.t("Speichern", "Save")) { m.call("save", m.values) }
          .buttonStyle(.borderedProminent).tint(accent)
          .disabled(
            (m.values["title"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
      }
    }
  }
}
struct ImportReview: View {
  @EnvironmentObject var m: Desktop
  @State private var selected = Set<String>()
  var body: some View {
    let entries = m.info.preview ?? []
    Text(m.t("Import prüfen", "Review import")).font(.title2.bold())
    if m.info.incomplete == true {
      Text(m.t("Anzahl übersprungener Firefox-Zeilen unbekannt.", "Skipped Firefox row count unknown."))
    } else if let skipped = m.info.skipped, skipped > 0 {
      Text(m.t("Übersprungene Zeilen", "Skipped rows") + " · " + String(skipped))
    }
    Text(
      m.t(
        "Einträge werden hinzugefügt. Unverschlüsselte Quelldateien anschließend sicher entfernen.",
        "Entries will be added. Remove unencrypted source files afterwards."))
    List(entries) { item in
      Toggle(
        item.title,
        isOn: Binding(
          get: { selected.contains(item.id) },
          set: { yes in
            if yes { selected.insert(item.id) } else { selected.remove(item.id) }
          })
      ).lineLimit(1)
    }.onAppear { selected = Set(entries.map(\.id)) }
    HStack {
      Button(m.t("Abbrechen", "Cancel")) { m.call("cancel") }
      Button(m.t("Hinzufügen", "Add") + " (\(selected.count))") {
        if let bytes = try? JSONEncoder().encode(Array(selected)) {
          m.call("import", ["selected": String(decoding: bytes, as: UTF8.self)])
        }
      }.disabled(selected.isEmpty)
    }
  }
}
