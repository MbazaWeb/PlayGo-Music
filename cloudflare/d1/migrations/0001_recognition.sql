CREATE TABLE recognition_tracks(id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)), sha256 TEXT UNIQUE, fingerprint_version INTEGER NOT NULL DEFAULT 1);
CREATE TABLE landmarks(track_id TEXT NOT NULL REFERENCES recognition_tracks(id) ON DELETE CASCADE, hash TEXT NOT NULL, frame INTEGER NOT NULL CHECK(frame>=0), PRIMARY KEY(track_id,hash,frame));
CREATE INDEX landmarks_lookup ON landmarks(hash);
