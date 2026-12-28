# TikTok(たて動画)の 作り方

約70秒・1080×1920。声は VOICEVOX の ナレーション1人（キャラの声は イメージに 合わないので 使わない）、映像は ゲームを 自動操作して 撮影します。

1. 台本は `script.json`（セリフ・字幕・見出し・声の種類）。声を変えるときは `voices` の `vvm` / `style` を書きかえます。
2. VOICEVOX CORE 0.16 一式（core の wheel・onnxruntime・Open JTalk 辞書・`vvm/`。vvm は **0.16.3 タグ**のもの）を用意し、
   `python tts.py <VOICEVOXのおきば> <こえの出力>`
3. リポジトリのルートで `python3 -m http.server 8765` → `VOICE=<こえ> OUT=<コマ> sh run.sh`
   （フォントは M PLUS Rounded 1c を `~/.fonts` に入れておく）
4. `python3 mix.py <コマ> <こえ> poko_tiktok.mp4`

クレジット（投稿の説明文にも入れる）：`VOICEVOX:ずんだもん`（声を変えたら この表記も変える）
