#!/bin/sh
# 4つに わけて いっせいに 撮影する。  VOICE=<こえ> OUT=<出力> sh run.sh  (さきに http.server 8765)
cd "$(dirname "$0")"
node capture.mjs hook island & node capture.mjs friends chat life & node capture.mjs winter bell kuji & node capture.mjs count cta & wait
