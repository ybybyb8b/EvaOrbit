
import Foundation
import HealthKit

/// Read one workout locally; never uses observers, persistence, or upload.
final class WorkoutHeartRateReader {
    private let store = HKHealthStore()
    private let bpm = HKUnit.count().unitDivided(by: .minute())
    private struct Point {
        let start: Date
        let end: Date
        let value: Double
    }

    @MainActor func read(workoutID: UUID) async throws -> [String: Any] {
        guard HKHealthStore.isHealthDataAvailable() else { return ["status": "unavailable"] }
        let heartRate = HKQuantityType(.heartRate)
        // The existing integration already authorizes Workout. This click requests only Heart Rate.
        try await store.requestAuthorization(toShare: [], read: [heartRate])

        let workouts = try await samples(of: HKObjectType.workoutType(), matching: HKQuery.predicateForObject(with: workoutID), limit: 1)
        guard let workout = workouts.first as? HKWorkout else { return ["status": "unavailable"] }
        let workoutDuration = workout.endDate.timeIntervalSince(workout.startDate)
        guard workoutDuration.isFinite, workoutDuration > 0 else { return ["status": "unavailable"] }

        let stats = workout.statistics(for: heartRate)
        let average = stats?.averageQuantity()?.doubleValue(for: bpm)
        let maximum = stats?.maximumQuantity()?.doubleValue(for: bpm)
        let zones = nativeZones(workout, heartRate: heartRate)
        let quantities = try await samples(of: heartRate, matching: HKQuery.predicateForObjects(from: workout), limit: 20_000)
        var points: [Point] = []
        for case let sample as HKQuantitySample in quantities {
            if points.count >= 24_000 { break }
            if sample.count > 1 {
                points.append(contentsOf: try await series(sample, type: heartRate, limit: 24_000 - points.count))
            } else {
                points.append(Point(start: sample.startDate, end: sample.endDate, value: sample.quantity.doubleValue(for: bpm)))
            }
        }

        // Only this workout's relative times are sent to the local view.
        let timeline = points.filter { $0.value.isFinite && $0.value > 0 && $0.value <= 320 &&
            $0.end >= workout.startDate && $0.start <= workout.endDate }.sorted { $0.start < $1.start }
        let strideSize = max(1, (timeline.count + 599) / 600)
        let chart: [[String: Double]] = stride(from: 0, to: timeline.count, by: strideSize).map { index in
            let point = timeline[index]
            return ["seconds": min(workoutDuration, max(0, point.start.timeIntervalSince(workout.startDate))),
                    "endSeconds": min(workoutDuration, max(0, point.end.timeIntervalSince(workout.startDate))),
                    "bpm": point.value]
        }

        var result: [String: Any] = ["status": "available", "durationSeconds": workoutDuration, "points": chart]
        if let average, average.isFinite, average > 0 { result["averageBpm"] = average }
        if let maximum, maximum.isFinite, maximum > 0 { result["maximumBpm"] = maximum }
        if let zones, !zones.isEmpty { result["zones"] = zones }
        if chart.isEmpty, result["averageBpm"] == nil, result["maximumBpm"] == nil, result["zones"] == nil {
            return ["status": "unavailable"]
        }
        return result
    }

    private func samples(of type: HKSampleType, matching predicate: NSPredicate, limit: Int) async throws -> [HKSample] {
        try await withCheckedThrowingContinuation { continuation in
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: limit, sortDescriptors: [sort]) { _, samples, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: samples ?? []) }
            }
            store.execute(query)
        }
    }

    private func series(_ sample: HKQuantitySample, type: HKQuantityType, limit: Int) async throws -> [Point] {
        let unit = bpm
        return try await withCheckedThrowingContinuation { continuation in
            // HealthKit delivers series callbacks in order; terminal callbacks may contain no quantity.
            var values: [Point] = []
            let query = HKQuantitySeriesSampleQuery(quantityType: type, predicate: HKQuery.predicateForObject(with: sample.uuid)) { _, quantity, interval, _, done, error in
                if let error { continuation.resume(throwing: error); return }
                if let quantity, let interval, values.count < limit {
                    values.append(Point(start: interval.start, end: interval.end, value: quantity.doubleValue(for: unit)))
                }
                if done { continuation.resume(returning: values) }
            }
            store.execute(query)
        }
    }

    private func nativeZones(_ workout: HKWorkout, heartRate: HKQuantityType) -> [[String: Any]]? {
        // Keep the fallback compatible with the existing SDK/build and iOS 16 target.
        #if compiler(>=6.4)
        if #available(iOS 27.0, *), let group = workout.zoneGroupsByType?[heartRate] {
            return group.zoneDurations.compactMap { entry in
                guard entry.duration.isFinite, entry.duration >= 0 else { return nil }
                var zone: [String: Any] = ["index": entry.zone.index, "seconds": entry.duration]
                if let minimum = entry.zone.minimum?.doubleValue(for: bpm), minimum.isFinite { zone["minimumBpm"] = minimum }
                if let maximum = entry.zone.maximum?.doubleValue(for: bpm), maximum.isFinite { zone["maximumBpm"] = maximum }
                return zone
            }
        }
        #endif
        return nil
    }
}



/// Reads only a user-selected journal date. No observers, persistence, or upload.
@available(iOS 18.0, *)
final class JournalMoodReader {
    private let store = HKHealthStore()
    @MainActor func read(date: String) async throws -> [[String: Any]] {
        guard HKHealthStore.isHealthDataAvailable() else { return [] }
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "Asia/Shanghai")
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.isLenient = false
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
        let labels: [HKStateOfMind.Label: String] = [.amazed: "amazed", .amused: "amused", .angry: "angry", .annoyed: "annoyed", .anxious: "anxious", .ashamed: "ashamed", .brave: "brave", .calm: "calm", .confident: "confident", .content: "content", .disappointed: "disappointed", .discouraged: "discouraged", .disgusted: "disgusted", .drained: "drained", .embarrassed: "embarrassed", .excited: "excited", .frustrated: "frustrated", .grateful: "grateful", .guilty: "guilty", .happy: "happy", .hopeful: "hopeful", .hopeless: "hopeless", .indifferent: "indifferent", .irritated: "irritated", .jealous: "jealous", .joyful: "joyful", .lonely: "lonely", .overwhelmed: "overwhelmed", .passionate: "passionate", .peaceful: "peaceful", .proud: "proud", .relieved: "relieved", .sad: "sad", .satisfied: "satisfied", .scared: "scared", .stressed: "stressed", .surprised: "surprised", .worried: "worried"]
        let associations: [HKStateOfMind.Association: String] = [.community: "community", .currentEvents: "currentEvents", .dating: "dating", .education: "education", .family: "family", .fitness: "fitness", .friends: "friends", .health: "health", .hobbies: "hobbies", .identity: "identity", .money: "money", .partner: "partner", .selfCare: "selfCare", .spirituality: "spirituality", .tasks: "tasks", .travel: "travel", .weather: "weather", .work: "work"]
        formatter.dateFormat = "HH:mm"
        return samples.filter { $0.startDate >= start && $0.startDate < end }.map { sample in
            var record: [String: Any] = ["labels": sample.labels.compactMap { labels[$0] }, "associations": sample.associations.compactMap { associations[$0] }, "score": sample.valence]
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
