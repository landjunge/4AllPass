import AppKit
import CoreGraphics
import Foundation
import SystemConfiguration

let command = CommandLine.arguments[1]
if command == "session" {
    let console = SCDynamicStoreCopyConsoleUser(nil, nil, nil) as String?
    let session = CGSessionCopyCurrentDictionary() as? [String: Any]
    let onConsole = session?[kCGSessionOnConsoleKey as String] as? Bool ?? false
    let loggedIn = session?[kCGSessionLoginDoneKey as String] as? Bool ?? false
    exit(console == NSUserName() && onConsole && loggedIn ? 0 : 1)
}

let bundlePath = URL(fileURLWithPath: CommandLine.arguments[2]).resolvingSymlinksInPath().path
let apps = NSRunningApplication.runningApplications(withBundleIdentifier: "de.netzwerkpunkt.fourallpass")
let owned = apps.filter { $0.bundleURL?.resolvingSymlinksInPath().path == bundlePath }
if command == "terminate" {
    let pid = Int32(CommandLine.arguments[3])
    guard let app = owned.first(where: { $0.processIdentifier == pid }) else { exit(0) }
    exit(app.terminate() ? 0 : 1)
}

let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                         kCGNullWindowID) as? [[String: Any]] ?? []
let ownedPid = owned.count == 1 ? owned[0].processIdentifier : 0
let visible = ownedPid != 0 && windows.contains { window in
    guard window[kCGWindowOwnerPID as String] as? Int32 == ownedPid,
          window[kCGWindowLayer as String] as? Int == 0,
          window[kCGWindowIsOnscreen as String] as? Bool == true,
          let box = window[kCGWindowBounds as String] as? [String: Any],
          let width = box["Width"] as? Double, let height = box["Height"] as? Double
    else { return false }
    return width >= 100 && height >= 100
}
let proof: [String: Any] = ["total": apps.count, "pid": ownedPid, "visible": visible]
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: proof))
