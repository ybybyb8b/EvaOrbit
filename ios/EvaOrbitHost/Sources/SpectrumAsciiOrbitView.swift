import UIKit
import CoreText

/// Character artwork uses a fixed small grid. Each frame groups glyphs by ink
/// instead of creating views, strings or image assets per character.
@MainActor
protocol LaunchArtwork: AnyObject {
    func prepareForIntro()
    func playIntro(reduceMotion: Bool)
    func beginQuietLoop(reduceMotion: Bool, planetOnly: Bool)
    func showCompleteArtwork()
    func stopAnimations(preservingVisibleState: Bool)
}

extension OrbitArtworkView: LaunchArtwork {}

/// Keep a single spoken label while rendering the lettering in the planet's ink.
final class SpectrumWordmarkLabel: UILabel {
    static let rows = [
        "#####                   +###+         #              ",
        "#                       #   #         #      #    #  ",
        "#      #   #   ###+     #   #  #+##   #+##        #  ",
        "####   #   #       #    #   #  #      #   #  #   ####",
        "#      #   #   +####    #   #  #      #   #  #    #  ",
        "#       # #    #   #    #   #  #      #   #  #    #  ",
        "#####    +     +##+#    +###+  #      ####+  #    +##",
    ]
    private(set) var reveal: CGFloat = 1

    func update(elapsed: Double) {
        let next = CGFloat(min(1, elapsed / 0.52))
        guard next != reveal else { return }
        reveal = next
        setNeedsDisplay()
    }

    override func drawText(in rect: CGRect) {
        let columns = CGFloat(Self.rows[0].count)
        let unit = min(bounds.width * 0.62 / columns, bounds.height / 8)
        guard unit > 0 else { return }
        let face = UIFont(name: "Menlo-Bold", size: unit / 0.602) ?? .monospacedSystemFont(ofSize: unit / 0.602, weight: .bold)
        let x = bounds.midX - columns * unit / 2
        let y = bounds.midY - 3 * unit - face.lineHeight / 2
        let attributes: [NSAttributedString.Key: Any] = [.font: face, .foregroundColor: textColor ?? .label]
        for (row, mask) in Self.rows.enumerated() {
            let line: String
            if reveal == 1 {
                line = mask
            } else {
                // A short wave of punctuation resolves into solid strokes.
                line = String(mask.enumerated().map { column, mark -> Character in
                    guard mark != " " else { return " " }
                    let age = reveal - 0.55 * CGFloat(column) / columns - 0.02 * CGFloat(row)
                    if age < 0 { return "." }
                    if age < 0.12 { return "+" }
                    return age < 0.26 ? "x" : mark
                })
            }
            let lettering = NSMutableAttributedString(string: line, attributes: attributes)
            // The five columns of the O echo the orbit.
            lettering.addAttribute(.foregroundColor, value: tintColor ?? .label, range: NSRange(location: 24, length: 5))
            lettering.draw(at: CGPoint(x: x, y: y + CGFloat(row) * unit))
        }
    }
}

/// Sparse clusters live outside the central artwork. Only the five larger
/// stars change opacity, so the full-screen backing store stays static.
final class SpectrumStarField: UIView {
    private let anchors: [CGPoint] = [
        CGPoint(x: 0.16, y: 0.18), CGPoint(x: 0.81, y: 0.12), CGPoint(x: 0.92, y: 0.35),
        CGPoint(x: 0.09, y: 0.66), CGPoint(x: 0.76, y: 0.82),
    ]
    private let stars: [UILabel]

    init(palette: LoadingThemePalette) {
        stars = ["+", "*", "+", "*", "+"].map { glyph in
            let label = UILabel()
            label.text = glyph
            label.textColor = palette.brightStar
            label.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
            label.sizeToFit()
            return label
        }
        super.init(frame: .zero)
        tintColor = palette.stars
        backgroundColor = .clear
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
        contentMode = .redraw
        stars.forEach { addSubview($0) }
        update(elapsed: 0)
    }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    private func inFocus(_ point: CGPoint) -> Bool {
        abs(point.x - bounds.midX) < min(154, bounds.width * 0.39) &&
            abs(point.y - bounds.midY) < 172
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        for (star, anchor) in zip(stars, anchors) {
            star.center = CGPoint(x: bounds.width * anchor.x, y: bounds.height * anchor.y)
            star.isHidden = inFocus(star.center)
        }
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if previousTraitCollection?.hasDifferentColorAppearance(comparedTo: traitCollection) == true {
            setNeedsDisplay()
        }
    }

    func update(elapsed: Double) {
        for (index, star) in stars.enumerated() {
            star.alpha = CGFloat(0.48 + 0.21 * sin(elapsed * 1.6 + Double(index) * 2.4))
        }
    }

    override func draw(_ rect: CGRect) {
        let face = UIFont.monospacedSystemFont(ofSize: 10, weight: .medium)
        // Low-discrepancy positions keep the same sky on every launch.
        for i in 1...84 {
            let u = (CGFloat(i) * 0.75487767).truncatingRemainder(dividingBy: 1)
            let v = (CGFloat(i) * 0.56984029).truncatingRemainder(dividingBy: 1)
            let point = CGPoint(x: u * (bounds.width - 12), y: v * (bounds.height - 14))
            guard !inFocus(point), !stars.contains(where: { $0.frame.insetBy(dx: -9, dy: -9).contains(point) }) else { continue }
            let mark: NSString = i % 11 == 0 ? "+" : (i % 5 == 0 ? ":" : ".")
            let ink = tintColor.withAlphaComponent(0.22 + 0.08 * CGFloat(i % 4))
            mark.draw(at: point, withAttributes: [.font: face, .foregroundColor: ink])
        }
    }
}

final class SpectrumAsciiOrbitView: UIView, LaunchArtwork {
    var onFrame: ((Double) -> Void)?
    @MainActor private final class ClockTarget: NSObject {
        weak var owner: SpectrumAsciiOrbitView?
        @objc func tick(_ link: CADisplayLink) {
            guard let owner else { link.invalidate(); return }
            owner.advance(link)
        }
    }
    private let palette: LoadingThemePalette
    private let clockTarget = ClockTarget()
    private var clock: CADisplayLink?
    private var wantsClock = false
    private var elapsed: Double = 0
    private var lastTimestamp: CFTimeInterval?
    private var reduced = false
    private let symbols = Array(".,:;i+x*oO0#@".utf16)
    private typealias GlyphBatch = (glyphs: [CGGlyph], points: [CGPoint])

    init(palette: LoadingThemePalette) {
        self.palette = palette
        super.init(frame: .zero)
        clockTarget.owner = self
        isOpaque = false
        backgroundColor = .clear
        isUserInteractionEnabled = false
        isAccessibilityElement = false // The adjacent wordmark is the accessible brand.
        contentMode = .redraw
    }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil {
            clock?.invalidate(); clock = nil; lastTimestamp = nil
        } else if wantsClock { startClock() }
    }
    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if previousTraitCollection?.hasDifferentColorAppearance(comparedTo: traitCollection) == true { setNeedsDisplay() }
    }

    func prepareForIntro() {
        stopAnimations(preservingVisibleState: false)
        elapsed = 0
        onFrame?(elapsed)
        setNeedsDisplay()
    }
    func playIntro(reduceMotion: Bool) {
        reduced = reduceMotion
        if reduced { showCompleteArtwork(); return }
        startClock()
    }
    func beginQuietLoop(reduceMotion: Bool, planetOnly: Bool) {
        reduced = reduceMotion
        if reduced { showCompleteArtwork(); return }
        // The same clock continues through the initial reveal and waiting state.
        startClock()
    }
    func showCompleteArtwork() {
        stopAnimations(preservingVisibleState: false)
        elapsed = 1.15
        onFrame?(elapsed)
        reduced = true
        setNeedsDisplay()
    }
    func stopAnimations(preservingVisibleState: Bool = false) {
        wantsClock = false
        clock?.invalidate()
        clock = nil
        lastTimestamp = nil
        if !preservingVisibleState { setNeedsDisplay() }
    }
    private func startClock() {
        wantsClock = true
        guard clock == nil, window != nil else { return }
        let link = CADisplayLink(target: clockTarget, selector: #selector(ClockTarget.tick(_:)))
        link.preferredFramesPerSecond = 24
        link.add(to: .main, forMode: .common)
        clock = link
        setNeedsDisplay()
    }
    private func advance(_ link: CADisplayLink) {
        if UIAccessibility.isReduceMotionEnabled {
            showCompleteArtwork()
            return
        }
        let delta = lastTimestamp.map { min(0.08, max(0, link.timestamp - $0)) } ?? 0
        lastTimestamp = link.timestamp
        elapsed += delta
        onFrame?(elapsed)
        setNeedsDisplay()
    }

    override func draw(_ rect: CGRect) {
        guard let context = UIGraphicsGetCurrentContext(), bounds.width > 10, bounds.height > 10 else { return }
        let dark = traitCollection.userInterfaceStyle == .dark
        let bg = palette.loadingBackground.resolvedColor(with: traitCollection)
        let planet = palette.loadingAccent.resolvedColor(with: traitCollection)
        let orbit = palette.loadingPrimary.resolvedColor(with: traitCollection)
        let star = palette.stars.resolvedColor(with: traitCollection)
        let moon = palette.brightStar.resolvedColor(with: traitCollection)
        let width = Double(bounds.width), height = Double(bounds.height)
        let r = min(width / 4.42, height / 3.85)
        let cw = max(2.3, r / 23), ch = cw * 1.64
        let size = CGFloat(cw * 1.84)
        let font = CTFontCreateWithName("Menlo-Regular" as CFString, size, nil)
        var unicode = symbols
        var glyphs = [CGGlyph](repeating: 0, count: unicode.count)
        let count = unicode.count
        let mapped = unicode.withUnsafeMutableBufferPointer { chars in
            glyphs.withUnsafeMutableBufferPointer { output in
                CTFontGetGlyphsForCharacters(font, chars.baseAddress!, output.baseAddress!, count)
            }
        }
        guard mapped else { return }
        var batches = [Int: GlyphBatch]()
        let t = reduced ? 1.15 : elapsed
        let q = min(1, max(0, t / 0.52))
        let ease = 1 - pow(1 - q, 3)
        let phase = (t / 6.4) * 2 * Double.pi
        let angle = (-23 + 5 * sin(phase - 0.48)) * Double.pi / 180
        let ca = cos(angle), sa = sin(angle)
        let tilt = 0.37 + 0.045 * sin(phase + 1.1)
        let cx = width / 2, cy = height / 2
        let inkColors = [planet, orbit, star, moon, palette.loadingText.resolvedColor(with: traitCollection)]
        let levels = 8

        func plot(_ x: Double, _ y: Double, _ symbol: Int, _ role: Int, _ opacity: Double, assembly: Bool) {
            var px = x, py = y
            var visibility = opacity
            if assembly && ease < 1 {
                let drift = 1 - ease
                let seedValue = sin(x * 12.9898 + y * 78.233) * 43758.5453
                let seed = seedValue - floor(seedValue)
                let turn = -drift * (0.42 + seed * 0.18)
                let dist = 1 - drift * (0.06 + 0.20 * seed)
                px = (x * cos(turn) - y * sin(turn)) * dist
                py = (x * sin(turn) + y * cos(turn)) * dist
                visibility *= 0.36 + 0.64 * ease
            }
            let level = Int((min(1, max(0, visibility)) * Double(levels - 1)).rounded())
            if level == 0 { return }
            let key = role * levels + level
            let point = CGPoint(x: cx + px - cw * 0.5, y: height - (cy + py) - Double(size) * 0.32)
            let g = glyphs[min(glyphs.count - 1, max(0, symbol))]
            batches[key, default: ([], [])].glyphs.append(g)
            batches[key, default: ([], [])].points.append(point)
        }
        func symbol(_ density: Double) -> Int {
            min(symbols.count - 1, max(0, Int(density * Double(symbols.count - 1))))
        }
        let starPoints: [(Double, Double)] = [(-1.77,-1.03),(1.57,-1.18),(1.83,0.63),(-1.53,1.18),(0.65,-1.42)]
        for (i, p) in starPoints.enumerated() {
            let opacity = 0.48 + 0.22 * sin(phase + Double(i) * 1.7)
            plot(p.0*r,p.1*r, i % 2 == 0 ? 5 : 0, 2, opacity, assembly: false)
        }

        let cols = Int(ceil(2.04 * r / cw)), rows = Int(ceil(1.95 * r / ch))
        for j in -rows...rows {
            let y = Double(j)*ch, v = y/r
            for i in -cols...cols {
                let x = Double(i)*cw, u = x/r
                let X = ca*u+sa*v, Y = -sa*u+ca*v
                let r2 = u*u+v*v
                let sphere = r2 <= 1
                let z = sphere ? sqrt(max(0,1-r2)) : -2
                let rr = hypot(X, Y/tilt)
                let ringDepth = Y/tilt*sqrt(1-tilt*tilt)
                let ringGap = (1.55...1.66).contains(rr)
                if rr > 1.21 && rr < 1.89 && !ringGap && (!sphere || ringDepth > z) {
                    let band = 0.5 + 0.5 * cos((rr - 1.40) * 34)
                    let edge = min(1, min(rr - 1.21, 1.89 - rr) * 12)
                    let glint = max(0, cos(atan2(Y / tilt, X) - phase * 2))
                    let density = (0.38 + 0.42 * band + 0.18 * pow(glint, 8)) * (0.55 + 0.45 * edge)
                    plot(x, y, symbol(density), 1, 0.34 + 0.66 * density, assembly: true)
                } else if sphere {
                    let longitude = atan2(X,z)+phase
                    let latitude = asin(min(1,max(-1,Y)))
                    let swirl = 0.42*sin(3*longitude+1.2*sin(latitude*5))+0.19*sin(7*longitude+latitude*11)+0.12*cos(13*longitude-latitude*8)
                    let bands = 0.5+0.5*sin(latitude*24+swirl*2.5)
                    let lambert = max(0,-0.49*u-0.44*v+0.75*z)
                    // A narrow cast shadow follows the front ring. The gap
                    // between the bands still shows the rotating surface.
                    let shadow = Y > 0 ? max(0, 1 - abs(rr - 1.93) / 0.11) : 0
                    let brightness = (0.14+0.86*lambert)*(0.73+0.27*bands)*(1-0.72*shadow)
                    let density = dark ? 0.10+0.90*brightness : 0.25+0.68*(1-brightness*0.86)
                    let opacity = dark ? 0.47+0.53*brightness : 0.64+0.36*(1-brightness)
                    let ink = lambert < 0.24 && !dark ? 4 : 0
                    plot(x,y,symbol(max(z<0.28 ? 0.19 : 0,density)),ink,opacity,assembly:true)
                }
            }
        }
        for k in (0...12).reversed() {
            let theta = phase * 2 + 0.35 - Double(k) * 0.046
            let x = 2.03*r*cos(theta), y = 2.03*r*(tilt + 0.09)*sin(theta)
            let ox = ca*x-sa*y, oy = sa*x+ca*y
            if hypot(ox,oy)<r && sin(theta)<0 { continue }
            plot(ox,oy,k == 0 ? 7 : (k < 4 ? 2 : 0),3,ease*(1-Double(k)/13)*(k == 0 ? 1 : 0.78),assembly:false)
        }
        context.saveGState()
        context.translateBy(x: 0, y: bounds.height)
        context.scaleBy(x: 1, y: -1)
        context.textMatrix = .identity
        func mixed(_ source: UIColor, amount: CGFloat) -> CGColor {
            var br: CGFloat=0,bgG: CGFloat=0,bb: CGFloat=0,ba: CGFloat=0
            var sr: CGFloat=0,sg: CGFloat=0,sb: CGFloat=0,sa: CGFloat=0
            guard bg.getRed(&br, green:&bgG, blue:&bb, alpha:&ba), source.getRed(&sr, green:&sg, blue:&sb, alpha:&sa) else {
                return source.withAlphaComponent(amount).cgColor
            }
            return UIColor(red:br+(sr-br)*amount,green:bgG+(sg-bgG)*amount,blue:bb+(sb-bb)*amount,alpha:1).cgColor
        }
        for key in batches.keys.sorted() {
            guard let batch = batches[key] else { continue }
            context.setFillColor(mixed(inkColors[key/levels],amount:CGFloat(key%levels)/CGFloat(levels-1)))
            batch.glyphs.withUnsafeBufferPointer { gs in
                batch.points.withUnsafeBufferPointer { ps in
                    CTFontDrawGlyphs(font,gs.baseAddress!,ps.baseAddress!,gs.count,context)
                }
            }
        }
        context.restoreGState()
    }
}
