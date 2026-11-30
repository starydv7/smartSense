import * as database from '../index';

describe('@smartsense/database public API', () => {
  it('exposes exactly the intended runtime exports', () => {
    expect(Object.keys(database).sort()).toEqual(
      [
        'DatabaseError',
        'EXPORT_FORMAT',
        'EXPORT_FORMAT_VERSION',
        'createAutosave',
        'createDatabase',
        'createRepository',
        'defineEntity',
        'exportEntities',
        'importEntities',
        'isDatabase',
        'isDatabaseError',
      ].sort(),
    );
  });
});
