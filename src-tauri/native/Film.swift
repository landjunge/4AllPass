import JavaScriptCore
import SwiftUI

// Drawing instructions come exclusively from the local program, in a
// separate JSContext with no access to the vault or the host transport.
struct Film: NSViewRepresentable {
  let style: String
  let time: Double
  func makeNSView(context: Context) -> Frame { Frame() }
  func updateNSView(_ view: Frame, context: Context) {
    view.style = style
    view.time = time
    view.needsDisplay = true
  }
  class Frame: NSView {
    override var isFlipped: Bool { true }
    var style = "", time = 0.0
    private let js = JSContext()
    private lazy var render: JSValue? = {
      js?.evaluateScript(String(decoding: Embedded.Scenes, as: UTF8.self))
      return js?.objectForKeyedSubscript("Scenes")?.objectForKeyedSubscript("frame")
    }()
    func color(_ raw: Any) -> NSColor {
      guard let s = raw as? String else { return .white }
      if s.hasPrefix("#") {
        let v = s.dropFirst()
        let hex =
          v.count == 3 ? v.map { String(repeating: $0, count: 2) }.joined() : String(v.prefix(6))
        if let n = Int(hex, radix: 16) {
          return NSColor(
            srgbRed: CGFloat(n >> 16) / 255, green: CGFloat((n >> 8) & 255) / 255,
            blue: CGFloat(n & 255) / 255, alpha: 1)
        }
      }
      let a = s.split { !"0123456789.-".contains($0) }.compactMap { Double($0) }
      guard a.count >= 3 else { return s == "black" ? .black : .white }
      let alpha = a.count > 3 ? a[3] : 1
      if s.hasPrefix("hsl") {
        let l = a[2] / 100
        let v = l + (a[1] / 100) * min(l, 1 - l)
        return NSColor(
          hue: a[0] / 360, saturation: v == 0 ? 0 : 2 * (1 - l / v), brightness: v, alpha: alpha)
      }
      return NSColor(srgbRed: a[0] / 255, green: a[1] / 255, blue: a[2] / 255, alpha: alpha)
    }
    func paint(_ raw: Any, _ c: CGContext) {
      guard let g = raw as? [String: Any], let p = g["points"] as? [Double],
        let s = g["stops"] as? [[Any]], !s.isEmpty,
        let gradient = CGGradient(
          colorsSpace: CGColorSpaceCreateDeviceRGB(),
          colors: s.map { color($0[1]).cgColor } as CFArray,
          locations: s.map { CGFloat(($0[0] as? Double) ?? 0) })
      else {
        c.setFillColor(color(raw).cgColor)
        c.fillPath()
        return
      }
      c.saveGState()
      c.clip()
      if p.count == 6 {
        c.drawRadialGradient(
          gradient, startCenter: CGPoint(x: p[0], y: p[1]), startRadius: p[2],
          endCenter: CGPoint(x: p[3], y: p[4]), endRadius: p[5],
          options: [.drawsAfterEndLocation, .drawsBeforeStartLocation])
      }
      if p.count == 4 {
        c.drawLinearGradient(
          gradient, start: CGPoint(x: p[0], y: p[1]), end: CGPoint(x: p[2], y: p[3]),
          options: [.drawsAfterEndLocation, .drawsBeforeStartLocation])
      }
      c.restoreGState()
    }
    override func draw(_ dirtyRect: NSRect) {
      guard let c = NSGraphicsContext.current?.cgContext,
        let ops = render?.call(withArguments: [style, time])?.toArray() as? [[Any]]
      else { return }
      c.saveGState()
      defer { c.restoreGState() }
      c.scaleBy(x: bounds.width / 512, y: bounds.height / 512)
      var fill: Any = "#fff"
      var stack = [Any]()
      for op in ops {
        func n(_ i: Int) -> CGFloat { op.indices.contains(i) ? CGFloat(op[i] as? Double ?? 0) : 0 }
        func pt(_ i: Int) -> CGPoint { CGPoint(x: n(i), y: n(i + 1)) }
        func rect() -> CGRect { CGRect(x: n(1), y: n(2), width: n(3), height: n(4)) }
        switch op.first as? String {
        case "save":
          c.saveGState()
          stack.append(fill)
        case "restore":
          if let last = stack.popLast() {
            fill = last
            c.restoreGState()
          }
        case "fillStyle": fill = op[1]
        case "strokeStyle": c.setStrokeColor(color(op[1]).cgColor)
        case "lineWidth": c.setLineWidth(n(1))
        case "lineJoin": c.setLineJoin(.round)
        case "lineCap": c.setLineCap(.round)
        case "globalAlpha": c.setAlpha(n(1))
        case "setLineDash":
          c.setLineDash(phase: 0, lengths: (op[1] as? [Double] ?? []).map { CGFloat($0) })
        case "moveTo": c.move(to: pt(1))
        case "lineTo": c.addLine(to: pt(1))
        case "bezierCurveTo": c.addCurve(to: pt(5), control1: pt(1), control2: pt(3))
        case "beginPath": c.beginPath()
        case "closePath": c.closePath()
        case "fill":
          let path = c.path
          paint(fill, c)
          if let path { c.addPath(path) }
        case "clip": c.clip()
        case "stroke":
          let path = c.path
          c.strokePath()
          if let path { c.addPath(path) }
        case "fillRect":
          let path = c.path
          c.beginPath()
          c.addRect(rect())
          paint(fill, c)
          if let path { c.addPath(path) }
        case "strokeRect": c.stroke(rect())
        case "arc":
          c.addArc(
            center: pt(1), radius: n(3), startAngle: n(4), endAngle: n(5), clockwise: n(6) > 0)
        case "ellipse":
          c.saveGState()
          c.translateBy(x: n(1), y: n(2))
          c.rotate(by: n(5))
          c.scaleBy(x: n(3), y: n(4))
          c.addArc(center: .zero, radius: 1, startAngle: n(6), endAngle: n(7), clockwise: n(8) > 0)
          c.restoreGState()
        case "rotate": c.rotate(by: n(1))
        case "translate": c.translateBy(x: n(1), y: n(2))
        case "transform":
          c.concatenate(CGAffineTransform(a: n(1), b: n(2), c: n(3), d: n(4), tx: n(5), ty: n(6)))
        case "scale": c.scaleBy(x: n(1), y: n(2))
        case "fillText":
          if let t = op[1] as? String {
            (t as NSString).draw(
              at: pt(2),
              withAttributes: [.font: NSFont.systemFont(ofSize: 16), .foregroundColor: color(fill)])
          }
        default: break
        }
      }
      for _ in stack { c.restoreGState() }
    }
  }
}
