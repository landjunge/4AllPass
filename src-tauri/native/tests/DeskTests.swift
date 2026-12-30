import SwiftUI

// Synthetic events use window coordinates. CI displays can be smaller than
// the viewports under test. Only this invisible fixture may extend off screen.
private final class FixtureWindow: NSWindow {
  override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
    frameRect
  }
}

// AppKit control metrics vary across macOS versions. Observe only the
// layout of the actual picker, without changing its size or event handling.
struct EntryFilterFrame: PreferenceKey {
  static let defaultValue: [CGRect] = []
  static func reduce(value: inout [CGRect], nextValue: () -> [CGRect]) {
    value.append(contentsOf: nextValue())
  }
}

@main struct DeskTests {
  @MainActor static func main() {
    _ = NSApplication.shared
    NSApp.setActivationPolicy(.prohibited)
    Task { @MainActor in
      do { try await exercise(); fflush(stdout); exit(0) }
      catch { print("FAIL",error); fflush(stdout); exit(1) }
    }
    NSApp.run()
    exit(1)
  }
  @MainActor static func exercise() async throws {
    setenv("AP4_SWIFT_TEST", "1", 1)
    let job = Offer.Request(id: String(repeating: "a", count: 32), version: "kiros-cli-owner-v1",
                            model: "particle-ai/particle-1:free", prompt: "private input")
    let proof = Offer.Worker(principal: "owner", agent: "worker", task: "task-42", expires: 1)
    let cli = Offer(worker: nil, offer: "1", request: job)
    let worker = Offer(worker: proof, offer: "2", request: job)
    precondition(cli.reference == "KirOS CLI · " + job.model + " · " + job.id)
    precondition(worker.reference == "KiraBridge Worker · task-42 · " + job.model + " · " + job.id)
    let dir = Bundle.main.bundleURL
    let engine = try Engine(
      script: Embedded.VaultService,
      transport: { _ in
        #"{"status":200,"body":"{\"status\":\"ok\",\"database\":true}"}"#
      }, storage: { _, _ in "{}" })
    var switches = [String]()
    var magnet = true
    let model = Desktop(engine: engine, host: { op, target in
      if op == "switch" {
        precondition(!Thread.isMainThread)
        DispatchQueue.main.sync { switches.append(target) }
        return target == "unconfirmed" ? "false" : "true"
      }
      if op == "state" { return String(magnet) }
      if op == "magnet" { magnet.toggle(); return String(magnet) }
      if op == "autostart" { return String(target == "on") }
      if op == "profiles" { return #"[{"id":"test","name":"Fixture","installed":true,"profiles":[{"id":"user","name":"Test"}]}]"# }
      return "[]"
    })
    let window = FixtureWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1256, height: 780),
      styleMask: [.titled, .closable, .resizable, .fullSizeContentView], backing: .buffered,
      defer: false)
    window.titlebarAppearsTransparent = true
    window.titleVisibility = .hidden
    var filterFrames = [CGRect]()
    let root = NSHostingView(rootView: Desk(model: model)
      .onPreferenceChange(EntryFilterFrame.self) { filterFrames = $0 })
    if #available(macOS 13.3, *) { root.safeAreaRegions = [] }
    window.contentView = root
    window.alphaValue = 0
    window.orderFrontRegardless()
    window.setContentSize(NSSize(width: 1256, height: 780))
    defer { window.orderOut(nil) }
    func snap(_ name: String) async throws {
      try await Task.sleep(nanoseconds: 500_000_000)
      root.layoutSubtreeIfNeeded()
      guard let img = root.bitmapImageRepForCachingDisplay(in: root.bounds) else {
        throw Engine.Failure.startup
      }
      root.cacheDisplay(in: root.bounds, to: img)
      try img.representation(using: .png, properties: [:])?.write(
        to: dir.appendingPathComponent(name + ".png"))
      print("captured", name, root.bounds.width, root.bounds.height)
      fflush(stdout)
    }
    func click(_ x: CGFloat, _ y: CGFloat) async throws {
      func mouse(_ type: NSEvent.EventType) throws -> NSEvent {
        guard let e = NSEvent.mouseEvent(
            with: type, location: NSPoint(x: x, y: root.bounds.height - y), modifierFlags: [],
            timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
            context: nil, eventNumber: 1, clickCount: 1, pressure: 1)
        else { throw Engine.Failure.startup }
        return e
      }
      // AppKit controls can synchronously track mouse-up inside mouseDown.
      let down = try mouse(.leftMouseDown)
      let up = try mouse(.leftMouseUp)
      NSApp.postEvent(up, atStart: true)
      window.sendEvent(down)
      if let pending = NSApp.nextEvent(matching: .leftMouseUp, until: .distantPast,
                                        inMode: .default, dequeue: true) {
        window.sendEvent(pending)
      }
      try await Task.sleep(nanoseconds: 200_000_000)
    }
    try await snap("login")
    precondition(root.bounds.size == NSSize(width: 1256, height: 780))
    guard model.state.local == true, Catalog.bundled?.films.count == 156 else {
      throw Engine.Failure.startup
    }
    precondition(!model.left && !model.right && !model.auto && !model.storyRunning)
    try await click(628, 19)
    precondition(model.state.magnet == false)
    try await click(628, 19)
    precondition(model.state.magnet == true)
    model.state.local = nil
    try await click(212, 74)
    guard model.state.local == true else {print("reload missed");exit(1)}
    precondition(model.state.server == nil)
    var remoteUp = true
    var routeMemory = [String:String]()
    let remoteEngine = try Engine(script: Embedded.VaultService, transport: { _ in
      preconditionFailure("Unexpected local account request")
    }, storage: { key, raw in
      if !raw.isEmpty { routeMemory[key] = raw }
      return routeMemory[key] ?? "{}"
    }, remote: { raw in
      precondition(raw.contains("health"))
      return remoteUp ? #"{"status":200,"body":"{\"status\":\"ok\",\"database\":true,\"redis\":true}"}"# : nil
    })
    let routed = Desktop(engine: remoteEngine, host: { op, data in
      guard op == "api" else { return "false" }
      precondition(data.contains("/api/v1/health") && !data.contains("Authorization"))
      return #"{"status":200,"body":"{\"status\":\"ok\",\"database\":true}"}"#
    })
    routed.call("endpoint", ["origin":"https://vault.example.org"])
    for _ in 0..<100 where routed.state.busy { try await Task.sleep(nanoseconds: 20_000_000) }
    precondition(routed.state.server == true && routed.state.local == true)
    remoteUp = false
    routed.send("refresh")
    for _ in 0..<100 where routed.state.busy { try await Task.sleep(nanoseconds: 20_000_000) }
    precondition(routed.state.server == false && routed.state.local == true)
    print("PASS independent remote and local status")
    try await click(1158, 19)
    precondition(model.state.tab == nil && model.page == .login)
    try await click(1121, 19)
    precondition(model.state.english)
    try await click(1121, 19)
    precondition(!model.state.english)
    for (i,product) in HeaderProduct.allCases.enumerated() {
      for (x,y) in [(508+i*48,72),(343+i*114,118)] {
        try await click(CGFloat(x),CGFloat(y))
        guard switches.last == product.rawValue else { print("miss",x,y);exit(1) }
      }
    }
    precondition(switches.count == 12)
    model.send("app-unconfirmed")
    try await Task.sleep(nanoseconds: 300_000_000)
    precondition(!model.switching && model.state.failed)
    model.state.failed = false
    print("PASS 12 Family targets, failed switch, magnet, language and reload")
    try await click(1195, 19)
    try await click(1232, 19)
    guard model.left && model.right else { print("showbox failed");exit(1) }
    try await snap("panels")
    for (x, y, side, value) in [
      (180, 191, 0, false), (110, 191, 0, true), (1140, 191, 1, false), (1070, 191, 1, true),
    ] {
      try await click(CGFloat(x), CGFloat(y))
      guard (side == 0 ? model.leftMedia : model.rightMedia) == value else {
        print("selector missed", x)
        exit(1)
      }
    }
    for side in 0..<2 {
      for i in [1, 2, 3, 4, 5, 0] {
        let x = CGFloat(58 + (side * 963) + (i % 3) * 88)
        try await click(x, CGFloat(225 + (i / 3) * 33))
        guard model.tabs[side] == i else {
          print("media missed", x, i)
          exit(1)
        }
      }
    }
    try await click(102, 542)
    guard model.storyRunning else {print("play missed"); exit(1)}
    try await click(102, 542)
    guard !model.storyRunning else {print("pause missed"); exit(1)}
    print("PASS 12 media targets, manual play/pause and 4 display selectors")
    try await click(1195, 19)
    try await click(1232, 19)
    precondition(!model.storyRunning && !model.left && !model.right)
    try await click(505, 561)
    guard model.page == .register else { print("register missed"); exit(1) }
    try await snap("register")
    try await click(490, 583)
    guard model.page == .login else { print("login missed"); exit(1) }
    model.info.authenticated = true
    model.info.open = true
    model.info.rows = [
      Row(id: "test", title: "Beispiel", kind: "web", deleted: false, favorite: true)
    ]
    model.state.tab = .entries
    model.go(.home)
    try await snap("entries")
    model.tabs = [0, 0]
    for (x, tab) in [(566, Section.browser), (690, .access), (1158, .settings), (443, .entries)] {
      try await click(CGFloat(x), tab == .settings ? 19 : 158)
      guard model.state.tab == tab else {
        print("miss", x)
        exit(1)
      }
      try await snap(tab.rawValue)
    }
    let filters = ["all", "web", "api", "sftp", "★"]
    precondition(model.filter == "all")
    for index in [1, 2, 3, 4, 0] {
      guard filterFrames.count == 1, let frame = filterFrames.first,
            !frame.isEmpty, root.bounds.contains(frame), frame.minY > 171 else {
        print("invalid filter frame", filterFrames)
        exit(1)
      }
      let x = frame.minX + (CGFloat(index) + 0.5) * frame.width / CGFloat(filters.count)
      try await click(x, frame.midY)
      guard model.filter == filters[index] else {
        print("filter missed", filters[index], frame, "actual", model.filter)
        exit(1)
      }
    }
    print("PASS five entry filter mouse targets", filterFrames)
    for width in [800, 820, 1256, 1440] {
      window.setContentSize(NSSize(width: width, height: 780))
      model.go(.editor)
      model.values = ["title": "Beispiel", "kind": "api", "password": "fixture"]
      try await snap("edit-\(width)")
      precondition(root.bounds.size == NSSize(width: width, height: 780))
    }
    try await click(55, 750)
    guard model.page == .home else { print("cancel missed"); exit(1) }
    model.go(.editor)
    model.values = ["title":"Fixture"]
    try await click(root.bounds.midX + 184, 154)
    guard model.values.isEmpty, !model.info.open else { throw Engine.Failure.invalidReply }
    print("PASS SwiftUI mouse targets and lock")
  }
}
