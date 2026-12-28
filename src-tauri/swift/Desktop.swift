import SwiftUI
import WebKit

let accent = Color(red: 0.96, green: 0.59, blue: 0.77)
struct Outline: ButtonStyle {
    var selected = false
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.system(size: 12, weight: .medium))
            .foregroundStyle(selected ? accent : Color.primary)
            .padding(.horizontal, 10).frame(minHeight: 27)
            .background(.primary.opacity(configuration.isPressed ? 0.13 : selected ? 0.05 : 0.015))
            .clipShape(RoundedRectangle(cornerRadius: 7))
            .overlay(RoundedRectangle(cornerRadius: 7).stroke(accent.opacity(selected ? 0.5 : 0.22)))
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
    var local: Bool?, magnet: Bool?, tab: Section?
    var left = Panel.off, right = Panel.off
}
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

struct Workspace: View {
    @ObservedObject var desktop: Desktop
    var state: Presentation { desktop.state }
    var en: Bool { state.english }
    func switcher(_ left: Bool, width: CGFloat) -> some View {
        let title = left ? (en ? "Left Showbox" : "Showbox links") : (en ? "Right Showbox" : "Showbox rechts")
        return Button { desktop.send(left ? "links" : "rechts") } label: {
            Label(title, systemImage: left ? "sidebar.left" : "sidebar.right")
        }.buttonStyle(Outline(selected: left ? state.left.visible : state.right.visible))
            .disabled(width < 963).help(title)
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
                    HStack {
                        switcher(true, width: geo.size.width)
                        Spacer()
                        switcher(false, width: geo.size.width)
                    }.padding(.horizontal, 84)
                    Button { desktop.send("magnet") } label: {
                        Image(nsImage: FamilyWindowMagnet.icon).font(.system(size: 16, weight: .semibold))
                            .foregroundColor(state.magnet == true ? Color(red: 0.48,green: 0.85,blue: 0.65) : .secondary)
                            .frame(width: 40,height: 28).contentShape(Rectangle())
                    }.buttonStyle(.plain).disabled(state.magnet == nil)
                        .accessibilityLabel(en ? "Window magnet" : "Fenstermagnet")
                        .accessibilityValue(state.magnet == true ? "On" : "Off")
                        .help(en ? "Move Family windows together" : "Family-Fenster gemeinsam bewegen")
                }.frame(height: 36)
                FamilyHeader(open: { desktop.send("app-" + $0.rawValue) }, english: en, local: state.local,
                             server: nil, busy: state.busy,
                             notice: state.failed ? (en ? "Check app window" : "App-Fenster prüfen") : "",
                             reload: { desktop.send("refresh") })
                Divider()
                HStack(spacing: 0) {
                    if state.left.visible { panel("links", state.left) }
                    HStack(spacing: 5) {
                        if let tab = state.tab {
                            ForEach(Section.allCases, id: \.self) { item in
                                Button(item.name(en)) { desktop.send("tab-" + item.rawValue) }
                                    .buttonStyle(Outline(selected: tab == item))
                                    .accessibilityAddTraits(tab == item ? .isSelected : [])
                            }
                            Button { desktop.send("lock") } label: {
                                Label(en ? "Lock" : "Sperren", systemImage: "lock")
                            }.buttonStyle(Outline())
                        } else {
                            Label(en ? "Vault locked" : "Tresor gesperrt", systemImage: "lock.fill")
                                .font(.system(size: 12,weight: .medium)).foregroundStyle(.secondary)
                        }
                    }.frame(maxWidth: .infinity)
                    if state.right.visible { panel("rechts", state.right) }
                }.frame(height: 42)
                Divider()
            }
        }.disabled(state.modal).background(adaptiveHeader("1a1c20","ffffff")).preferredColorScheme(.dark).ignoresSafeArea(.container, edges: .top)
    }
}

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
