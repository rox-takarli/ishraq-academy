#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.."
REMOTE="https://github.com/rox-takarli/ishraq-academy.git"
LOG=/tmp/chunks.log
: > "$LOG"

if [ -z "${GH_TOKEN:-}" ]; then echo "الرمز ناقص" ; exit 1; fi
AUTH=$(node -e "console.log('Basic '+Buffer.from('rox-takarli:'+process.env.GH_TOKEN).toString('base64'))")
PUSH=(git -c credential.helper= -c http.extraheader="Authorization: $AUTH" push "$REMOTE")

rm -rf .git
git init -q -b main
git add -A
git ls-files > _list.txt
git reset -q

node - <<'EOF' > _groups.txt
const fs=require('fs');
const files=fs.readFileSync('_list.txt','utf8').split('\n').filter(Boolean);
const sized=files.map(f=>({f,s:fs.statSync(f).size})).sort((a,b)=>a.s-b.s);
const LIMIT=8*1024*1024;
let batch=[],acc=0;const out=[];
for(const it of sized){
  if(acc+it.s>LIMIT && batch.length){out.push(batch);batch=[];acc=0;}
  batch.push(it.f);acc+=it.s;
}
if(batch.length)out.push(batch);
out.forEach(b=>console.log(b.join('|')));
EOF
echo "ملفات: $(wc -l < _list.txt) | دفعات: $(grep -c . _groups.txt)" >> "$LOG"

i=0
while IFS= read -r list; do
  [ -z "$list" ] && continue
  i=$((i+1))
  IFS='|' read -r -a arr <<< "$list"
  git add -- "${arr[@]}"
  git -c user.name='rox-takarli' -c user.email='boombastek@gmail.com' commit -q -m "دفعة $i" || true
  ok=0
  for try in 1 2 3; do
    if timeout 200 "${PUSH[@]}" main >> "$LOG" 2>&1; then ok=1; break; fi
    echo "إعادة محاولة $i ($try)" >> "$LOG"
  done
  echo "== دفعة $i: $([ $ok = 1 ] && echo تم || echo فشل)" >> "$LOG"
  [ $ok = 0 ] && break
done < _groups.txt
rm -f _list.txt _groups.txt
echo "انتهى" >> "$LOG"
