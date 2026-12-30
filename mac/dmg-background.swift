// Draw in Finder points. The two icon positions match dmg-settings.py.
import AppKit

let destination = URL(fileURLWithPath: CommandLine.arguments[1])
let width = 660, height = 430
let gold = NSColor(srgbRed: 0.96, green: 0.77, blue: 0.53, alpha: 1)
let cream = NSColor(srgbRed: 1, green: 0.97, blue: 0.92, alpha: 1)
let steel = NSColor(srgbRed: 0.09, green: 0.12, blue: 0.15, alpha: 1)

func text(_ title: String, y: CGFloat, size: CGFloat, weight: NSFont.Weight,
          color: NSColor = cream, tracking: CGFloat = 0) {
    let line = NSAttributedString(string: title, attributes: [
        .font: NSFont.systemFont(ofSize: size, weight: weight),
        .foregroundColor: color,
        .kern: tracking
    ])
    line.draw(at: NSPoint(x: (CGFloat(width) - line.size().width + tracking) / 2, y: y))
}

func line(_ start: NSPoint, _ end: NSPoint, thickness: CGFloat, opacity: CGFloat = 1) {
    let path = NSBezierPath()
    path.lineWidth = thickness
    path.lineCapStyle = .round
    path.move(to: start)
    path.line(to: end)
    gold.withAlphaComponent(opacity).setStroke()
    path.stroke()
}

func ring(x: CGFloat, y: CGFloat, radius: CGFloat, opacity: CGFloat) {
    gold.withAlphaComponent(opacity).setStroke()
    let path = NSBezierPath(ovalIn: NSRect(x: x - radius, y: y - radius,
                                           width: 2 * radius, height: 2 * radius))
    path.lineWidth = 0.8
    path.stroke()
}

func draw() {
    steel.setFill()
    NSRect(x: 0, y: 0, width: width, height: height).fill()
    let glow = NSGradient(starting: NSColor(srgbRed: 0.52, green: 0.52, blue: 0.51, alpha: 1),
                          ending: steel.withAlphaComponent(0))!
    for x in [170.0, 490.0] {
        glow.draw(fromCenter: NSPoint(x: x, y: 237), radius: 32,
                  toCenter: NSPoint(x: x, y: 218), radius: 175, options: [.drawsBeforeStartingLocation])
    }
    // A handpan's eight outer tone fields, surrounded by ripples.
    for x in [-19.0, 679.0] {
        for r in [85.0, 89.0, 95.0, 104.0, 116.0, 131.0] {
            ring(x: x, y: 192, radius: r, opacity: (146 - r) / 180)
        }
        ring(x: x, y: 192, radius: 28, opacity: 0.62)
        for i in 0..<8 {
            let angle = Double(i) * .pi / 4
            ring(x: x + 59 * cos(angle), y: 192 + 59 * sin(angle), radius: 13, opacity: 0.56)
        }
    }
    line(.init(x: 204, y: 41), .init(x: 256, y: 41), thickness: 1, opacity: 0.55)
    line(.init(x: 404, y: 41), .init(x: 456, y: 41), thickness: 1, opacity: 0.55)
    text("HANDPAN", y: 32, size: 14, weight: .semibold, color: gold, tracking: 4)
    text("Drag Handpan to Applications", y: 62, size: 26, weight: .semibold, tracking: -0.5)
    let tip = NSPoint(x: 381, y: 190)
    line(.init(x: 278, y: 190), tip, thickness: 3)
    line(.init(x: 366, y: 175), tip, thickness: 3)
    line(.init(x: 366, y: 205), tip, thickness: 3)
    line(.init(x: 56, y: 300), .init(x: 604, y: 300), thickness: 0.8, opacity: 0.28)
    text("Open Handpan from Applications.", y: 320, size: 17, weight: .semibold)
    text("Press T to play. Press Esc to release the trackpad.", y: 347, size: 15, weight: .regular)
    text("First-open help   ·   handpan.pumpit.app/#mac", y: 387, size: 13, weight: .medium, color: gold)
}

for scale in 1...2 {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width * scale, pixelsHigh: height * scale,
                                  bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                  colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let surface = NSGraphicsContext(bitmapImageRep: bitmap)!
    surface.cgContext.translateBy(x: 0, y: CGFloat(height * scale))
    surface.cgContext.scaleBy(x: CGFloat(scale), y: -CGFloat(scale))
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: surface.cgContext, flipped: true)
    draw()
    NSGraphicsContext.restoreGraphicsState()
    bitmap.size = NSSize(width: width, height: height)
    let path = scale == 1 ? destination : URL(fileURLWithPath: destination.deletingPathExtension().path + "@2x.png")
    try bitmap.representation(using: .png, properties: [:])!.write(to: path)
}
