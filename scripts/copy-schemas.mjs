// Copies the JSON schemas next to the compiled runner, which reads them at run time.
import fs from 'node:fs';

for (const file of ['flow.schema.json', 'app.schema.json']) {
  fs.copyFileSync(`web/codeless/${file}`, `dist/${file}`);
}
