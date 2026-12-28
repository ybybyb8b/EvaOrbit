import UIKit

final class LoadingOverlayView: UIView, LoadingExperiencePresenting {
    enum LaunchStyle: Equatable { case web, local }

    enum Timing {
        static let introDuration: TimeInterval = 2.0
        static let reducedMotionIntroDuration: TimeInterval = 1.65
        static let wordmarkDelay: TimeInterval = 1.35
        static let wordmarkDuration: TimeInterval = 0.60
        static let exitDuration: TimeInterval = 0.20
    }

    var onRetry: (() -> Void)?

    private let palette: LoadingThemePalette
    private let launchStyle: LaunchStyle
    private let artworkStyle: NativeLaunchArtworkStyle
    private let artworkView: UIView & LaunchArtwork
    private let failureArtworkView: UIView & LaunchArtwork
    private let wordmarkLabel: UILabel
    private let brandContainer = UIView()
    private let failureContainer = UIStackView()
    private let failureTitleLabel = UILabel()
    private let failureMessageLabel = UILabel()
    private let retryButton = UIButton(type: .system)
    private var animationGeneration = 0

    init(palette: LoadingThemePalette = .current(), launchStyle: LaunchStyle = .web, artworkStyle: NativeLaunchArtworkStyle = .classic) {
        self.palette = palette
        self.launchStyle = launchStyle
        self.artworkStyle = artworkStyle
        if artworkStyle == .spectrum {
            wordmarkLabel = SpectrumWordmarkLabel()
            artworkView = SpectrumAsciiOrbitView(palette: palette)
            failureArtworkView = SpectrumAsciiOrbitView(palette: palette)
        } else {
            wordmarkLabel = UILabel()
            artworkView = OrbitArtworkView(palette: palette)
            failureArtworkView = OrbitArtworkView(palette: palette)
        }
        super.init(frame: .zero)
        accessibilityViewIsModal = true
        configureBrand()
        configureFailure()
        applyTheme()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if previousTraitCollection?.hasDifferentColorAppearance(comparedTo: traitCollection) == true { applyTheme() }
    }

    func playIntro(completion: @escaping () -> Void) {
        animationGeneration += 1
        let generation = animationGeneration
        prepareToShow()
        failureContainer.isHidden = true
        brandContainer.isHidden = false
        brandContainer.alpha = 1
        brandContainer.transform = .identity
        if artworkStyle == .spectrum {
            let reduceMotion = UIAccessibility.isReduceMotionEnabled
            artworkView.prepareForIntro()
            artworkView.playIntro(reduceMotion: reduceMotion)
            wordmarkLabel.transform = .identity
            wordmarkLabel.alpha = 1
            // Never keep a ready launch waiting for the ASCII animation to finish.
            completion()
            return
        }
        if launchStyle == .local {
            wordmarkLabel.alpha = 1
            wordmarkLabel.transform = .identity
            completion()
            return
        }
        artworkView.prepareForIntro()
        wordmarkLabel.alpha = 0
        let reduceMotion = UIAccessibility.isReduceMotionEnabled
        wordmarkLabel.transform = reduceMotion ? .identity : CGAffineTransform(translationX: 0, y: 4)
        artworkView.playIntro(reduceMotion: reduceMotion)
        UIView.animate(
            withDuration: Timing.wordmarkDuration,
            delay: reduceMotion ? 0.72 : Timing.wordmarkDelay,
            options: [.curveEaseInOut, .beginFromCurrentState],
            animations: {
                self.wordmarkLabel.alpha = 1
                self.wordmarkLabel.transform = .identity
            }
        )
        let duration = reduceMotion ? Timing.reducedMotionIntroDuration : Timing.introDuration
        DispatchQueue.main.asyncAfter(deadline: .now() + duration) { [weak self] in
            guard let self, self.animationGeneration == generation else { return }
            completion()
        }
    }

    func beginQuietLoop() {
        artworkView.beginQuietLoop(reduceMotion: UIAccessibility.isReduceMotionEnabled, planetOnly: launchStyle == .local)
    }

    func showRecoveryLoading() {
        animationGeneration += 1
        prepareToShow()
        failureContainer.isHidden = true
        brandContainer.isHidden = false
        brandContainer.alpha = 1
        brandContainer.transform = .identity
        wordmarkLabel.alpha = 1
        wordmarkLabel.transform = .identity
        beginQuietLoop()
        UIAccessibility.post(notification: .announcement, argument: "EvaOrbit is loading")
    }

    func showFailure() {
        animationGeneration += 1
        let generation = animationGeneration
        prepareToShow()
        artworkView.stopAnimations(preservingVisibleState: false)
        failureContainer.isHidden = false
        failureContainer.layoutIfNeeded()
        failureArtworkView.showCompleteArtwork()
        failureArtworkView.stopAnimations(preservingVisibleState: false)
        if launchStyle == .local {
            brandContainer.isHidden = true
            failureContainer.alpha = 1
            UIAccessibility.post(notification: .screenChanged, argument: failureTitleLabel)
            return
        }
        failureContainer.alpha = 0
        brandContainer.alpha = 1
        UIView.animate(
            withDuration: 0.24,
            delay: 0,
            options: [.curveEaseInOut, .beginFromCurrentState],
            animations: {
                self.brandContainer.alpha = 0
                self.failureContainer.alpha = 1
            },
            completion: { _ in
                guard self.animationGeneration == generation else { return }
                self.brandContainer.isHidden = true
            }
        )
        UIAccessibility.post(notification: .screenChanged, argument: failureTitleLabel)
    }

    func dismiss(completion: @escaping () -> Void) {
        animationGeneration += 1
        let generation = animationGeneration
        artworkView.stopAnimations(preservingVisibleState: true)
        if launchStyle == .local {
            isHidden = true
            isUserInteractionEnabled = false
            accessibilityViewIsModal = false
            completion()
            return
        }
        let reduceMotion = UIAccessibility.isReduceMotionEnabled
        UIView.animate(
            withDuration: Timing.exitDuration,
            delay: 0,
            options: [.curveEaseOut, .beginFromCurrentState],
            animations: {
                self.alpha = 0
                self.transform = reduceMotion ? .identity : CGAffineTransform(scaleX: 0.985, y: 0.985)
            },
            completion: { _ in
                guard self.animationGeneration == generation else { return }
                self.isHidden = true
                self.isUserInteractionEnabled = false
                self.accessibilityViewIsModal = false
                completion()
            }
        )
    }

    private func configureBrand() {
        brandContainer.translatesAutoresizingMaskIntoConstraints = false
        artworkView.translatesAutoresizingMaskIntoConstraints = false
        wordmarkLabel.translatesAutoresizingMaskIntoConstraints = false
        wordmarkLabel.textAlignment = .center
        wordmarkLabel.adjustsFontForContentSizeCategory = false
        let spectrum = artworkStyle == .spectrum
        let font = spectrum ? UIFont.monospacedSystemFont(ofSize: 18, weight: .medium) : (UIFont(name: "Didot", size: 15) ?? UIFont(name: "TimesNewRomanPSMT", size: 15) ?? .systemFont(ofSize: 15, weight: .regular))
        wordmarkLabel.attributedText = NSAttributedString(string: "EvaOrbit", attributes: [.font: font, .kern: spectrum ? 0.9 : 5.5])

        brandContainer.addSubview(artworkView)
        brandContainer.addSubview(wordmarkLabel)
        if let orbit = artworkView as? SpectrumAsciiOrbitView, let title = wordmarkLabel as? SpectrumWordmarkLabel {
            title.tintColor = palette.loadingPrimary
            let field = SpectrumStarField(palette: palette)
            field.translatesAutoresizingMaskIntoConstraints = false
            addSubview(field)
            NSLayoutConstraint.activate([
                field.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor),
                field.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor),
                field.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor),
                field.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor),
                title.heightAnchor.constraint(equalTo: artworkView.widthAnchor, multiplier: 0.10),
            ])
            orbit.onFrame = { [weak title, weak field] elapsed in
                title?.update(elapsed: elapsed)
                field?.update(elapsed: elapsed)
            }
        }
        addSubview(brandContainer)
        let preferredArtworkWidth = artworkView.widthAnchor.constraint(equalToConstant: spectrum ? 310 : 260)
        preferredArtworkWidth.priority = .defaultHigh
        let brandCenterY = brandContainer.centerYAnchor.constraint(equalTo: safeAreaLayoutGuide.centerYAnchor, constant: spectrum ? -32 : -8)
        if spectrum {
            // Raise the planet and wordmark together without moving the sky.
            // In compact landscape, preserve artwork size and keep the brand inside the safe area.
            brandCenterY.priority = UILayoutPriority(749)
            // Cross-hierarchy constraints require the brand container to be attached first.
            artworkView.heightAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.heightAnchor, multiplier: 0.78).isActive = true
            brandContainer.topAnchor.constraint(greaterThanOrEqualTo: safeAreaLayoutGuide.topAnchor, constant: 8).isActive = true
        }
        NSLayoutConstraint.activate([
            brandContainer.centerXAnchor.constraint(equalTo: safeAreaLayoutGuide.centerXAnchor),
            brandCenterY,
            brandContainer.leadingAnchor.constraint(greaterThanOrEqualTo: safeAreaLayoutGuide.leadingAnchor, constant: 28),
            brandContainer.trailingAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.trailingAnchor, constant: -28),
            artworkView.topAnchor.constraint(equalTo: brandContainer.topAnchor),
            artworkView.centerXAnchor.constraint(equalTo: brandContainer.centerXAnchor),
            artworkView.leadingAnchor.constraint(equalTo: brandContainer.leadingAnchor),
            artworkView.trailingAnchor.constraint(equalTo: brandContainer.trailingAnchor),
            artworkView.widthAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.widthAnchor, multiplier: spectrum ? 0.82 : 0.68),
            preferredArtworkWidth,
            artworkView.heightAnchor.constraint(equalTo: artworkView.widthAnchor, multiplier: spectrum ? 0.88 : 0.68),
            wordmarkLabel.topAnchor.constraint(equalTo: artworkView.bottomAnchor, constant: spectrum ? -8 : 15),
            wordmarkLabel.leadingAnchor.constraint(equalTo: brandContainer.leadingAnchor),
            wordmarkLabel.trailingAnchor.constraint(equalTo: brandContainer.trailingAnchor),
            wordmarkLabel.bottomAnchor.constraint(equalTo: brandContainer.bottomAnchor),
        ])
    }

    private func configureFailure() {
        failureContainer.translatesAutoresizingMaskIntoConstraints = false
        failureContainer.axis = .vertical
        failureContainer.alignment = .center
        failureContainer.spacing = 10
        failureContainer.isHidden = true

        failureArtworkView.translatesAutoresizingMaskIntoConstraints = false
        failureTitleLabel.text = "Connection failed"
        failureTitleLabel.font = artworkStyle == .spectrum ? .systemFont(ofSize: 23, weight: .medium) : (UIFont(name: "Didot", size: 25) ?? UIFont(name: "TimesNewRomanPSMT", size: 25) ?? .systemFont(ofSize: 25, weight: .medium))
        failureTitleLabel.textAlignment = .center
        failureTitleLabel.adjustsFontForContentSizeCategory = true
        failureMessageLabel.text = "Please check your connection\nand try again."
        failureMessageLabel.font = UIFont.preferredFont(forTextStyle: .subheadline)
        failureMessageLabel.adjustsFontForContentSizeCategory = true
        failureMessageLabel.textAlignment = .center
        failureMessageLabel.numberOfLines = 0

        retryButton.setTitle("Retry", for: .normal)
        retryButton.titleLabel?.font = UIFont.preferredFont(forTextStyle: .headline)
        retryButton.layer.cornerRadius = 12
        retryButton.contentEdgeInsets = UIEdgeInsets(top: 12, left: 26, bottom: 12, right: 26)
        retryButton.addTarget(self, action: #selector(retryTapped), for: .touchUpInside)
        retryButton.accessibilityIdentifier = "native-loading-retry"

        failureContainer.addArrangedSubview(failureArtworkView)
        failureContainer.addArrangedSubview(failureTitleLabel)
        failureContainer.setCustomSpacing(7, after: failureTitleLabel)
        failureContainer.addArrangedSubview(failureMessageLabel)
        failureContainer.setCustomSpacing(21, after: failureMessageLabel)
        failureContainer.addArrangedSubview(retryButton)
        addSubview(failureContainer)
        NSLayoutConstraint.activate([
            failureContainer.centerXAnchor.constraint(equalTo: safeAreaLayoutGuide.centerXAnchor),
            failureContainer.centerYAnchor.constraint(equalTo: safeAreaLayoutGuide.centerYAnchor),
            failureContainer.leadingAnchor.constraint(greaterThanOrEqualTo: safeAreaLayoutGuide.leadingAnchor, constant: 36),
            failureContainer.trailingAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.trailingAnchor, constant: -36),
            failureArtworkView.widthAnchor.constraint(equalToConstant: 118),
            failureArtworkView.heightAnchor.constraint(equalToConstant: 82),
        ])
    }

    private func prepareToShow() {
        layer.removeAllAnimations()
        isHidden = false
        isUserInteractionEnabled = true
        accessibilityViewIsModal = true
        alpha = 1
        transform = .identity
        backgroundColor = palette.loadingBackground
        superview?.bringSubviewToFront(self)
        layoutIfNeeded()
    }

    private func applyTheme() {
        backgroundColor = palette.loadingBackground
        wordmarkLabel.textColor = palette.loadingText
        failureTitleLabel.textColor = palette.loadingText
        failureMessageLabel.textColor = palette.loadingSecondaryText
        retryButton.backgroundColor = palette.loadingButtonBackground
        retryButton.setTitleColor(palette.loadingButtonText, for: .normal)
    }

    @objc private func retryTapped() {
        onRetry?()
    }
}
