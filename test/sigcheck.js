const PE = require('pe-library'); const fs = require('fs'); const { execSync } = require('child_process');
for (const f of process.argv.slice(2)) {
  const buf = fs.readFileSync(f);
  const exe = PE.NtExecutable.from(buf, { ignoreCert: true });
  const dd = exe.newHeader.optionalHeaderDataDirectory.get(PE.Format.ImageDirectoryEntry.Certificate);
  if (!dd || !dd.size) { console.log(f.split('/').pop(), '-> NOT SIGNED'); continue; }
  const blob = buf.subarray(dd.virtualAddress + 8, dd.virtualAddress + dd.size);
  fs.writeFileSync('/tmp/sig.der', blob);
  let subj = '';
  try { subj = execSync('openssl pkcs7 -inform DER -in /tmp/sig.der -print_certs -noout 2>/dev/null | grep subject | head -1').toString().trim(); } catch {}
  console.log(f.split('/').pop(), '-> signed:', subj.slice(0, 160));
}
