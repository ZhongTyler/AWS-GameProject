import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {inside, isMain, loadConfig} from './project.mjs';

const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const identity = file => file?.path + ':' + file?.sha256;

export function readExternalMedia(root, base) {
  const manifestPath = base + '/external-media.json';
  const filename = inside(root, manifestPath);
  const manifest = fs.existsSync(filename)
    ? JSON.parse(fs.readFileSync(filename, 'utf8'))
    : {schema_version:1, files:[]};
  if (manifest.schema_version !== 1 || !Array.isArray(manifest.files)) throw Error('外置媒体清单格式无效');
  if (manifest.files.length && (!manifest.archive_id || !manifest.recovery)) throw Error('外置媒体缺少档案与恢复入口');
  if (manifest.recovery) inside(root, manifest.recovery);
  const records = new Map();
  const paths = new Set();
  for (const file of manifest.files) {
    if (typeof file.path !== 'string' || !file.path.startsWith(base + '/') ||
        !/^[a-f0-9]{64}$/.test(file.sha256 || '') ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0) throw Error('外置媒体身份或哈希无效');
    inside(root, file.path);
    const key = identity(file);
    if (records.has(key)) throw Error('重复外置媒体 ' + file.path);
    records.set(key, file);
    paths.add(file.path);
  }
  return {
    manifestPath,
    archive_id:manifest.archive_id || null,
    recovery:manifest.recovery || null,
    files:manifest.files,
    contains:file => records.has(identity(file)),
    isMissing:file => records.has(identity(file)) && !fs.existsSync(inside(root, file.path)),
    isMissingPath:relative => paths.has(relative) && !fs.existsSync(inside(root, relative))
  };
}

export function restoreExternalMedia(root, archiveDirectory) {
  const config = loadConfig(root);
  const external = readExternalMedia(root, config.assets.directory);
  const archive = path.resolve(archiveDirectory);
  const plan = [];
  const targets = new Map();
  for (const file of external.files) {
    if (targets.has(file.path) && targets.get(file.path) !== file.sha256) throw Error('同路径包含多个历史版本，请按清单选择原始版本 ' + file.path);
    targets.set(file.path, file.sha256);
    const target = inside(root, file.path);
    if (fs.existsSync(target)) {
      if (digest(fs.readFileSync(target)) !== file.sha256) throw Error('保留现有不同内容 ' + file.path);
      continue;
    }
    const payload = inside(archive, 'media/' + file.sha256);
    if (!fs.existsSync(payload)) throw Error('档案缺少媒体 ' + file.path);
    const bytes = fs.readFileSync(payload);
    if (bytes.length !== file.bytes || digest(bytes) !== file.sha256) throw Error('档案媒体校验失败 ' + file.path);
    plan.push({file, payload});
  }
  let restored = 0;
  for (const {file, payload} of plan) {
    const target = inside(root, file.path);
    fs.mkdirSync(path.dirname(target), {recursive:true});
    inside(root, file.path);
    try {
      fs.copyFileSync(payload, target, fs.constants.COPYFILE_EXCL);
      restored++;
    } catch (error) {
      if (error.code !== 'EEXIST' || digest(fs.readFileSync(target)) !== file.sha256) throw error;
    }
    if (digest(fs.readFileSync(target)) !== file.sha256) throw Error('恢复后校验失败 ' + file.path);
  }
  return {restored, already_present:external.files.length - restored};
}

if (isMain(import.meta.url)) {
  try {
    const [command, project, archive, ...extra] = process.argv.slice(2);
    if (command !== 'restore' || !project || !archive || extra.length) {
      throw Error('用法 node external-media.mjs restore <项目目录> <档案目录>');
    }
    console.log(JSON.stringify(restoreExternalMedia(path.resolve(project), archive), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
