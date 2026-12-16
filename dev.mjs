// Local builds only. The release source is never rewritten by this tool.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { startLab } from './lab.mjs';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const sourceFile = 'yaohuo-kit.user.js';
const outputFile = 'yaohuo-kit.test.user.js';
const output = new URL(outputFile, import.meta.url);
const betaFile = 'yaohuo-kit.beta.user.js';
const betaOutput = new URL(betaFile, import.meta.url);
const project = 'https://github.com/juxiag/yaohuo-kit';
const updateURL = `https://raw.githubusercontent.com/juxiag/yaohuo-kit/main/${sourceFile}`;
const betaUpdateURL = `https://raw.githubusercontent.com/juxiag/yaohuo-kit/beta/${betaFile}`;
const testNamespace = 'local.yaohuo-kit.test';
const betaNamespace = `${project}/beta`;

function meta(text, key) {
  const header = text.split('// ==/UserScript==', 1)[0];
  const matches = [...header.matchAll(new RegExp(`^// @${key}[ \\t]+(.+)$`, 'gm'))];
  assert.equal(matches.length, 1, `元数据 @${key} 缺失或重复`);
  return matches[0][1].trim();
}

function replaceOnce(text, before, after) {
  assert.equal(text.split(before).length, 2, `构建标记缺失或重复：${before}`);
  return text.replace(before, () => after);
}

function testBuild(source, version, serial) {
  const next = `${version}-test.${serial}`;
  let test = source;
  for (const [key, value] of Object.entries({
    name: 'Yaohuo Kit 妖火增强脚本 [本地测试]', namespace: testNamespace,
    version: next, downloadURL: 'none', updateURL: 'none'
  })) {
    test = test.replace(new RegExp(`^(// @${key}[ \\t]+).+$`, 'm'), (_, prefix) => prefix + value);
    assert.equal(meta(test, key), value);
  }
  test = replaceOnce(test, `|| '${version}';`, `|| '${next}';`);
  test = replaceOnce(test, `const RAW_SCRIPT_URL = '${updateURL}';`, "const RAW_SCRIPT_URL = '';");
  test = replaceOnce(test, "const STORAGE_PREFIX = 'yaohuo-next-';", "const STORAGE_PREFIX = 'yaohuo-test-';");
  test = replaceOnce(test, "const FAB_LABEL = '⚙ Yaohuo Kit';", "const FAB_LABEL = '⚙ Yaohuo Kit 测试';");
  assert(!test.includes(updateURL) && !test.includes('yaohuo-next-'), '测试版仍引用正式更新地址或存储');
  new Script(test, { filename: outputFile });
  return test;
}

function betaBuild(source, version, serial) {
  const next = `${version}-beta.${serial}`;
  let beta = source;
  for (const [key, value] of Object.entries({
    name: 'Yaohuo Kit 妖火增强脚本 [Beta]', namespace: betaNamespace,
    version: next, downloadURL: betaUpdateURL, updateURL: betaUpdateURL
  })) {
    beta = beta.replace(new RegExp(`^(// @${key}[ \\t]+).+$`, 'm'), (_, prefix) => prefix + value);
    assert.equal(meta(beta, key), value);
  }
  beta = replaceOnce(beta, `|| '${version}';`, `|| '${next}';`);
  beta = replaceOnce(beta, `const RAW_SCRIPT_URL = '${updateURL}';`, `const RAW_SCRIPT_URL = '${betaUpdateURL}';`);
  beta = replaceOnce(beta, "const STORAGE_PREFIX = 'yaohuo-next-';", "const STORAGE_PREFIX = 'yaohuo-beta-';");
  beta = replaceOnce(beta, "const FAB_LABEL = '⚙ Yaohuo Kit';", "const FAB_LABEL = '⚙ Yaohuo Kit Beta';");
  assert(!beta.includes(updateURL) && !beta.includes('yaohuo-next-'), 'Beta 版仍引用正式更新地址或存储');
  new Script(beta, { filename: betaFile });
  return beta;
}

function run() {
  const [command, ref, ...extra] = process.argv.slice(2);
  if (!['build', 'beta', 'lab', 'check'].includes(command) || extra.length || (ref && command !== 'lab')) {
    throw Error('用法：node dev.mjs build | beta | lab [本地 Git 版本] | check');
  }
  assert.equal(git('branch', '--show-current').trim(), 'beta', '仅允许在 beta 分支运行');
  assert(!git('ls-files', '--', outputFile).trim(), '测试产物不能纳入 Git');
  assert.equal(git('check-ignore', '--', outputFile).trim(), outputFile, '请先忽略测试产物');

  const source = readFileSync(new URL(sourceFile, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  new Script(source, { filename: sourceFile });
  const version = meta(source, 'version');
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(meta(source, 'name'), 'Yaohuo Kit 妖火增强脚本');
  assert.equal(meta(source, 'namespace'), project);
  for (const key of ['downloadURL', 'updateURL']) assert.equal(meta(source, key), updateURL);
  assert(!/yaohuo-test-|local\.yaohuo-kit\.test|\[本地测试\]|window\.lab\s*=/.test(source), '正式源码混入测试标记');

  const previous = existsSync(output) ? readFileSync(output, 'utf8') : '';
  let serial = 1;
  if (previous) {
    assert.equal(meta(previous, 'namespace'), testNamespace, '拒绝覆盖非测试文件');
    const old = meta(previous, 'version').split('-test.');
    if (old[0] === version) {
      serial = Number(old[1]);
      assert(Number.isSafeInteger(serial) && serial > 0, '已有测试版序号无效');
    }
  }
  let test = testBuild(source, version, serial);
  if (command === 'build') {
    if (previous !== test) {
      if (previous && meta(previous, 'version') === meta(test, 'version')) test = testBuild(source, version, serial + 1);
      writeFileSync(output, test);
    }
    console.log(`${outputFile} v${meta(test, 'version')} (${previous === test ? '无变化' : '已生成'})`);
    return;
  }

  if (command === 'beta') {
    const prevBeta = existsSync(betaOutput) ? readFileSync(betaOutput, 'utf8') : '';
    let betaSerial = 1;
    if (prevBeta) {
      assert.equal(meta(prevBeta, 'namespace'), betaNamespace, '拒绝覆盖非 Beta 文件');
      const old = meta(prevBeta, 'version').split('-beta.');
      if (old[0] === version) {
        betaSerial = Number(old[1]);
        assert(Number.isSafeInteger(betaSerial) && betaSerial > 0, '已有 Beta 版序号无效');
      }
    }
    let beta = betaBuild(source, version, betaSerial);
    if (prevBeta !== beta) {
      if (prevBeta && meta(prevBeta, 'version') === meta(beta, 'version')) beta = betaBuild(source, version, betaSerial + 1);
      writeFileSync(betaOutput, beta);
    }
    console.log(`${betaFile} v${meta(beta, 'version')} (${prevBeta === beta ? '无变化' : '已生成'})`);
    return;
  }

  const commit = git('rev-parse', '--verify', '--end-of-options', `${ref || 'main'}^{commit}`).trim();
  const original = git('show', `${commit}:${sourceFile}`);
  console.log(`基准 ${commit.slice(0, 10)} v${meta(original, 'version')}，工作区 v${version}`);
  if (command === 'check') {
    assert(previous === test, '测试文件不是当前源码生成的，请先运行 node dev.mjs build');
    assert(version.localeCompare(meta(original, 'version'), 'en', { numeric: true }) > 0, '待发布版本必须高于 main');
    git('merge-base', '--is-ancestor', commit, 'HEAD');
    git('diff', '--check', commit, '--');
    assert.equal(git('config', '--local', '--get', 'push.default').trim(), 'nothing', '请设置本仓库 push.default=nothing');
    console.log('静态检查通过。请打开以下本地页面完成浏览器回归，不会提交或推送。');
  }
  startLab({ original, test, release: source }, command === 'check');
}

try { run(); } catch (err) {
  console.error(`检查失败：${err.message}`);
  process.exitCode = 1;
}
