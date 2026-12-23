import Foundation
import HealthKit

/// User-selected Journal mood reads and interop with the authorized EO write-back queue.
@available(iOS 18.0, *)
final class JournalMoodHealthKit {
    private let store = HKHealthStore()
    private static let prefix = "evaorbit.journal_mood."
    private static let labels: [HKStateOfMind.Label: String] = [.amazed: "amazed", .amused: "amused", .angry: "angry", .annoyed: "annoyed", .anxious: "anxious", .ashamed: "ashamed", .brave: "brave", .calm: "calm", .confident: "confident", .content: "content", .disappointed: "disappointed", .discouraged: "discouraged", .disgusted: "disgusted", .drained: "drained", .embarrassed: "embarrassed", .excited: "excited", .frustrated: "frustrated", .grateful: "grateful", .guilty: "guilty", .happy: "happy", .hopeful: "hopeful", .hopeless: "hopeless", .indifferent: "indifferent", .irritated: "irritated", .jealous: "jealous", .joyful: "joyful", .lonely: "lonely", .overwhelmed: "overwhelmed", .passionate: "passionate", .peaceful: "peaceful", .proud: "proud", .relieved: "relieved", .sad: "sad", .satisfied: "satisfied", .scared: "scared", .stressed: "stressed", .surprised: "surprised", .worried: "worried"]
    private static let associations: [HKStateOfMind.Association: String] = [.community: "community", .currentEvents: "currentEvents", .dating: "dating", .education: "education", .family: "family", .fitness: "fitness", .friends: "friends", .health: "health", .hobbies: "hobbies", .identity: "identity", .money: "money", .partner: "partner", .selfCare: "selfCare", .spirituality: "spirituality", .tasks: "tasks", .travel: "travel", .weather: "weather", .work: "work"]

    var canWrite: Bool {
        HKHealthStore.isHealthDataAvailable() && store.authorizationStatus(for: HKObjectType.stateOfMindType()) == .sharingAuthorized
    }

    /// Delete only a sample created by this app and matching the owner-scoped identifier.
    /// HealthKit's delete-by-predicate does not require a read grant and safely handles a missing sample.
    @MainActor func apply(owner: String, id: String, revision: Int, desired: Any) async throws {
        guard canWrite, let ownerId = UUID(uuidString: owner), let moodId = UUID(uuidString: id), revision > 0 else {
            throw TrackerLocalError.invalid
        }
        let identifier = Self.prefix + ownerId.uuidString.lowercased() + "." + moodId.uuidString.lowercased()
        let type = HKObjectType.stateOfMindType()
        if desired is NSNull {
            let identity = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, operatorType: .equalTo, value: identifier)
            let previous = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncVersion, operatorType: .lessThan, value: revision)
            let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [identity, previous])
            _ = try await store.deleteObjects(of: type, predicate: predicate)
            return
        }
        guard let mood = desired as? [String: Any], Set(mood.keys) == ["date", "time", "kind", "score", "labels", "associations"],
              let day = mood["date"] as? String, let kindCode = mood["kind"] as? String,
              let score = mood["score"] as? Double, score.isFinite, score >= -1, score <= 1,
              let labels = mood["labels"] as? [String], let associations = mood["associations"] as? [String],
              Set(labels).count == labels.count, Set(associations).count == associations.count else {
            throw TrackerLocalError.invalid
        }
        let kind: HKStateOfMind.Kind
        let time: String
        switch kindCode {
        case "momentaryEmotion":
            guard let moment = mood["time"] as? String, moment.count == 5 else { throw TrackerLocalError.invalid }
            kind = .momentaryEmotion
            time = moment
        case "dailyMood":
            guard mood["time"] is NSNull else { throw TrackerLocalError.invalid }
            kind = .dailyMood
            // Match EvaOrbit's date-only anchor without exposing this as a recorded time.
            time = "12:00"
        default: throw TrackerLocalError.invalid
        }
        let formatter = Self.formatter("yyyy-MM-dd HH:mm")
        let text = day + " " + time
        guard day.count == 10, let date = formatter.date(from: text), formatter.string(from: date) == text else { throw TrackerLocalError.invalid }
        let labelValues = labels.compactMap { code in Self.labels.first { $0.value == code }?.key }
        let associationValues = associations.compactMap { code in Self.associations.first { $0.value == code }?.key }
        guard labelValues.count == labels.count, associationValues.count == associations.count else { throw TrackerLocalError.invalid }
        let moodSample = HKStateOfMind(date: date, kind: kind, valence: score, labels: labelValues, associations: associationValues,
            metadata: [HKMetadataKeySyncIdentifier: identifier, HKMetadataKeySyncVersion: revision, HKMetadataKeyTimeZone: "Asia/Shanghai"])
        // HealthKit replaces a lower version, and ignores an already saved version.
        try await store.save(moodSample)
    }

    private static func formatter(_ format: String) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "Asia/Shanghai")
        formatter.dateFormat = format
        formatter.isLenient = false
        return formatter
    }
    @MainActor func read(date: String) async throws -> [[String: Any]] {
        guard HKHealthStore.isHealthDataAvailable() else { return [] }
        let formatter = Self.formatter("yyyy-MM-dd")
        guard let start = formatter.date(from: date), formatter.string(from: start) == date else { return [] }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = formatter.timeZone
        guard let end = calendar.date(byAdding: .day, value: 1, to: start) else { return [] }
        let type = HKObjectType.stateOfMindType()
        try await store.requestAuthorization(toShare: [], read: [type])
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let samples: [HKStateOfMind] = try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: 100, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)]) { _, samples, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: samples as? [HKStateOfMind] ?? []) }
            }
            store.execute(query)
        }
        formatter.dateFormat = "HH:mm"
        return samples.filter { sample in
            guard sample.startDate >= start, sample.startDate < end else { return false }
            return !(sample.sourceRevision.source == HKSource.default() &&
                (sample.metadata?[HKMetadataKeySyncIdentifier] as? String)?.hasPrefix(Self.prefix) == true)
        }.map { sample in
            var record: [String: Any] = ["sampleId": sample.uuid.uuidString.lowercased(), "labels": sample.labels.compactMap { Self.labels[$0] }, "associations": sample.associations.compactMap { Self.associations[$0] }, "score": sample.valence]
            if sample.kind == .momentaryEmotion { record["moodKind"] = "momentaryEmotion"; record["time"] = formatter.string(from: sample.startDate) }
            else if sample.kind == .dailyMood { record["moodKind"] = "dailyMood" }
            switch sample.valenceClassification {
            case .veryUnpleasant: record["valenceCode"] = "veryUnpleasant"
            case .unpleasant: record["valenceCode"] = "unpleasant"
            case .slightlyUnpleasant: record["valenceCode"] = "slightlyUnpleasant"
            case .neutral: record["valenceCode"] = "neutral"
            case .slightlyPleasant: record["valenceCode"] = "slightlyPleasant"
            case .pleasant: record["valenceCode"] = "pleasant"
            case .veryPleasant: record["valenceCode"] = "veryPleasant"
            @unknown default: break
            }
            return record
        }
    }
}
