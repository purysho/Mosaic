/* Gives the macOS app an ad-hoc signature when no Apple Developer certificate is configured.
 * Without any signature, Apple Silicon Macs refuse to open a downloaded unsigned app. */
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { Arch } = require('builder-util');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK || process.env.CSC_NAME) return;
  // A universal build packs the x64 and arm64 slices separately, merges them, then calls
  // this hook again for the merged app. Signing the individual slices would change their
  // _CodeSignature/CodeResources files, and the merge only accepts slices with identical
  // non-binary files — so sign only the merged universal app.
  if (context.arch !== Arch.universal) return;
  const appName = `${context.packager.appInfo.productFilename}.app`;
  const appPath = path.join(context.appOutDir, appName);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
};
