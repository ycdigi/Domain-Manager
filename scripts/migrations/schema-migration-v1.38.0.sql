-- Apply as one atomic D1 batch; never split this table replacement across requests.
-- Preserve original values (including NULL), IDs, foreign keys and AUTOINCREMENT high-water marks.
CREATE TABLE website_ai_notes_next (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    website_id INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('AI提示词', '想法说明')),
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    archived_at DATETIME,
    FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
INSERT INTO website_ai_notes_next (id,website_id,kind,content,created_at,updated_at,archived_at) SELECT id,website_id,kind,content,created_at,updated_at,archived_at FROM website_ai_notes;
UPDATE sqlite_sequence SET seq=MAX(seq,COALESCE((SELECT seq FROM sqlite_sequence WHERE name='website_ai_notes'),0)) WHERE name='website_ai_notes_next';
INSERT INTO sqlite_sequence(name,seq) SELECT 'website_ai_notes_next',seq FROM sqlite_sequence WHERE name='website_ai_notes' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='website_ai_notes_next');
CREATE TABLE website_ai_note_versions_next (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('AI提示词', '想法说明')),
    content TEXT NOT NULL,
    version_no INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (note_id) REFERENCES website_ai_notes_next(id) ON DELETE CASCADE
);
INSERT INTO website_ai_note_versions_next (id,note_id,kind,content,version_no,created_at) SELECT id,note_id,kind,content,version_no,created_at FROM website_ai_note_versions;
UPDATE sqlite_sequence SET seq=MAX(seq,COALESCE((SELECT seq FROM sqlite_sequence WHERE name='website_ai_note_versions'),0)) WHERE name='website_ai_note_versions_next';
INSERT INTO sqlite_sequence(name,seq) SELECT 'website_ai_note_versions_next',seq FROM sqlite_sequence WHERE name='website_ai_note_versions' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='website_ai_note_versions_next');
DROP TABLE website_ai_note_versions;
DROP TABLE website_ai_notes;
ALTER TABLE website_ai_notes_next RENAME TO website_ai_notes;
ALTER TABLE website_ai_note_versions_next RENAME TO website_ai_note_versions;
CREATE INDEX IF NOT EXISTS idx_website_ai_notes_site ON website_ai_notes(website_id, archived_at, updated_at);
CREATE INDEX IF NOT EXISTS idx_website_ai_note_versions_note ON website_ai_note_versions(note_id, version_no DESC);
