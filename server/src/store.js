import fs from 'node:fs/promises';
import path from 'node:path';

export function createStore(dataDir) {
  const file = (name) => path.join(dataDir, `${name}.json`);
  let chain = Promise.resolve();

  async function read(name, fallback) {
    const target = file(name);
    let text;
    try {
      text = await fs.readFile(target, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw err;
    }
    try {
      return JSON.parse(text);
    } catch (cause) {
      const err = new Error(
        `File dữ liệu không đọc được (JSON hỏng hoặc rỗng): ${target}\n` +
          `  → Sửa lại nội dung file (khôi phục từ bản sao lưu), hoặc xoá file này nếu chấp nhận mất dữ liệu của nó, rồi khởi động lại server.\n` +
          `Data file is not valid JSON (corrupt or empty): ${target}\n` +
          `  → Fix its content (restore from a backup), or delete this file if losing its data is acceptable, then restart the server.\n` +
          `  (${cause.message})`,
      );
      err.code = 'YEP_CORRUPT_DATA';
      err.file = target;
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
