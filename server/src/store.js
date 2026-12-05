import fs from 'node:fs/promises';
import path from 'node:path';

export function createStore(dataDir) {
  const file = (name) => path.join(dataDir, `${name}.json`);
  let chain = Promise.resolve();

  async function read(name, fallback) {
    try {
      return JSON.parse(await fs.readFile(file(name), 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw err;
    }
  }

  async function doWrite(name, value) {
    const json = JSON.stringify(value, null, 2);
    await fs.mkdir(dataDir, { recursive: true });
    const target = file(name);
    const tmp = `${target}.tmp`;
    await fs.writeFile(tmp, json);
    await fs.rename(tmp, target);
  }

  function write(name, value) {
    const run = chain.then(() => doWrite(name, value));
    chain = run.catch(() => {});
    return run;
  }

  return { read, write };
}
