import SwiftUI

typealias NativeRequest = @convention(c) (UnsafePointer<CChar>, UnsafePointer<CChar>) ->
  UnsafeMutablePointer<CChar>?
typealias NativeRelease = @convention(c) (UnsafeMutablePointer<CChar>) -> Void
@_cdecl("ap4_native_lock")
func lockNativeDesk() {
  DispatchQueue.main.async {
    NotificationCenter.default.post(name: Notification.Name("4AllPassLock"), object: nil)
  }
}

@_cdecl("ap4_native")
@MainActor func mountNative(
  _ pointer: UnsafeMutableRawPointer, _ request: NativeRequest, _ release: NativeRelease
) -> Bool {
  let window = Unmanaged<NSWindow>.fromOpaque(pointer).takeUnretainedValue()
  func invoke(_ kind: String, _ data: String) -> String? {
    guard !data.utf8.contains(0), let ptr = request(kind, data) else { return nil }
    defer { release(ptr) }
    return String(validatingUTF8: ptr)
  }
  do {
    let profile = try Profile(home: FileManager.default.homeDirectoryForCurrentUser)
    let engine = try Engine(
      script: Embedded.VaultService,
      transport: {
        guard profile.endpoint.isEmpty else { return "{}" }
        return invoke("api", $0) ?? "{}"
      }, storage: profile.store, remote: { Endpoint().send($0, origin: profile.endpoint) })
    let model = Desktop(engine: engine, host: invoke)
    model.endpoint = profile.endpoint
    model.statusOrigin = PrivateServerStatus.origin(home: FileManager.default.homeDirectoryForCurrentUser)
    let host = NSHostingView(rootView: Desk(model: model))
    if #available(macOS 13.3, *) { host.safeAreaRegions = [] }
    window.identifier = NSUserInterfaceItemIdentifier("fourallpass-native-desk")
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.styleMask.insert(.fullSizeContentView)
    window.sharingType = .none
    window.isRestorable = false
    window.contentView = host
    return true
  } catch {
    let alert = NSAlert()
    alert.messageText = "4AllPass"
    alert.informativeText = (error as? Profile.Invalid)?.guidance
      ?? "4AllPass konnte nicht sicher starten. Profil nicht löschen.\n4AllPass could not start safely. Do not delete the profile."
    alert.runModal()
    return false
  }
}
