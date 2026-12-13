#!/usr/bin/env bash
# يرفع المشروع إلى GitHub بلا حفظ الرمز في أي ملف.
# الاستعمال:  bash scripts/push-to-github.sh ishraq-academy
set -euo pipefail

REPO="${1:-ishraq-academy}"

cd "$(dirname "$0")/.."

if [ ! -d .git ]; then
  echo "خطأ: هذا المجلد ليس مستودع Git."
  exit 1
fi

read -r -p "اسم مستخدم GitHub: " GH_USER
read -r -s -p "الرمز (لن يُعرض ولن يُحفظ): " GH_TOKEN
echo

if [ -z "$GH_USER" ] || [ -z "$GH_TOKEN" ]; then
  echo "خطأ: اسم المستخدم أو الرمز فارغ."
  exit 1
fi

# 1) إنشاء المستودع إن لم يكن موجودًا (خاص).
API="https://api.github.com/repos/$GH_USER/$REPO"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $GH_TOKEN" "$API")
if [ "$CODE" = "404" ]; then
  echo "إنشاء المستودع $GH_USER/$REPO ..."
  curl -s -X POST https://api.github.com/user/repos \
    -H "Authorization: Bearer $GH_TOKEN" \
    -H 'Accept: application/vnd.github+json' \
    -d "{\"name\":\"$REPO\",\"private\":true}" > /dev/null
elif [ "$CODE" = "401" ]; then
  echo "خطأ: الرمز غير صالح."
  exit 1
fi

# 2) الدفع.
git remote remove origin 2>/dev/null || true
git remote add origin "https://${GH_USER}:${GH_TOKEN}@github.com/${GH_USER}/${REPO}.git"
git push -u origin main

# 3) إزالة الرمز من إعدادات المستودع.
git remote set-url origin "https://github.com/${GH_USER}/${REPO}.git"

echo
echo "تم: https://github.com/$GH_USER/$REPO"
