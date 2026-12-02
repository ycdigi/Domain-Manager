"""Private stdin/stdout transport for the offline migration; never logs SQL or rows."""
import json, pathlib, sqlite3, sys

payload = json.load(sys.stdin)
connection = sqlite3.connect(payload['database'])
connection.row_factory = sqlite3.Row

def checked():
    if connection.execute('PRAGMA foreign_key_check').fetchall():
        raise ValueError('foreign keys')
    if connection.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
        raise ValueError('integrity')

def counts():
    names = [row[0] for row in connection.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    return {name: connection.execute('SELECT COUNT(*) FROM "' + name.replace('"', '""') + '"').fetchone()[0] for name in names}

try:
    if payload['action'] == 'read':
        def authorize(action, arg1, arg2, database, source):
            if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
                return sqlite3.SQLITE_DENY
            if action == sqlite3.SQLITE_PRAGMA and arg1.lower() == 'writable_schema':
                return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK
        connection.set_authorizer(authorize)
        connection.executescript(pathlib.Path(payload['input']).read_text())
        checked()
        tables = {'accounts': 'provider_accounts', 'credentials': 'provider_credentials', 'sites': 'websites', 'resources': 'provider_resources', 'links': 'website_resources', 'direct': 'website_accounts'}
        print(json.dumps({'rows': {key: [dict(row) for row in connection.execute('SELECT * FROM ' + table)] for key, table in tables.items()}, 'counts': counts()}))
    else:
        connection.execute('PRAGMA foreign_keys=ON')
        before = counts()
        with connection:
            for write in payload['writes']:
                cursor = connection.execute(write['sql'], write['values'])
                if cursor.rowcount != 1:
                    raise ValueError('unexpected changes')
            checked()
            after = counts()
            for table, count in before.items():
                added = sum(1 for write in payload['writes'] if write['sql'].startswith('INSERT INTO ' + table + '('))
                if after[table] != count + added:
                    raise ValueError('row counts')
        # Dump data before triggers so the restored copy cannot fire initializers twice.
        triggers = [row[0] for row in connection.execute("SELECT sql FROM sqlite_schema WHERE type='trigger' ORDER BY name")]
        dump = '\n'.join(line for line in connection.iterdump() if not line.startswith('CREATE TRIGGER '))
        # iterdump places COMMIT last; triggers belong inside that transaction.
        dump = dump.rsplit('COMMIT;', 1)[0] + '\n' + '\n'.join(sql + ';' for sql in triggers) + '\nCOMMIT;\n'
        if payload.get('output'):
            import os
            descriptor = os.open(payload['output'], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, 'w') as stream:
                stream.write(dump)
        print(json.dumps({'integrity': 'ok', 'foreign_keys': 'ok', 'row_counts': 'expected-only'}))
except Exception:
    # SQLite errors can quote plaintext input. The caller receives a fixed error only.
    sys.stderr.write('Local SQL copy validation failed.\n')
    sys.exit(1)
finally:
    connection.close()
