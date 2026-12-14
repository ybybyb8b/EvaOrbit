import Foundation
import SQLite3
import Testing
@testable import EvaOrbitHost

struct HealthBackupTests {
    @Test func portableHistoryIncludesUnsentDeletionsButNotDeviceAnchorsOrAuthorization() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let url = folder.appendingPathComponent("synthetic.sqlite3")
        let store = try HealthLocalStore(databaseURL: url)
        try store.setMetadata("readSyncMetrics", value: "sleep,heart_rate")
        try store.setMetadata("authorizationRequested", value: "true")
        var database: OpaquePointer?
        #expect(sqlite3_open(url.path, &database) == SQLITE_OK)
        defer { sqlite3_close(database) }
        #expect(sqlite3_exec(database, """
            INSERT INTO anchors VALUES('sleep',X'010203',0);
            INSERT INTO samples VALUES('sample-energy','active_energy',1,2,3);
            INSERT INTO sample_days VALUES('sample-energy','active_energy','2026-01-01');
            INSERT INTO read_samples VALUES('sleep','deleted-sample','{"operation":"delete","sampleId":"deleted-sample"}');
            INSERT INTO read_outbox(metric,sample_id,payload,state,updated_at) VALUES('sleep','deleted-sample','{"operation":"delete","sampleId":"deleted-sample"}','pending',0);
            """, nil, nil, nil) == SQLITE_OK)
        let backup = try store.portableBackup(account: "10000000-0000-4000-8000-000000000001")
        let tables = try #require(backup["tables"] as? [String: [[String: Any]]])
        #expect(tables.count == 10)
        #expect(tables["samples"]?.count == 1)
        #expect(tables["read_outbox"]?.first?["state"] as? String == "pending")
        #expect(tables["read_outbox"]?.first?["payload"] as? String == "{\"operation\":\"delete\",\"sampleId\":\"deleted-sample\"}")
        #expect(tables["anchors"] == nil && tables["metadata"] == nil)
        #expect(backup["readSyncMetrics"] as? String == "sleep,heart_rate")
        let text = String(decoding: try JSONSerialization.data(withJSONObject: backup), as: UTF8.self)
        #expect(!text.contains("authorizationRequested") && !text.contains("010203"))
    }
}
