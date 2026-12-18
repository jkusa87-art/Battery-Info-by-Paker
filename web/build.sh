#!/bin/sh
# Składa wersję online z tego samego interfejsu co program na komputer (desktop/renderer) + nakładka web/
set -e
cd "$(dirname "$0")/.."
rm -rf _site && cp -r desktop/renderer _site
cp web/web.js web/web.css _site/
sed -i 's#<script src="paker-theme.js"></script>#<script src="web.js"></script>\n  <script src="paker-theme.js"></script>#; s#<link rel="stylesheet" href="paker-theme.css">#<link rel="stylesheet" href="paker-theme.css">\n  <link rel="stylesheet" href="web.css">#' _site/index.html
