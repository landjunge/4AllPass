import SwiftUI
import WebKit

final class Fixture: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let html = """
        <script>
        window.addEventListener('ap4-action', e => window.action = e.detail)
        const state = {english:false, busy:false, modal:false, failed:false, tab:"entries",
          left:{visible:true,enabled:true,playing:true},right:{visible:true,enabled:true,playing:false},
          local:true,magnet:true}
        function publish() { webkit.messageHandlers.ap4Presentation.postMessage(JSON.stringify(state)) }
        publish()
        </script>
        """
        let data = Data(html.utf8)
        task.didReceive(URLResponse(url: task.request.url!, mimeType:"text/html",
                                    expectedContentLength:data.count, textEncodingName:"utf-8"))
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
@main
struct Test {
    @MainActor static func main() async throws {
        setenv("AP4_SWIFT_TEST","1",1)
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.prohibited)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(Fixture(), forURLScheme: "tauri")
        let frame = NSRect(x:0,y:0,width:1256,height:780)
        let web = WKWebView(frame:frame,configuration:config)
        let window = NSWindow(contentRect:frame,styleMask:[.titled, .closable, .resizable, .miniaturizable, .fullSizeContentView],backing:.buffered,defer:false)
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        let root = window.contentView!
        root.addSubview(web)
        mount(Unmanaged.passUnretained(web).toOpaque())
        let host = root.subviews.compactMap { $0 as? NSHostingView<Workspace> }.first!
        let desktop = host.rootView.desktop
        window.alphaValue = 0
        window.orderFrontRegardless()
        defer { window.orderOut(nil) }
        web.load(URLRequest(url:URL(string:"tauri://localhost/")!))
        for _ in 0..<200 where desktop.state.tab == nil {
            try await Task.sleep(nanoseconds:50_000_000)
        }
        guard desktop.state.tab == .entries, desktop.state.left.playing, desktop.state.magnet == true
        else { print("presentation unavailable"); exit(1) }
        try await Task.sleep(nanoseconds:500_000_000)
        if let folder = ProcessInfo.processInfo.environment["AP4_CAPTURE"] {
            root.layoutSubtreeIfNeeded()
            host.displayIfNeeded()
            let image = host.bitmapImageRepForCachingDisplay(in:host.bounds)!
            host.cacheDisplay(in:host.bounds,to:image)
            try image.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder + "/header.png"))
        }
        for width in [1256, 1440, 820] {
            window.setContentSize(NSSize(width:width,height:780))
            root.layoutSubtreeIfNeeded()
            precondition(host.frame.height == 180 && web.frame.height == 600)
            precondition(web.frame.width == CGFloat(width) && !host.frame.intersects(web.frame))
        }
        window.setContentSize(frame.size)
        root.layoutSubtreeIfNeeded()
        try await Task.sleep(nanoseconds:250_000_000)
        // Route only to this fixture window, without moving the system pointer.
        var checks: [(CGFloat,CGFloat,String)] = [
            (146,18,"links"),(628,18,"magnet"),(1100,18,"rechts"),(213,72,"refresh"),
            (110,158,"links-media"),(180,158,"links-settings"),(1070,158,"rechts-media"),
            (1140,158,"rechts-settings"),(461,158,"tab-entries"),(598,158,"tab-access"),
            (682,158,"tab-settings"),(778,158,"lock"),(530,158,"tab-browser")
        ]
        for (i,product) in HeaderProduct.allCases.enumerated() {
            checks.append((508+48*CGFloat(i),69,"app-" + product.rawValue))
            checks.append((343+114*CGFloat(i),116,"app-" + product.rawValue))
        }
        for (x,y,expected) in checks {
            _ = try await web.evaluateJavaScript("window.action='unset'")
            for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                let click = NSEvent.mouseEvent(with:type, location:NSPoint(x:x,y:780-y),
                    modifierFlags:[], timestamp:ProcessInfo.processInfo.systemUptime,
                    windowNumber:window.windowNumber, context:nil, eventNumber:1, clickCount:1,pressure:1)!
                window.sendEvent(click)
            }
            try await Task.sleep(nanoseconds:80_000_000)
            let result = try await web.evaluateJavaScript("window.action")
            guard result as? String == expected else { print("Click:",expected,result);exit(1) }
        }
        print("PASS",checks.count,"native mouse targets")
        _ = try await web.evaluateJavaScript("state.modal=true;publish();true")
        try await Task.sleep(nanoseconds:200_000_000)
        precondition(desktop.state.modal)
        desktop.send("lock")
        let after = try await web.evaluateJavaScript("window.action")
        precondition(after as? String == checks.last?.2)
        print("PASS SwiftUI host, panel state, resizing, navigation, modal guard")
    }
}
