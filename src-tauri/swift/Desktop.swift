import SwiftUI
#if !NATIVE_DESK
import WebKit
#endif

let accent = adaptiveHeader("6be4f2", "006874")
struct Outline: ButtonStyle {
    var selected = false
    var toolbar = false
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.system(size: 12, weight: .medium))
            .foregroundStyle(selected ? accent : Color.primary)
            .padding(.horizontal, 10).frame(minHeight: 27)
            .frame(width: toolbar ? 118 : nil)
            .background(configuration.isPressed ? adaptiveHeader("353940", "c3cad4")
                        : adaptiveHeader("25282e", "dce1e8"))
            .clipShape(RoundedRectangle(cornerRadius: 5))
            .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(selected ? accent.opacity(0.5) : adaptiveHeader("808996","687381")))
            .opacity(enabled ? 1 : 0.45).contentShape(Rectangle())
    }
}

// Only presentation state crosses the WK boundary. No vault fields, identifiers,
// authentication objects, URLs or dynamic selectors are accepted.
struct Panel: Decodable, Equatable {
    let visible, enabled, playing: Bool
    static let off = Panel(visible: false, enabled: false, playing: false)
}
enum Section: String, CaseIterable, Decodable {
    case entries, browser, access, settings
    static var toolbarItems: [Section] {
#if NATIVE_DESK
        return [.entries, .browser, .access]
#else
        return allCases
#endif
    }
    func name(_ en: Bool) -> String {
        switch self {
        case .entries: return en ? "Vault" : "Tresor"
        case .browser: return "Browser"
        case .access: return en ? "Access" : "Zugriff"
        case .settings: return en ? "Settings" : "Einstellungen"
        }
    }
}
struct Presentation: Decodable, Equatable {
    var english = false, busy = false, modal = false, failed = false
    var local: Bool?, server: Bool?, magnet: Bool?, tab: Section?
    var left = Panel.off, right = Panel.off
}
#if !NATIVE_DESK
@MainActor
final class Desktop: NSObject, ObservableObject, WKScriptMessageHandler {
    @Published var state = Presentation()
    weak var web: WKWebView?
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.webView === web,
              message.frameInfo.request.url?.scheme == "tauri", message.frameInfo.request.url?.host == "localhost",
              let body = message.body as? String, body.utf8.count < 512,
              let next = try? JSONDecoder().decode(Presentation.self, from: Data(body.utf8)),
              next != state else { return }
        state = next
    }
    func send(_ action: String) {
        guard let web, !state.modal else { return }
        web.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('ap4-action',{detail:action}))",
                                arguments: ["action":action], in: nil, in: .page, completionHandler: nil)
    }
}

#endif
struct Workspace: View {
    @ObservedObject var desktop: Desktop
    var state: Presentation { desktop.state }
    var en: Bool { state.english }
    func switcher(_ left: Bool, width: CGFloat) -> some View {
        let title = left ? (en ? "Left Showbox" : "Showbox links") : (en ? "Right Showbox" : "Showbox rechts")
        return Button { desktop.send(left ? "links" : "rechts") } label: {
#if NATIVE_DESK
            Image(systemName: left ? "sidebar.left" : "sidebar.right")
                .font(.system(size: 18)).frame(width: 32, height: 30).contentShape(Rectangle())
                .foregroundColor((left ? state.left.visible : state.right.visible) ? accent : .secondary)
                .accessibilityLabel(title)
#else
            Label(title, systemImage: left ? "sidebar.left" : "sidebar.right")
#endif
        }
#if NATIVE_DESK
        .buttonStyle(.plain).disabled(width < (desktop.info.open ? 1090 : 963)).help(title)
        .accessibilityIdentifier(left ? "fourallpass-showbox-left" : "fourallpass-showbox-right")
        .accessibilityValue((left ? state.left.visible : state.right.visible) ? "On" : "Off")
#else
        .buttonStyle(Outline(selected: left ? state.left.visible : state.right.visible))
            .disabled(width < 963).help(title)
#endif
    }
    func panel(_ side: String, _ panel: Panel) -> some View {
        HStack(spacing: 5) {
            Button("Showbox") { desktop.send(side + "-media") }
                .buttonStyle(Outline(selected: panel.playing)).disabled(!panel.enabled)
            Button(en ? "Display" : "Anzeige") { desktop.send(side + "-settings") }
                .buttonStyle(Outline(selected: !panel.playing))
        }.frame(width: 293)
    }
    var body: some View {
        GeometryReader { geo in
            VStack(spacing: 0) {
                ZStack {
#if NATIVE_DESK
                    HStack(spacing: 5) {
                        Spacer()
                        Button { desktop.state.english.toggle() } label: {
                            Image(systemName: "globe").font(.system(size: 17))
                                .frame(width: 32, height: 30).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).foregroundColor(.secondary)
                        .accessibilityIdentifier("fourallpass-language-toggle")
                        .accessibilityLabel(en ? "Auf Deutsch umstellen" : "Switch to English")
                        .help(en ? "Auf Deutsch umstellen" : "Switch to English")
                        Button { desktop.send("tab-settings") } label: {
                            Image(systemName: "gearshape").font(.system(size: 18))
                                .frame(width: 32, height: 30).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).foregroundColor(state.tab == .settings ? accent : .secondary)
                        .accessibilityIdentifier("fourallpass-section-settings")
                        .accessibilityLabel(en ? "4AllPass · Settings" : "4AllPass · Einstellungen")
                        .accessibilityAddTraits(state.tab == .settings ? .isSelected : [])
                        .help(Section.settings.name(en))
                        .disabled(desktop.page != .home || state.busy || !desktop.info.open)
                        switcher(true, width: geo.size.width)
                        switcher(false, width: geo.size.width)
                    }.padding(.trailing, 8)
#else
                    HStack {
                        switcher(true, width: geo.size.width)
                        Spacer()
                        switcher(false, width: geo.size.width)
                    }.padding(.horizontal, 84)
#endif
                    Button { desktop.send("magnet") } label: {
                        Image(nsImage: FamilyWindowMagnet.icon).font(.system(size: 16, weight: .semibold))
                            .foregroundColor(state.magnet == true ? Color(red: 0.48,green: 0.85,blue: 0.65) : .secondary)
                            .frame(width: 40,height: 28).contentShape(Rectangle())
                    }.buttonStyle(.plain).disabled(state.magnet == nil)
                        .accessibilityLabel(en ? "Window magnet" : "Fenstermagnet")
                        .accessibilityValue(state.magnet == true ? "On" : "Off")
                        .help(en ? "Move Family windows together" : "Family-Fenster gemeinsam bewegen")
                }
#if NATIVE_DESK
                .frame(height: 38).background(adaptiveHeader("151515", "ffffff"))
#else
                .frame(height: 36)
#endif
                FamilyHeader(open: { desktop.send("app-" + $0.rawValue) }, english: en, local: state.local,
                             server: state.server, busy: state.busy,
                             notice: state.failed ? (en ? "Check app window" : "App-Fenster prüfen") : "",
                             reload: { desktop.send("refresh") })
                Divider()
                HStack(spacing: 0) {
#if !NATIVE_DESK
                    if state.left.visible { panel("links", state.left) }
#endif
                    HStack(spacing: 5) {
                        if let tab = state.tab {
                            ForEach(Section.toolbarItems, id: \.self) { item in
                                Button(item.name(en)) { desktop.send("tab-" + item.rawValue) }
#if NATIVE_DESK
                                    .buttonStyle(Outline(selected: tab == item, toolbar: true))
                                    .accessibilityIdentifier("fourallpass-section-" + item.rawValue)
                                    .accessibilityLabel("4AllPass · " + item.name(en))
                                    .disabled(desktop.page != .home || state.busy || !desktop.info.open)
#else
                                    .buttonStyle(Outline(selected: tab == item))
#endif
                                    .accessibilityAddTraits(tab == item ? .isSelected : [])
                            }
                            Button { desktop.send("lock") } label: {
                                Label(en ? "Lock" : "Sperren", systemImage: "lock")
                            }
#if NATIVE_DESK
                            .buttonStyle(Outline(toolbar: true))
                            .accessibilityIdentifier("fourallpass-vault-lock-action")
                            .accessibilityLabel(en ? "4AllPass · Lock" : "4AllPass · Sperren")
#else
                            .buttonStyle(Outline())
#endif
                        } else {
                            Label(en ? "Vault locked" : "Tresor gesperrt", systemImage: "lock.fill")
                                .font(.system(size: 12,weight: .medium)).foregroundStyle(.secondary)
                        }
                    }.frame(maxWidth: .infinity)
#if NATIVE_DESK
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("fourallpass-vault-lock-status")
                    .accessibilityLabel(desktop.lockLabel)
#endif
#if !NATIVE_DESK
                    if state.right.visible { panel("rechts", state.right) }
#endif
                }
#if NATIVE_DESK
                .frame(height: 31)
#else
                .frame(height: 42)
#endif
                Divider()
            }
        }.disabled(state.modal).background(adaptiveHeader("1a1c20","ffffff")).preferredColorScheme(.dark).ignoresSafeArea(.container, edges: .top)
    }
}

#if !NATIVE_DESK
@_cdecl("ap4_mount")
@MainActor func mount(_ ptr: UnsafeMutableRawPointer) {
    let web = Unmanaged<WKWebView>.fromOpaque(ptr).takeUnretainedValue()
    guard let parent = web.superview else { return }
    let desktop = Desktop()
    desktop.web = web
    let host = NSHostingView(rootView: Workspace(desktop: desktop))
    // The first row already reserves space for the transparent title bar.
    if #available(macOS 13.3, *) { host.safeAreaRegions = [] }
    parent.addSubview(host)
    host.translatesAutoresizingMaskIntoConstraints = false
    web.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([
        host.topAnchor.constraint(equalTo: parent.topAnchor),
        host.leadingAnchor.constraint(equalTo: parent.leadingAnchor),
        host.trailingAnchor.constraint(equalTo: parent.trailingAnchor),
        host.heightAnchor.constraint(equalToConstant: 180),
        web.topAnchor.constraint(equalTo: host.bottomAnchor),
        web.leadingAnchor.constraint(equalTo: parent.leadingAnchor),
        web.trailingAnchor.constraint(equalTo: parent.trailingAnchor),
        web.bottomAnchor.constraint(equalTo: parent.bottomAnchor)
    ])
    web.configuration.userContentController.add(desktop, name: "ap4Presentation")
    web.evaluateJavaScript("window.dispatchEvent(new Event('ap4-mounted'))")
}

#endif
// Artwork only. The existing Rust magnet remains the single frame owner.
enum FamilyWindowMagnet {
    static let bundleIDs: [String: String] = [
        "kirabridge": "de.netzwerkpunkt.kirabridge",
        "threaddesk": "de.netzwerkpunkt.threaddesk.tauri",
        "4allpass": "de.netzwerkpunkt.fourallpass",
        "tollgate": "de.netzwerkpunkt.tollgate",
        "agent-authority": "de.agentauthority.observer",
        "kiros": "de.netzwerkpunkt.kiros",
    ]

    static let icon: NSImage = {
        let image = NSImage(size: NSSize(width: 17, height: 17), flipped: false) { _ in
            let path = NSBezierPath()
            path.move(to: NSPoint(x: 4, y: 10.5))
            path.line(to: NSPoint(x: 4, y: 6.5))
            path.curve(to: NSPoint(x: 13, y: 6.5),
                       controlPoint1: NSPoint(x: 4, y: 0.5), controlPoint2: NSPoint(x: 13, y: 0.5))
            path.line(to: NSPoint(x: 13, y: 10.5))
            for x in [4.0, 13.0] {
                path.move(to: NSPoint(x: x, y: 13.1))
                path.line(to: NSPoint(x: x, y: 15))
            }
            path.lineWidth = 2
            path.lineCapStyle = .round
            NSColor.black.setStroke()
            path.stroke()
            return true
        }
        image.isTemplate = true
        return image
    }()

}
