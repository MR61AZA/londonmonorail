-- Sets up the database behind the unique view counter (functions/api/views.js). Run once per database.
CREATE TABLE salt (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL);
CREATE TABLE visitors (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE);
INSERT INTO salt (id, value) VALUES (1, lower(hex(randomblob(32))));
