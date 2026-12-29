import CryptoKit
import SwiftUI

struct ProviderResult: Decodable {
  let id, status: String
  let scopeHint: String?
}
struct Offer: Decodable {
  struct Request: Decodable { let id, version, model, prompt: String }
  struct Worker: Decodable {
    let principal, agent, task: String
    let expires: Int
  }
  let worker: Worker?
  let offer: String
  let request: Request

  var reference: String {
    let source = worker.map { "KiraBridge Worker · " + $0.task } ?? "KirOS CLI"
    return source + " · " + request.model + " · " + request.id
  }
}

extension Desktop {
  func ownerAction(_ action: String, _ data: String, then: @escaping (String?) -> Void) {
    guard !state.busy, info.open, page == .editor else { return }
    let ticket = epoch
    state.busy = true
    queue.async { [self, host] in
      let raw = host(action, data)
      DispatchQueue.main.async {
        guard self.epoch == ticket, self.info.open, self.page == .editor else { return }
        self.state.busy = false
        then(raw)
      }
    }
  }
  var accountRef: String? {
    guard let original = savedAPI, original["id"] == values["id"],
      original["password"] == values["password"], original["provider"] == values["provider"],
      let id = values["id"], values["password"]?.hasPrefix("sk-or-") == true,
      let rev = info.revision, let vault = info.selected,
      let data = try? JSONSerialization.data(
        withJSONObject: ["openrouter-v1", vault, rev, id], options: .withoutEscapingSlashes)
    else { return nil }
    return "4allpass:" + SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }
}
struct ProviderPanel: View {
  @EnvironmentObject var m: Desktop
  @State private var confirm = ""
  @State private var result = ""
  @State private var account: String?
  @State private var offer: Offer?
  @State private var request = ""
  @State private var signedWorker = false
  @State private var waiting = false
  @State private var daily = false
  @State private var due = Date.distantFuture
  var provider: String {
    (m.values["provider"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  }
  func clear() {
    waiting = false
    account = nil
    offer = nil
    daily = false
    result = ""
  }
  func json<T: Encodable>(_ value: T) -> String {
    guard let bytes = try? JSONEncoder().encode(value) else { return "" }
    return String(decoding: bytes, as: UTF8.self)
  }
  func parse<T: Decodable>(_ raw: String?, _ type: T.Type) -> T? {
    guard let raw else { return nil }
    return try? JSONDecoder().decode(type, from: Data(raw.utf8))
  }
  func check() {
    clear()
    guard let id = m.values["id"], let key = m.values["password"], !key.isEmpty else { return }
    let selected = provider
    m.ownerAction("provider-status", json(["providerId": selected, "id": id, "key": key])) { raw in
      guard let response = parse(raw, ProviderResult.self), response.id == id, provider == selected
      else {
        result = m.t("Nicht bestätigt", "Unconfirmed")
        return
      }
      result = selected + " · " + response.status
      if response.status == "valid" && selected == "openrouter" { account = m.accountRef }
    }
  }
  func finish(_ id: String, _ ref: String, reviewed: Offer?) {
    guard account == ref, ref == m.accountRef, let key = m.values["password"] else { return }
    guard reviewed == nil || reviewed?.offer == id else { return }
    let reference = reviewed?.reference ?? m.t("Tagesprüfung", "Daily review") + " · deepseek/deepseek-v4.1-flash"
    m.ownerAction(reviewed != nil ? "cli-finish" : "daily-finish", json([id, ref, key])) { raw in
      let settled = parse(raw, String.self) == "settled"
      let outcome =
        settled
        ? m.t("Abgerechnet und beantwortet", "Settled and answered")
        : m.t(
          "Nicht bestätigt. In KirOS und TollGate prüfen.", "Unconfirmed. Check KirOS and TollGate."
        )
      result = reference + "\n" + outcome
      if !settled { daily = false }
      due = Date().addingTimeInterval(3600)
    }
  }
  func review(_ ref: String) {
    guard daily, account == ref, ref == m.accountRef, !m.state.busy else { return }
    m.ownerAction("daily-offer", ref) { raw in
      guard daily, let id = parse(raw, String.self) else {
        daily = false
        result = m.t("Prüfung pausiert", "Review paused")
        return
      }
      if id == "idle" || id == "done" {
        due = Date().addingTimeInterval(id == "idle" ? 900 : 3600)
        result =
          id == "idle" ? m.t("Wartet auf Auftrag", "Waiting for order") : m.t("Tagesprüfung erledigt", "Daily review complete")
      } else if UInt64(id) != nil {
        finish(id, ref, reviewed: nil)
      } else {
        daily = false
      }
    }
  }
  func reviewRequest(_ ref: String) {
    let candidate = request
    let worker = signedWorker
    result = ""
    m.ownerAction(worker ? "worker-offer" : "cli-offer", json([ref, candidate])) { raw in
      guard let item = parse(raw, Offer.self), item.request.id == candidate, request == candidate,
        signedWorker == worker, (item.worker != nil) == worker,
        (item.request.version == "kiros-cli-owner-v1" || (!worker && item.request.version == "kiros-cli-flash-v2")),
        account == ref, ref == m.accountRef
      else {
        result = m.t("Nicht verfügbar", "Unavailable")
        return
      }
      offer = item
    }
  }

  // Observe only new lookup IDs. The packaged verifier authenticates the
  // signed decision. Only the separate confirmation button can dispatch.
  @MainActor func waitForWorker(_ ref: String) async {
    guard waiting else { return }
    let inbox = FileManager.default.homeDirectoryForCurrentUser
      .appendingPathComponent(".local/share/kiros/cli-gate/worker-requests")
    let since = Date()
    while !Task.isCancelled && waiting && signedWorker && offer == nil &&
        ref == account && ref == m.accountRef && Date().timeIntervalSince(since) < 300 {
      if !m.state.busy {
        let entries = (try? FileManager.default.contentsOfDirectory(at: inbox,
          includingPropertiesForKeys: nil)) ?? []
        let ids = entries.compactMap { folder -> String? in
          let name = folder.lastPathComponent
          guard name.count == 32, name.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil,
            let attrs = try? folder.appendingPathComponent("decision.json")
              .resourceValues(forKeys: [.creationDateKey, .fileSizeKey]),
            let date = attrs.creationDate, date >= since, (attrs.fileSize ?? 0) > 0 else { return nil }
          return name
        }
        if ids.count > 1 {
          result = m.t("Mehrere Aufträge. ID auswählen.", "Multiple requests. Select an ID.")
          break
        }
        if let id = ids.first {
          waiting = false
          request = id
          reviewRequest(ref)
          return
        }
      }
      do { try await Task.sleep(nanoseconds: 750_000_000) } catch { return }
    }
    if !Task.isCancelled { waiting = false }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      if ["github", "stripe", "openai"].contains(provider) {
        Button(m.t("Schlüsselseite öffnen", "Open key page")) {
          _ = m.host("provider-page", provider)
        }
      }
      if m.values["id"] == nil && provider == "openrouter" {
        Button(m.t("Aus OpenCode übernehmen", "Import from OpenCode")) { confirm = "import" }
      }
      if ["github", "stripe", "openai", "openrouter"].contains(provider), m.values["id"] != nil {
        Button(m.t("Schlüssel prüfen", "Check key")) { confirm = "check" }
      }
      if !result.isEmpty { Text(verbatim: result).font(.caption).textSelection(.enabled) }
      if let ref = account, ref == m.accountRef {
        DisclosureGroup("KirOS · CLI / KiraBridge") {
          Picker(m.t("Quelle", "Source"), selection: $signedWorker) {
            Text("KirOS CLI").tag(false)
            Text("KiraBridge Worker").tag(true)
          }.pickerStyle(.segmented).disabled(offer != nil || m.state.busy)
            .onChange(of: signedWorker) { _ in waiting = false; request = "" }
          TextField(m.t("Auftrags-ID", "Request ID"), text: $request).disabled(offer != nil || waiting || m.state.busy)
            .onChange(of: request) { _ in result = "" }
          if let item = offer {
            if let proof = item.worker {
              Text(verbatim: "KiraBridge · " + proof.principal + " · " + proof.agent)
              Text(verbatim: proof.task).font(.caption)
            }
            Text(item.request.model).bold()
            if item.request.version == "kiros-cli-flash-v2" {
              Text(m.t("TollGate · höchstens 0,0005 USD pro Auftrag", "TollGate · up to USD 0.0005 per request"))
                .font(.caption)
            }
            Text(verbatim: item.request.prompt).textSelection(.enabled)
            Button(m.t("Genau diesen Auftrag ausführen", "Run this exact request")) {
              offer = nil
              finish(item.offer, ref, reviewed: item)
            }
            Button(m.t("Ablehnen", "Decline")) {
              offer = nil
              m.ownerAction("cli-cancel", json([ref, item.offer])) { _ in }
            }
          } else {
            if signedWorker {
              Button(waiting ? m.t("Warten beenden", "Stop waiting") :
                     m.t("Auf Worker-Auftrag warten", "Wait for worker request")) {
                request = ""
                result = ""
                waiting.toggle()
              }.disabled(m.state.busy || daily)
                .task(id: waiting) { await waitForWorker(ref) }
                .onDisappear { waiting = false }
            }
            Button(m.t("Auftrag ansehen", "Review request")) {
              reviewRequest(ref)
            }.disabled(waiting || request.range(of: "^[a-f0-9]{32}$", options: .regularExpression) == nil)
          }
        }
        Text(
          m.t(
            "Täglicher TollGate-Preisvergleich über OpenRouter, DeepSeek V4.1 Flash. Maximal 0,0005 USD pro Auftrag im vorhandenen Budget, solange der Editor offen ist.",
            "Daily TollGate price comparison via OpenRouter and DeepSeek V4.1 Flash. At most USD 0.0005 per review within budget while this editor stays open."
          )
        ).font(.caption)
        Button(
          daily ? m.t("Pausieren", "Pause") : m.t("Tagesprüfung erlauben", "Allow daily review")
        ) {
          daily.toggle()
          if daily { review(ref) }
        }.disabled(waiting || offer != nil || m.state.busy).onReceive(Timer.publish(every: 30, on: .main, in: .common).autoconnect()) { now in
          if daily && now >= due { review(ref) }
        }
      }
    }.onChange(of: m.values["password"]) { _ in clear() }.onChange(of: provider) { _ in clear() }
      .alert(
        confirm == "import"
          ? m.t(
            "Aktiven OpenCode-Schlüssel bei OpenRouter prüfen und in den Entwurf übernehmen?",
            "Verify active OpenCode key with OpenRouter and import into draft?")
          : m.t(
            "Schlüssel direkt bei diesem Anbieter prüfen?", "Check key directly with this provider?"
          ) + " " + provider,
        isPresented: Binding(get: { !confirm.isEmpty }, set: { if !$0 { confirm = "" } }),
        presenting: confirm
      ) { action in
        Button(m.t("Bestätigen", "Confirm")) {
          if action == "import" {
            m.ownerAction("opencode", "") { raw in
              if let key = parse(raw, String.self) {
                m.values["password"] = key
              } else {
                result = m.t("Nicht verfügbar", "Unavailable")
              }
            }
          } else {
            check()
          }
        }
        Button(m.t("Abbrechen", "Cancel"), role: .cancel) {}
      }
  }
}
