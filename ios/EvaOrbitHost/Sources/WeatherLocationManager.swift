import CoreLocation
import UIKit

/// One foreground fix per explicit weather refresh. Never tracks in the background.
final class WeatherLocationManager: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var completion: ((Result<[String: Any], Error>) -> Void)?
    private var timeout: DispatchWorkItem?
    private var observer: NSObjectProtocol?
    private enum Failure: LocalizedError {
        case denied, unavailable, interrupted
        var errorDescription: String? {
            switch self {
            case .denied: return "请在系统设置中允许定位，然后重试 / Allow location in Settings, then retry."
            case .unavailable: return "暂时无法定位，请重试 / Could not locate you. Try again."
            case .interrupted: return "定位已中断，请返回首页重试 / Location interrupted. Return to Home and retry."
            }
        }
    }

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
        observer = NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.finish(.failure(Failure.interrupted))
        }
    }
    deinit {
        timeout?.cancel()
        if let observer { NotificationCenter.default.removeObserver(observer) }
    }
    func current(completion: @escaping (Result<[String: Any], Error>) -> Void) {
        guard UIApplication.shared.applicationState == .active else { completion(.failure(Failure.interrupted)); return }
        guard self.completion == nil else { completion(.failure(Failure.unavailable)); return }
        self.completion = completion
        let deadline = DispatchWorkItem { [weak self] in self?.finish(.failure(Failure.unavailable)) }
        timeout = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 25, execute: deadline)
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        default: finish(.failure(Failure.denied))
        }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard completion != nil else { return }
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        case .denied, .restricted: finish(.failure(Failure.denied))
        default: break
        }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last, location.horizontalAccuracy >= 0,
              abs(location.timestamp.timeIntervalSinceNow) < 60,
              CLLocationCoordinate2DIsValid(location.coordinate) else { finish(.failure(Failure.unavailable)); return }
        finish(.success(["latitude": location.coordinate.latitude, "longitude": location.coordinate.longitude]))
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        finish(.failure((error as? CLError)?.code == .denied ? Failure.denied : Failure.unavailable))
    }
    private func finish(_ result: Result<[String: Any], Error>) {
        timeout?.cancel(); timeout = nil
        manager.stopUpdatingLocation()
        let callback = completion; completion = nil
        callback?(result)
    }
}
